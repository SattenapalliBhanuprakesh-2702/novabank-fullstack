import uuid
from fastapi import APIRouter, Depends, HTTPException

from app.database import get_conn
from app.schemas import TransferRequest
from app.security import parse_token

router = APIRouter(tags=["Transfers"])


@router.post("/transfers")
def transfer(payload: TransferRequest, user: dict = Depends(parse_token)):
    if payload.from_account_id == payload.to_account_id:
        raise HTTPException(
            status_code=400, detail="Cannot transfer to the same account"
        )

    ref = f"TRF-{uuid.uuid4().hex[:8].upper()}"
    # Always lock accounts in ascending ID order to prevent deadlocks
    first_id, second_id = sorted([payload.from_account_id, payload.to_account_id])

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT account_id, customer_id, balance, status
            FROM accounts
            WHERE account_id IN (%s, %s)
            FOR UPDATE
            """,
            (first_id, second_id),
        )
        rows = {row["account_id"]: row for row in cur.fetchall()}
        src = rows.get(payload.from_account_id)
        dst = rows.get(payload.to_account_id)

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

        cur.execute(
            "UPDATE accounts SET balance = balance - %s WHERE account_id = %s",
            (payload.amount, src["account_id"]),
        )
        cur.execute(
            "UPDATE accounts SET balance = balance + %s WHERE account_id = %s",
            (payload.amount, dst["account_id"]),
        )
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
        return {
            "reference_id": ref,
            "status": "completed",
            "from_account_id": src["account_id"],
            "to_account_id": dst["account_id"],
            "amount": payload.amount,
        }