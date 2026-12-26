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


def _send_email(to_email: str, subject: str, body: str) -> None:
    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com")
    smtp_port = int(os.getenv("SMTP_PORT", "587"))
    smtp_user = os.getenv("SMTP_USER", "")
    smtp_password = os.getenv("SMTP_PASSWORD", "")
    from_email = os.getenv("FROM_EMAIL", smtp_user)

    if not smtp_user or not smtp_password:
        raise RuntimeError("SMTP_USER or SMTP_PASSWORD is not configured in .env")

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"NovaBank <{from_email}>"
    msg["To"] = to_email
    msg.set_content(body)

    with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
        server.starttls()
        server.login(smtp_user, smtp_password)
        server.send_message(msg)


def send_otp_email(to_email: str, otp: str, purpose: str) -> None:
    actions = {
        "signup": "complete your NovaBank signup",
        "password_reset": "reset your NovaBank password",
        "email_change": "verify your new NovaBank email address",
    }
    action = actions.get(purpose, "verify your NovaBank request")

    _send_email(
        to_email=to_email,
        subject=f"NovaBank Verification Code: {otp}",
        body=(
            f"Hi,\n\n"
            f"Your 6-digit verification code to {action} is:\n\n"
            f"    {otp}\n\n"
            f"This code expires in 10 minutes. If you did not request this, you can safely ignore this email.\n\n"
            f"— NovaBank"
        ),
    )


def send_welcome_email(to_email: str, full_name: str, account_number: str) -> None:
    _send_email(
        to_email=to_email,
        subject="Welcome to NovaBank! Your account is ready",
        body=(
            f"Hi {full_name},\n\n"
            f"Welcome to NovaBank! Your new Savings account has been opened and verified.\n\n"
            f"Account Number: {account_number}\n"
            f"Opening Bonus:  $1,000.00\n\n"
            f"You can sign in anytime at https://novabank-fullstack.amplify.app\n\n"
            f"— NovaBank"
        ),
    )


def send_security_alert_email(to_email: str, event_title: str, details: str) -> None:
    timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    _send_email(
        to_email=to_email,
        subject=f"NovaBank Security Alert: {event_title}",
        body=(
            f"Hi,\n\n"
            f"We noticed a security change on your NovaBank account:\n\n"
            f"Event: {event_title}\n"
            f"Details: {details}\n"
            f"Time: {timestamp}\n\n"
            f"If this was you, no action is needed. If you did not make this change, "
            f"please reset your password immediately.\n\n"
            f"— NovaBank Security Team"
        ),
    )


def send_transaction_alert_email(
    to_email: str,
    txn_label: str,
    amount: float,
    reference_id: str,
    new_balance: float | None = None,
    description: str = "",
) -> None:
    balance_line = (
        f"Updated Balance: ${float(new_balance):,.2f}\n"
        if new_balance is not None
        else ""
    )
    desc_line = f"Note: {description}\n" if description else ""
    _send_email(
        to_email=to_email,
        subject=f"NovaBank Alert: {txn_label} of ${float(amount):,.2f}",
        body=(
            f"Hi,\n\n"
            f"Here is your NovaBank transaction receipt:\n\n"
            f"Type: {txn_label}\n"
            f"Amount: ${float(amount):,.2f}\n"
            f"{balance_line}"
            f"Reference ID: {reference_id}\n"
            f"{desc_line}\n"
            f"— NovaBank"
        ),
    )
