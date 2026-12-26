from datetime import datetime, timezone
from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel, EmailStr, Field

from app.database import get_conn
from app.email_service import generate_otp, hash_otp, otp_expiry, send_otp_email

router = APIRouter(prefix="/auth", tags=["OTP Verification"])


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

        otp = generate_otp()
        cur.execute(
            """
            INSERT INTO email_otps (email, purpose, otp_hash, expires_at)
            VALUES (%s, 'signup', %s, %s)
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
            SELECT id, expires_at
            FROM email_otps
            WHERE email = %s
              AND purpose = 'signup'
              AND otp_hash = %s
              AND used = FALSE
            ORDER BY id DESC
            LIMIT 1
            """,
            (email, otp_hashed),
        )
        otp_row = cur.fetchone()
        if not otp_row:
            raise HTTPException(status_code=400, detail="Invalid verification code")

        expires_at = otp_row["expires_at"]
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at < now_utc:
            raise HTTPException(status_code=400, detail="Verification code expired")

        cur.execute("UPDATE email_otps SET used = TRUE WHERE id = %s", (otp_row["id"],))
        conn.commit()

    return {"status": "verified", "email": email}
