import uuid
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException

from app.database import get_conn
from app.email_service import send_transaction_alert_email
from app.schemas import AmountRequest
from app.security import parse_token

router = APIRouter(tags=["Customer Banking"])


@router.get("/me/accounts")
def my_accounts(user: dict = Depends(parse_token)):
    if user["role"] != "customer":
        raise HTTPException(status_code=403, detail="Customer access required")
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT account_id, account_number, account_type, balance, status, created_at
            FROM accounts
            WHERE customer_id = %s
            ORDER BY account_id
            """,
            (user["user_id"],),
        )
        return cur.fetchall()


@router.get("/accounts/{account_id}/transactions")
def get_transactions(account_id: int, user: dict = Depends(parse_token)):
    with get_conn() as conn, conn.cursor() as cur:
        if user["role"] == "customer":
            cur.execute(
                "SELECT customer_id FROM accounts WHERE account_id = %s",
                (account_id,),
            )
            acc = cur.fetchone()
            if not acc or acc["customer_id"] != user["user_id"]:
                raise HTTPException(status_code=403, detail="Not authorized for this account")

        cur.execute(
            """
            SELECT transaction_id, account_id, txn_type, amount, reference_id, description, txn_timestamp
            FROM transactions
            WHERE account_id = %s
            ORDER BY txn_timestamp DESC
            LIMIT 50
            """,
            (account_id,),
        )
        return cur.fetchall()


@router.post("/accounts/{account_id}/deposit")
def deposit(
    account_id: int,
    payload: AmountRequest,
    background_tasks: BackgroundTasks,
    user: dict = Depends(parse_token),
):
    ref = f"DEP-{uuid.uuid4().hex[:8].upper()}"
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT a.account_id, a.customer_id, a.balance, a.status, c.email
            FROM accounts a
            JOIN customers c ON c.customer_id = a.customer_id
            WHERE a.account_id = %s
            FOR UPDATE OF a
            """,
            (account_id,),
        )
        acc = cur.fetchone()
        if not acc:
            raise HTTPException(status_code=404, detail="Account not found")
        if user["role"] == "customer" and acc["customer_id"] != user["user_id"]:
            raise HTTPException(status_code=403, detail="Not authorized for this account")
        if acc["status"] != "active":
            raise HTTPException(status_code=400, detail="Account is frozen")

        cur.execute(
            "UPDATE accounts SET balance = balance + %s WHERE account_id = %s RETURNING balance",
            (payload.amount, account_id),
        )
        new_bal = cur.fetchone()["balance"]
        cur.execute(
            """
            INSERT INTO transactions (account_id, txn_type, amount, reference_id, description)
            VALUES (%s, 'deposit', %s, %s, %s)
            """,
            (account_id, payload.amount, ref, payload.description),
        )
        conn.commit()

        background_tasks.add_task(
            send_transaction_alert_email,
            acc["email"],
            "Deposit (Credit)",
            payload.amount,
            ref,
            new_bal,
            payload.description or "",
        )
        return {"account_id": account_id, "reference_id": ref, "new_balance": new_bal}


@router.post("/accounts/{account_id}/withdraw")
def withdraw(
    account_id: int,
    payload: AmountRequest,
    background_tasks: BackgroundTasks,
    user: dict = Depends(parse_token),
):
    ref = f"WDR-{uuid.uuid4().hex[:8].upper()}"
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT a.account_id, a.customer_id, a.balance, a.status, c.email
            FROM accounts a
            JOIN customers c ON c.customer_id = a.customer_id
            WHERE a.account_id = %s
            FOR UPDATE OF a
            """,
            (account_id,),
        )
        acc = cur.fetchone()
        if not acc:
            raise HTTPException(status_code=404, detail="Account not found")
        if user["role"] == "customer" and acc["customer_id"] != user["user_id"]:
            raise HTTPException(status_code=403, detail="Not authorized for this account")
        if acc["status"] != "active":
            raise HTTPException(status_code=400, detail="Account is frozen")
        if acc["balance"] < payload.amount:
            raise HTTPException(status_code=400, detail="Insufficient balance")

        cur.execute(
            "UPDATE accounts SET balance = balance - %s WHERE account_id = %s RETURNING balance",
            (payload.amount, account_id),
        )
        new_bal = cur.fetchone()["balance"]
        cur.execute(
            """
            INSERT INTO transactions (account_id, txn_type, amount, reference_id, description)
            VALUES (%s, 'withdrawal', %s, %s, %s)
            """,
            (account_id, payload.amount, ref, payload.description),
        )
        conn.commit()

        background_tasks.add_task(
            send_transaction_alert_email,
            acc["email"],
            "Withdrawal (Debit)",
            payload.amount,
            ref,
            new_bal,
            payload.description or "",
        )
        return {"account_id": account_id, "reference_id": ref, "new_balance": new_bal}
