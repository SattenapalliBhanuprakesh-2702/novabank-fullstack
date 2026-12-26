import hashlib
import os
import secrets
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage


def generate_otp() -> str:
    return f"{secrets.randbelow(900000) + 100000}"


def hash_otp(otp: str) -> str:
    return hashlib.sha256(otp.strip().encode("utf-8")).hexdigest()


def otp_expiry(minutes: int = 10) -> datetime:
    return datetime.now(timezone.utc) + timedelta(minutes=minutes)


def send_otp_email(to_email: str, otp: str, purpose: str) -> None:
    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com")
    smtp_port = int(os.getenv("SMTP_PORT", "587"))
    smtp_user = os.getenv("SMTP_USER", "")
    smtp_password = os.getenv("SMTP_PASSWORD", "")
    from_email = os.getenv("FROM_EMAIL", smtp_user)

    if not smtp_user or not smtp_password:
        raise RuntimeError("SMTP_USER or SMTP_PASSWORD is not configured in .env")

    action = (
        "complete your NovaBank signup"
        if purpose == "signup"
        else "verify your new NovaBank email address"
    )

    msg = EmailMessage()
    msg["Subject"] = f"NovaBank Verification Code: {otp}"
    msg["From"] = f"NovaBank <{from_email}>"
    msg["To"] = to_email
    msg.set_content(
        f"Hi,\n\n"
        f"Your 6-digit verification code to {action} is:\n\n"
        f"    {otp}\n\n"
        f"This code expires in 10 minutes. If you did not request this, you can safely ignore this email.\n\n"
        f"— NovaBank"
    )

    with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
        server.starttls()
        server.login(smtp_user, smtp_password)
        server.send_message(msg)
