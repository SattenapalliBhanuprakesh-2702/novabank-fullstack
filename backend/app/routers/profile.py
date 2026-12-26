from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field

from app.database import get_conn
from app.email_service import generate_otp, hash_otp, otp_expiry, send_otp_email, send_security_alert_email
from app.security import parse_token

router = APIRouter(tags=["Profile"])

MAX_OTP_ATTEMPTS = 5
RESEND_COOLDOWN_SECONDS = 60


class ProfileUpdateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=7, max_length=20)
    address: Optional[str] = Field(default="", max_length=300)
    branch: Optional[str] = Field(default="Guntur Main Branch", max_length=100)


class EmailOtpRequest(BaseModel):
    new_email: EmailStr


class EmailOtpVerify(BaseModel):
    new_email: EmailStr
    otp: str = Field(min_length=6, max_length=6)


def _require_customer(user: dict):
    if user.get("role") != "customer":
        raise HTTPException(
            status_code=403,
            detail="Email verification is only required for customer accounts",
        )


@router.get("/me/profile")
def get_my_profile(user: dict = Depends(parse_token)):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT customer_id, full_name, email, phone,
                   COALESCE(address, '') AS address,
                   COALESCE(branch, 'Guntur Main Branch') AS branch,
                   COALESCE(avatar_url, '') AS avatar_url,
                   created_at
            FROM customers
            WHERE customer_id = %s
            """,
            (user["user_id"],),
        )
        customer = cur.fetchone()
        if not customer:
            raise HTTPException(status_code=404, detail="Customer not found")

        cur.execute(
            """
            SELECT account_id, account_type, balance, status, created_at
            FROM accounts
            WHERE customer_id = %s
            ORDER BY account_id ASC
            """,
            (user["user_id"],),
        )
        accounts = cur.fetchall()

        cur.execute(
            """
            SELECT old_email, new_email, changed_at
            FROM customer_email_history
            WHERE customer_id = %s
            ORDER BY changed_at DESC
            LIMIT 20
            """,
            (user["user_id"],),
        )
        email_history = cur.fetchall()

        return {
            "customer": customer,
            "accounts": accounts,
            "email_history": email_history,
        }


@router.put("/me/profile")
def update_my_profile(
    payload: ProfileUpdateRequest, user: dict = Depends(parse_token)
):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            UPDATE customers
            SET full_name = %s, phone = %s, address = %s, branch = %s
            WHERE customer_id = %s
            RETURNING customer_id, full_name, email, phone, address, branch
            """,
            (
                payload.full_name.strip(),
                payload.phone.strip(),
                (payload.address or "").strip(),
                (payload.branch or "Guntur Main Branch").strip(),
                user["user_id"],
            ),
        )
        updated = cur.fetchone()
        if not updated:
            raise HTTPException(status_code=404, detail="Customer not found")
        conn.commit()
        return {"status": "updated", "customer": updated}


@router.post("/me/email/request-otp")
def request_email_change_otp(
    payload: EmailOtpRequest,
    background_tasks: BackgroundTasks,
    user: dict = Depends(parse_token),
):
    _require_customer(user)
    new_email = payload.new_email.strip().lower()
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT email FROM customers WHERE customer_id = %s",
            (user["user_id"],),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Customer not found")

        if row["email"].strip().lower() == new_email:
            raise HTTPException(
                status_code=400, detail="New email is the same as your current email"
            )

        cur.execute(
            "SELECT customer_id FROM customers WHERE LOWER(email) = %s",
            (new_email,),
        )
        if cur.fetchone():
            raise HTTPException(
                status_code=409, detail="That email is already registered"
            )

        # 60-second resend cooldown check
        cur.execute(
            """
            SELECT created_at
            FROM email_otps
            WHERE email = %s AND purpose = 'email_change'
            ORDER BY id DESC
            LIMIT 1
            """,
            (new_email,),
        )
        last = cur.fetchone()
        if last and last["created_at"]:
            created = last["created_at"]
            if created.tzinfo is None:
                created = created.replace(tzinfo=timezone.utc)
            elapsed = (datetime.now(timezone.utc) - created).total_seconds()
            if elapsed < RESEND_COOLDOWN_SECONDS:
                wait = int(RESEND_COOLDOWN_SECONDS - elapsed)
                raise HTTPException(
                    status_code=429,
                    detail=f"Please wait {wait} seconds before requesting a new code",
                )

        otp = generate_otp()
        cur.execute(
            """
            INSERT INTO email_otps (email, purpose, otp_hash, expires_at, attempts)
            VALUES (%s, 'email_change', %s, %s, 0)
            """,
            (new_email, hash_otp(otp), otp_expiry(10)),
        )
        conn.commit()

    background_tasks.add_task(send_otp_email, new_email, otp, "email_change")
    return {"status": "otp_sent", "email": new_email}


