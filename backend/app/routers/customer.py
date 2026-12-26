from app.audit_service import log_audit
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
            SELECT account_id, account_number, account_type, balance, status, daily_limit, created_at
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


@router.get("/accounts/{account_id}/statement")
def download_statement_csv(
    account_id: int,
    start_date: str | None = None,
    end_date: str | None = None,
    user: dict = Depends(parse_token),
):
    import csv
    import io
    from fastapi.responses import StreamingResponse

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT account_number, customer_id FROM accounts WHERE account_id = %s",
            (account_id,),
        )
        acc = cur.fetchone()
        if not acc:
            raise HTTPException(status_code=404, detail="Account not found")
        if user["role"] == "customer" and acc["customer_id"] != user["user_id"]:
            raise HTTPException(status_code=403, detail="Not authorized for this account")

        query = """
            SELECT txn_timestamp, reference_id, txn_type, amount, description
            FROM transactions
            WHERE account_id = %s
        """
        params = [account_id]

        if start_date:
            query += " AND txn_timestamp >= %s::date"
            params.append(start_date)
        if end_date:
            query += " AND txn_timestamp < (%s::date + INTERVAL '1 day')"
            params.append(end_date)

        query += " ORDER BY txn_timestamp DESC"
        cur.execute(query, tuple(params))
        rows = cur.fetchall()

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["Date (UTC)", "Reference ID", "Type", "Amount ($)", "Description"])
    for r in rows:
        writer.writerow([
            r["txn_timestamp"].strftime("%Y-%m-%d %H:%M:%S") if r["txn_timestamp"] else "",
            r["reference_id"] or "",
            r["txn_type"] or "",
            f"{float(r['amount']):.2f}",
            r["description"] or "",
        ])

    buffer.seek(0)
    filename = f"novabank_statement_{acc['account_number']}.csv"
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


from pydantic import BaseModel, Field


class AccountStatusRequest(BaseModel):
    status: str = Field(pattern="^(active|frozen)$")


class AccountLimitRequest(BaseModel):
    daily_limit: float = Field(ge=100, le=50000)


@router.patch("/accounts/{account_id}/status")
def update_account_status(
    account_id: int,
    payload: AccountStatusRequest,
    user: dict = Depends(parse_token),
):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT customer_id FROM accounts WHERE account_id = %s",
            (account_id,),
        )
        acc = cur.fetchone()
        if not acc:
            raise HTTPException(status_code=404, detail="Account not found")
        if user["role"] == "customer" and acc["customer_id"] != user["user_id"]:
            raise HTTPException(status_code=403, detail="Not authorized for this account")

        cur.execute(
            """
            UPDATE accounts
            SET status = %s
            WHERE account_id = %s
            RETURNING account_id, status
            """,
            (payload.status, account_id),
        )
        updated = cur.fetchone()
        conn.commit()
        log_audit(
            actor_id=user.get("user_id"),
            actor_role=user.get("role", "unknown"),
            action="ACCOUNT_STATUS_CHANGED",
            target_type="account",
            target_id=account_id,
            details=f"Account #{account_id} set to {payload.status}",
        )
        return updated


@router.patch("/accounts/{account_id}/limit")
def update_account_limit(
    account_id: int,
    payload: AccountLimitRequest,
    user: dict = Depends(parse_token),
):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT customer_id FROM accounts WHERE account_id = %s",
            (account_id,),
        )
        acc = cur.fetchone()
        if not acc:
            raise HTTPException(status_code=404, detail="Account not found")
        if user["role"] == "customer" and acc["customer_id"] != user["user_id"]:
            raise HTTPException(status_code=403, detail="Not authorized for this account")

        cur.execute(
            """
            UPDATE accounts
            SET daily_limit = %s
            WHERE account_id = %s
            RETURNING account_id, daily_limit
            """,
            (payload.daily_limit, account_id),
        )
        updated = cur.fetchone()
        conn.commit()
        log_audit(
            actor_id=user.get("user_id"),
            actor_role=user.get("role", "unknown"),
            action="DAILY_LIMIT_UPDATED",
            target_type="account",
            target_id=account_id,
            details=f"Account #{account_id} daily limit set to ${payload.daily_limit:,.2f}",
        )
        return updated


from app.security import hash_password, verify_password


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=8, max_length=128)


@router.post("/me/change-password")
def change_password(
    payload: ChangePasswordRequest, user: dict = Depends(parse_token)
):
    if user["role"] != "customer":
        raise HTTPException(status_code=403, detail="Customer access required")
    if payload.current_password == payload.new_password:
        raise HTTPException(
            status_code=400,
            detail="New password must be different from current password",
        )

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT password_hash FROM customers WHERE customer_id = %s",
            (user["user_id"],),
        )
        cust = cur.fetchone()
        if not cust or not verify_password(
            payload.current_password, cust["password_hash"]
        ):
            raise HTTPException(
                status_code=400, detail="Current password is incorrect"
            )

        cur.execute(
            """
            UPDATE customers
            SET password_hash = %s
            WHERE customer_id = %s
            """,
            (hash_password(payload.new_password), user["user_id"]),
        )
        conn.commit()

    log_audit(
        actor_id=user["user_id"],
        actor_role="customer",
        action="PASSWORD_CHANGED",
        target_type="customer",
        target_id=user["user_id"],
        details="Customer changed their account password",
    )
    return {"status": "password_updated"}
