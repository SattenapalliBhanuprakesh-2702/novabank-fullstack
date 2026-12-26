from datetime import datetime, timezone
from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel, EmailStr, Field

from app.database import get_conn
from app.email_service import generate_otp, hash_otp, otp_expiry, send_otp_email, send_security_alert_email

router = APIRouter(prefix="/auth", tags=["OTP Verification"])

MAX_OTP_ATTEMPTS = 5
RESEND_COOLDOWN_SECONDS = 60


class SignupOtpRequest(BaseModel):
    email: EmailStr


class SignupOtpVerify(BaseModel):
    email: EmailStr
    otp: str = Field(min_length=6, max_length=6)


@router.post("/send-signup-otp")
def send_signup_otp(payload: SignupOtpRequest, background_tasks: BackgroundTasks):
    email = payload.email.strip().lower()
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT customer_id FROM customers WHERE LOWER(email) = %s",
            (email,),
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
            WHERE email = %s AND purpose = 'signup'
            ORDER BY id DESC
            LIMIT 1
            """,
            (email,),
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
            VALUES (%s, 'signup', %s, %s, 0)
            """,
            (email, hash_otp(otp), otp_expiry(10)),
        )
        conn.commit()

    background_tasks.add_task(send_otp_email, email, otp, "signup")
    return {"status": "otp_sent", "email": email}


@router.post("/verify-signup-otp")
def verify_signup_otp(payload: SignupOtpVerify):
    email = payload.email.strip().lower()
    otp_hashed = hash_otp(payload.otp)
    now_utc = datetime.now(timezone.utc)

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, otp_hash, expires_at, COALESCE(attempts, 0) AS attempts
            FROM email_otps
            WHERE email = %s
              AND purpose = 'signup'
              AND used = FALSE
            ORDER BY id DESC
            LIMIT 1
            """,
            (email,),
        )
        otp_row = cur.fetchone()
        if not otp_row:
            raise HTTPException(
                status_code=400, detail="No active verification code found. Please request a new one."
            )

        expires_at = otp_row["expires_at"]
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at < now_utc:
            raise HTTPException(status_code=400, detail="Verification code expired")

        if otp_row["attempts"] >= MAX_OTP_ATTEMPTS:
            cur.execute("UPDATE email_otps SET used = TRUE WHERE id = %s", (otp_row["id"],))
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

        cur.execute("UPDATE email_otps SET used = TRUE WHERE id = %s", (otp_row["id"],))
        conn.commit()

    return {"status": "verified", "email": email}

from app.security import hash_password


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    otp: str = Field(min_length=6, max_length=6)
    new_password: str = Field(min_length=6, max_length=128)


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, background_tasks: BackgroundTasks):
    email = payload.email.strip().lower()
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT customer_id FROM customers WHERE LOWER(email) = %s",
            (email,),
        )
        customer = cur.fetchone()
        if not customer:
            return {
                "status": "ok",
                "message": "If that email is registered, a verification code has been sent.",
            }

        # 60-second cooldown check
        cur.execute(
            """
            SELECT created_at
            FROM email_otps
            WHERE email = %s AND purpose = 'password_reset'
            ORDER BY id DESC
            LIMIT 1
            """,
            (email,),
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
            VALUES (%s, 'password_reset', %s, %s, 0)
            """,
            (email, hash_otp(otp), otp_expiry(10)),
        )
        conn.commit()

    background_tasks.add_task(send_otp_email, email, otp, "password_reset")
    return {
        "status": "ok",
        "message": "If that email is registered, a verification code has been sent.",
    }


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, background_tasks: BackgroundTasks):
    email = payload.email.strip().lower()
    otp_hashed = hash_otp(payload.otp)
    now_utc = datetime.now(timezone.utc)

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, otp_hash, expires_at, COALESCE(attempts, 0) AS attempts
            FROM email_otps
            WHERE email = %s
              AND purpose = 'password_reset'
              AND used = FALSE
            ORDER BY id DESC
            LIMIT 1
            """,
            (email,),
        )
        otp_row = cur.fetchone()
        if not otp_row:
            raise HTTPException(
                status_code=400,
                detail="No active reset code found. Please request a new one.",
            )

        expires_at = otp_row["expires_at"]
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at < now_utc:
            raise HTTPException(status_code=400, detail="Verification code expired")

        if otp_row["attempts"] >= MAX_OTP_ATTEMPTS:
            cur.execute("UPDATE email_otps SET used = TRUE WHERE id = %s", (otp_row["id"],))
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

        cur.execute("UPDATE email_otps SET used = TRUE WHERE id = %s", (otp_row["id"],))
        cur.execute(
            "UPDATE customers SET password_hash = %s WHERE LOWER(email) = %s",
            (hash_password(payload.new_password), email),
        )
        conn.commit()

    background_tasks.add_task(
        send_security_alert_email,
        email,
        "Password Changed",
        "Your NovaBank password was reset using a verified OTP code.",
    )
    return {"status": "password_reset", "message": "Password updated successfully."}


class VerifyResetOtpRequest(BaseModel):
    email: EmailStr
    otp: str = Field(min_length=6, max_length=6)


@router.post("/verify-reset-otp")
def verify_reset_otp(payload: VerifyResetOtpRequest):
    email = payload.email.strip().lower()
    otp_hashed = hash_otp(payload.otp)
    now_utc = datetime.now(timezone.utc)

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, otp_hash, expires_at, COALESCE(attempts, 0) AS attempts
            FROM email_otps
            WHERE email = %s
              AND purpose = 'password_reset'
              AND used = FALSE
            ORDER BY id DESC
            LIMIT 1
            """,
            (email,),
        )
        otp_row = cur.fetchone()
        if not otp_row:
            raise HTTPException(
                status_code=400,
                detail="No active reset code found. Please request a new one.",
            )

        expires_at = otp_row["expires_at"]
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at < now_utc:
            raise HTTPException(status_code=400, detail="Verification code expired")

        if otp_row["attempts"] >= MAX_OTP_ATTEMPTS:
            cur.execute("UPDATE email_otps SET used = TRUE WHERE id = %s", (otp_row["id"],))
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

    return {"status": "verified", "email": email}