@router.post("/me/email/verify-otp")
def verify_email_change_otp(
    payload: EmailOtpVerify, background_tasks: BackgroundTasks, user: dict = Depends(parse_token)
):
    _require_customer(user)
    new_email = payload.new_email.strip().lower()
    otp_hashed = hash_otp(payload.otp)
    now_utc = datetime.now(timezone.utc)

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, otp_hash, expires_at, COALESCE(attempts, 0) AS attempts
            FROM email_otps
            WHERE email = %s
              AND purpose = 'email_change'
              AND used = FALSE
            ORDER BY id DESC
            LIMIT 1
            """,
            (new_email,),
        )
        otp_row = cur.fetchone()
        if not otp_row:
            raise HTTPException(
                status_code=400,
                detail="No active verification code found. Please request a new one.",
            )

        expires_at = otp_row["expires_at"]
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at < now_utc:
            raise HTTPException(status_code=400, detail="Verification code expired")

        if otp_row["attempts"] >= MAX_OTP_ATTEMPTS:
            cur.execute(
                "UPDATE email_otps SET used = TRUE WHERE id = %s",
                (otp_row["id"],),
            )
            conn.commit()
            raise HTTPException(
                status_code=429,
                detail="Too many failed attempts. Please request a new code.",
            )

        if otp_row["otp_hash"] != otp_hashed:
            new_attempts = otp_row["attempts"] + 1
            if new_attempts >= MAX_OTP_ATTEMPTS:
                cur.execute(
                    "UPDATE email_otps SET attempts = %s, used = TRUE WHERE id = %s",
                    (new_attempts, otp_row["id"]),
                )
                conn.commit()
                raise HTTPException(
                    status_code=429,
                    detail="Too many failed attempts. Code invalidated. Please request a new one.",
                )
            cur.execute(
                "UPDATE email_otps SET attempts = %s WHERE id = %s",
                (new_attempts, otp_row["id"]),
            )
            conn.commit()
            remaining = MAX_OTP_ATTEMPTS - new_attempts
            raise HTTPException(
                status_code=400,
                detail=f"Invalid verification code. {remaining} attempts remaining.",
            )

        cur.execute(
            "SELECT email FROM customers WHERE customer_id = %s",
            (user["user_id"],),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Customer not found")
        old_email = row["email"].strip().lower()

        cur.execute(
            "UPDATE email_otps SET used = TRUE WHERE id = %s",
            (otp_row["id"],),
        )
        cur.execute(
            """
            INSERT INTO customer_email_history (customer_id, old_email, new_email)
            VALUES (%s, %s, %s)
            """,
            (user["user_id"], old_email, new_email),
        )
        cur.execute(
            "UPDATE customers SET email = %s WHERE customer_id = %s",
            (new_email, user["user_id"]),
        )
        conn.commit()

        background_tasks.add_task(
            send_security_alert_email,
            old_email,
            "Email Address Changed",
            f"Your NovaBank email was changed from {old_email} to {new_email}.",
        )
        background_tasks.add_task(
            send_security_alert_email,
            new_email,
            "Email Address Updated",
            f"Your NovaBank email is now set to {new_email}.",
        )

        return {
            "status": "updated",
            "old_email": old_email,
            "new_email": new_email,
        }


class AvatarUpdateRequest(BaseModel):
    avatar_url: str = ""


@router.put("/me/avatar")
def update_my_avatar(
    payload: AvatarUpdateRequest, user: dict = Depends(parse_token)
):
    val = (payload.avatar_url or "").strip()
    if val and not val.startswith("data:image/"):
        raise HTTPException(status_code=400, detail="Invalid image format")
    if len(val) > 250_000:
        raise HTTPException(status_code=400, detail="Image too large (max ~180KB)")
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            UPDATE customers
            SET avatar_url = %s
            WHERE customer_id = %s
            RETURNING customer_id, COALESCE(avatar_url, '') AS avatar_url
            """,
            (val or None, user["user_id"]),
        )
        updated = cur.fetchone()
        if not updated:
            raise HTTPException(status_code=404, detail="Customer not found")
        conn.commit()
        return {"status": "updated", "avatar_url": updated["avatar_url"]}
