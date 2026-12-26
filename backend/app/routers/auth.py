import uuid
import psycopg2
from fastapi import APIRouter, BackgroundTasks, HTTPException

from app.database import get_conn
from app.email_service import send_welcome_email
from app.schemas import LoginRequest, RegisterRequest
from app.security import hash_password, make_token, verify_password

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register")
def register_customer(payload: RegisterRequest, background_tasks: BackgroundTasks):
    email = payload.email.lower().strip()
    with get_conn() as conn, conn.cursor() as cur:
        # Enforce that signup OTP was verified within the last 30 minutes
        cur.execute(
            """
            SELECT id
            FROM email_otps
            WHERE email = %s
              AND purpose = 'signup'
              AND used = TRUE
              AND created_at >= NOW() - INTERVAL '30 minutes'
            ORDER BY id DESC
            LIMIT 1
            """,
            (email,),
        )
        if not cur.fetchone():
            raise HTTPException(
                status_code=403,
                detail="Please verify your email with OTP before registering",
            )

        cur.execute(
            "SELECT branch_id FROM branches WHERE branch_code = %s",
            (payload.branch_code,),
        )
        branch = cur.fetchone()
        if not branch:
            raise HTTPException(status_code=404, detail="Branch not found")

        try:
            cur.execute(
                """
                INSERT INTO customers (full_name, email, phone, branch_id, kyc_status, password_hash, role)
                VALUES (%s, %s, %s, %s, 'verified', %s, 'customer')
                RETURNING customer_id, full_name, email, phone, role;
                """,
                (
                    payload.full_name.strip(),
                    email,
                    payload.phone.strip(),
                    branch["branch_id"],
                    hash_password(payload.password),
                ),
            )
            cust = cur.fetchone()

            # Auto-open a starter savings account with a $1,000 welcome deposit
            acc_number = f"NB{uuid.uuid4().hex[:10].upper()}"
            cur.execute(
                """
                INSERT INTO accounts (account_number, customer_id, branch_id, account_type, balance, status)
                VALUES (%s, %s, %s, 'savings', 1000.00, 'active')
                RETURNING account_id;
                """,
                (acc_number, cust["customer_id"], branch["branch_id"]),
            )
            acc = cur.fetchone()

            cur.execute(
                """
                INSERT INTO transactions (account_id, txn_type, amount, reference_id, description)
                VALUES (%s, 'deposit', 1000.00, %s, 'Welcome bonus deposit');
                """,
                (acc["account_id"], f"WELCOME-{acc_number}"),
            )

            conn.commit()
            background_tasks.add_task(
                send_welcome_email,
                cust["email"],
                cust["full_name"],
                acc_number,
            )
            token = make_token(cust["customer_id"], "customer", cust["email"])
            return {"token": token, "user": cust}

        except psycopg2.IntegrityError:
            conn.rollback()
            raise HTTPException(
                status_code=400, detail="An account with this email already exists"
            )


@router.post("/customer/login")
def customer_login(payload: LoginRequest):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT customer_id, full_name, email, phone, role, password_hash
            FROM customers
            WHERE LOWER(email) = %s
            """,
            (payload.email.lower().strip(),),
        )
        cust = cur.fetchone()
        if not cust or not verify_password(payload.password, cust["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid email or password")

        token = make_token(cust["customer_id"], "customer", cust["email"])
        return {
            "token": token,
            "user": {
                "customer_id": cust["customer_id"],
                "full_name": cust["full_name"],
                "email": cust["email"],
                "phone": cust["phone"],
                "role": "customer",
            },
        }


@router.post("/admin/login")
def admin_login(payload: LoginRequest):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT admin_id, full_name, email, role, password_hash
            FROM admin_users
            WHERE LOWER(email) = %s
            """,
            (payload.email.lower().strip(),),
        )
        admin = cur.fetchone()
        if not admin or not verify_password(payload.password, admin["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid management credentials")

        token = make_token(admin["admin_id"], "admin", admin["email"])
        return {
            "token": token,
            "user": {
                "admin_id": admin["admin_id"],
                "full_name": admin["full_name"],
                "email": admin["email"],
                "role": "admin",
            },
        }
