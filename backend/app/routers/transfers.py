import uuid
from typing import Optional
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field

from app.database import get_conn
from app.email_service import send_transaction_alert_email
from app.security import parse_token

router = APIRouter(tags=["Transfers"])


class TransferRequest(BaseModel):
    from_account_id: int
    to_account_id: Optional[int] = None
    recipient: Optional[str] = Field(
        default=None,
        description="Recipient email, phone number, or numeric account ID",
    )
    amount: float = Field(gt=0)
    description: Optional[str] = Field(default="Online transfer", max_length=200)


@router.post("/transfers")
def transfer(
    payload: TransferRequest,
    background_tasks: BackgroundTasks,
    user: dict = Depends(parse_token),
):
    with get_conn() as conn, conn.cursor() as cur:
        to_account_id = payload.to_account_id
        if to_account_id is None:
            raw = (payload.recipient or "").strip()
            if not raw:
                raise HTTPException(
                    status_code=400,
                    detail="Please enter recipient email, phone number, or account ID",
                )

            # 1. Always look up by email or phone first
            cur.execute(
                """
                SELECT a.account_id
                FROM customers c
                JOIN accounts a ON a.customer_id = c.customer_id
                WHERE (LOWER(c.email) = LOWER(%s) OR c.phone = %s)
                  AND a.status = 'active'
                ORDER BY a.account_id ASC
                LIMIT 1
                """,
                (raw, raw),
            )
            match = cur.fetchone()
            if match:
                to_account_id = match["account_id"]
            # 2. Only treat as account_id if it's a short integer (< 7 digits)
            elif raw.isdigit() and len(raw) < 7:
                to_account_id = int(raw)
            else:
                raise HTTPException(
                    status_code=404,
                    detail="No active recipient account found for that email or phone",
                )

        if payload.from_account_id == to_account_id:
            raise HTTPException(
                status_code=400, detail="Cannot transfer to the same account"
            )

        ref = f"TRF-{uuid.uuid4().hex[:8].upper()}"
        first_id, second_id = sorted([payload.from_account_id, to_account_id])

        cur.execute(
            """
            SELECT a.account_id, a.customer_id, a.balance, a.status, a.daily_limit, c.email
            FROM accounts a
            JOIN customers c ON c.customer_id = a.customer_id
            WHERE a.account_id IN (%s, %s)
            FOR UPDATE OF a
            """,
            (first_id, second_id),
        )
        rows = {row["account_id"]: row for row in cur.fetchall()}
        src = rows.get(payload.from_account_id)
        dst = rows.get(to_account_id)

        if not src or not dst:
            raise HTTPException(status_code=404, detail="One or both accounts not found")
        if user["role"] == "customer" and src["customer_id"] != user["user_id"]:
            raise HTTPException(
                status_code=403, detail="You can only transfer from your own account"
            )
        if src["status"] != "active" or dst["status"] != "active":
            raise HTTPException(
                status_code=400, detail="One or both accounts are frozen"
            )
        if src["balance"] < payload.amount:
            raise HTTPException(status_code=400, detail="Insufficient balance")

        # Enforce daily outgoing transfer limit
        cur.execute(
            """
            SELECT COALESCE(SUM(amount), 0) AS sent_today
            FROM transactions
            WHERE account_id = %s
              AND txn_type = 'transfer_out'
              AND txn_timestamp >= CURRENT_DATE
            """,
            (src["account_id"],),
        )
        sent_today = float(cur.fetchone()["sent_today"])
        daily_limit = float(src.get("daily_limit") or 5000.00)
        if sent_today + payload.amount > daily_limit:
            remaining = max(0.0, daily_limit - sent_today)
            raise HTTPException(
                status_code=400,
                detail=f"Daily transfer limit exceeded (${daily_limit:,.2f}/day). Remaining today: ${remaining:,.2f}",
            )

        cur.execute(
            "UPDATE accounts SET balance = balance - %s WHERE account_id = %s RETURNING balance",
            (payload.amount, src["account_id"]),
        )
        src_new_bal = cur.fetchone()["balance"]

        cur.execute(
            "UPDATE accounts SET balance = balance + %s WHERE account_id = %s RETURNING balance",
            (payload.amount, dst["account_id"]),
        )
        dst_new_bal = cur.fetchone()["balance"]

        cur.execute(
            """
            INSERT INTO transactions (account_id, txn_type, amount, reference_id, description)
            VALUES (%s, 'transfer_out', %s, %s, %s)
            """,
            (src["account_id"], payload.amount, ref, payload.description),
        )
        cur.execute(
            """
            INSERT INTO transactions (account_id, txn_type, amount, reference_id, description)
            VALUES (%s, 'transfer_in', %s, %s, %s)
            """,
            (dst["account_id"], payload.amount, ref, payload.description),
        )
        conn.commit()

        # Email receipts for both sender and receiver
        background_tasks.add_task(
            send_transaction_alert_email,
            src["email"],
            "Transfer Sent (Debit)",
            payload.amount,
            ref,
            src_new_bal,
            payload.description or "",
        )
        background_tasks.add_task(
            send_transaction_alert_email,
            dst["email"],
            "Transfer Received (Credit)",
            payload.amount,
            ref,
            dst_new_bal,
            payload.description or "",
        )

        return {
            "reference_id": ref,
            "status": "completed",
            "from_account_id": src["account_id"],
            "to_account_id": dst["account_id"],
            "amount": payload.amount,
        }


class BeneficiaryCreateRequest(BaseModel):
    nickname: str = Field(min_length=1, max_length=80)
    recipient_value: str = Field(
        min_length=1,
        max_length=160,
        description="Recipient email, phone number, or numeric account ID",
    )


@router.get("/me/beneficiaries")
def list_beneficiaries(user: dict = Depends(parse_token)):
    if user["role"] != "customer":
        raise HTTPException(status_code=403, detail="Customer access required")
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT beneficiary_id, nickname, recipient_value, created_at
            FROM beneficiaries
            WHERE customer_id = %s
            ORDER BY nickname ASC, beneficiary_id DESC
            """,
            (user["user_id"],),
        )
        return cur.fetchall()


@router.post("/me/beneficiaries")
def add_beneficiary(
    payload: BeneficiaryCreateRequest, user: dict = Depends(parse_token)
):
    if user["role"] != "customer":
        raise HTTPException(status_code=403, detail="Customer access required")
    nickname = payload.nickname.strip()
    recipient_value = payload.recipient_value.strip()
    if not nickname or not recipient_value:
        raise HTTPException(
            status_code=400, detail="Nickname and recipient are required"
        )

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO beneficiaries (customer_id, nickname, recipient_value)
            VALUES (%s, %s, %s)
            RETURNING beneficiary_id, nickname, recipient_value, created_at
            """,
            (user["user_id"], nickname, recipient_value),
        )
        row = cur.fetchone()
        conn.commit()
        return row


@router.delete("/me/beneficiaries/{beneficiary_id}")
def delete_beneficiary(beneficiary_id: int, user: dict = Depends(parse_token)):
    if user["role"] != "customer":
        raise HTTPException(status_code=403, detail="Customer access required")
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            DELETE FROM beneficiaries
            WHERE beneficiary_id = %s AND customer_id = %s
            RETURNING beneficiary_id
            """,
            (beneficiary_id, user["user_id"]),
        )
        deleted = cur.fetchone()
        if not deleted:
            raise HTTPException(status_code=404, detail="Beneficiary not found")
        conn.commit()
        return {"status": "deleted", "beneficiary_id": beneficiary_id}
