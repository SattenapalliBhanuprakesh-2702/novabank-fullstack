from app.audit_service import log_audit
import uuid
from fastapi import APIRouter, Depends, HTTPException

from app.database import get_conn
from app.schemas import AccountCreate, AccountStatusUpdate
from app.security import parse_token

router = APIRouter(prefix="/admin", tags=["Bank Management"])


def require_admin(user: dict = Depends(parse_token)) -> dict:
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Management access required")
    return user


@router.get("/overview")
def bank_overview(_admin: dict = Depends(require_admin)):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT
                (SELECT COUNT(*) FROM customers) AS total_customers,
                (SELECT COUNT(*) FROM accounts) AS total_accounts,
                (SELECT COALESCE(SUM(balance), 0) FROM accounts) AS total_deposits,
                (SELECT COUNT(*) FROM transactions) AS total_transactions,
                (SELECT COUNT(*) FROM accounts WHERE status = 'frozen') AS frozen_accounts;
            """
        )
        return cur.fetchone()


@router.get("/customers")
def list_customers(_admin: dict = Depends(require_admin)):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT c.customer_id, c.full_name, c.email, c.phone, c.kyc_status,
                   COUNT(a.account_id) AS account_count,
                   COALESCE(SUM(a.balance), 0) AS total_balance
            FROM customers c
            LEFT JOIN accounts a ON c.customer_id = a.customer_id
            GROUP BY c.customer_id
            ORDER BY c.customer_id DESC;
            """
        )
        return cur.fetchall()


@router.get("/accounts")
def list_all_accounts(_admin: dict = Depends(require_admin)):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT a.account_id, a.account_number, a.customer_id, c.full_name,
                   a.account_type, a.balance, a.status, a.created_at
            FROM accounts a
            JOIN customers c ON a.customer_id = c.customer_id
            ORDER BY a.account_id DESC;
            """
        )
        return cur.fetchall()


@router.post("/accounts")
def create_account(payload: AccountCreate, _admin: dict = Depends(require_admin)):
    acc_number = f"NB{uuid.uuid4().hex[:10].upper()}"
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT customer_id, branch_id FROM customers WHERE customer_id = %s",
            (payload.customer_id,),
        )
        cust = cur.fetchone()
        if not cust:
            raise HTTPException(status_code=404, detail="Customer not found")

        cur.execute(
            """
            INSERT INTO accounts (account_number, customer_id, branch_id, account_type, balance, status)
            VALUES (%s, %s, %s, %s, %s, 'active')
            RETURNING *;
            """,
            (
                acc_number,
                cust["customer_id"],
                cust["branch_id"],
                payload.account_type,
                payload.initial_deposit,
            ),
        )
        account = cur.fetchone()
        if payload.initial_deposit > 0:
            cur.execute(
                """
                INSERT INTO transactions (account_id, txn_type, amount, reference_id, description)
                VALUES (%s, 'deposit', %s, %s, 'Opening deposit by manager');
                """,
                (account["account_id"], payload.initial_deposit, f"OPEN-{acc_number}"),
            )
        conn.commit()
        return account


@router.patch("/accounts/{account_id}/status")
def update_account_status(
    account_id: int,
    payload: AccountStatusUpdate,
    _admin: dict = Depends(require_admin),
):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            UPDATE accounts
            SET status = %s
            WHERE account_id = %s
            RETURNING account_id, account_number, status;
            """,
            (payload.status, account_id),
        )
        updated = cur.fetchone()
        if not updated:
            raise HTTPException(status_code=404, detail="Account not found")
        conn.commit()
        return updated

@router.get("/admin/audit-logs")
def list_audit_logs(limit: int = 100, user: dict = Depends(parse_token)):
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    safe_limit = max(1, min(limit, 500))
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT log_id, actor_id, actor_role, action, target_type, target_id, details, created_at
            FROM audit_logs
            ORDER BY created_at DESC, log_id DESC
            LIMIT %s
            """,
            (safe_limit,),
        )
        return cur.fetchall()
