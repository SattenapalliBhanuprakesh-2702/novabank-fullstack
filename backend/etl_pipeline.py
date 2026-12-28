from datetime import datetime
from decimal import Decimal
from dotenv import load_dotenv

load_dotenv(".env")
from app.database import get_conn


DEBIT_TYPES = {"debit", "withdrawal", "transfer_out", "fee", "payment"}


def load_dim_date(cur, dates):
    seen = set()
    for dt in dates:
        if not dt:
            continue
        d = dt.date() if isinstance(dt, datetime) else dt
        if d in seen:
            continue
        seen.add(d)
        date_key = int(d.strftime("%Y%m%d"))
        cur.execute(
            """
            INSERT INTO dw.dim_date (
                date_key, full_date, day_of_week, day_name,
                month_num, month_name, quarter_num, year_num, is_weekend
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (date_key) DO NOTHING
            """,
            (
                date_key,
                d,
                d.isoweekday(),
                d.strftime("%A"),
                d.month,
                d.strftime("%B"),
                (d.month - 1) // 3 + 1,
                d.year,
                d.isoweekday() >= 6,
            ),
        )


def run_etl():
    with get_conn() as conn, conn.cursor() as cur:
        # 1. EXTRACT & LOAD: dim_branch
        cur.execute("SELECT branch_id, branch_code, branch_name, city FROM public.branches")
        branches = cur.fetchall()
        for b in branches:
            cur.execute(
                """
                INSERT INTO dw.dim_branch (branch_id, branch_code, branch_name, city, loaded_at)
                VALUES (%s, %s, %s, %s, CURRENT_TIMESTAMP)
                ON CONFLICT (branch_id) DO UPDATE SET
                    branch_code = EXCLUDED.branch_code,
                    branch_name = EXCLUDED.branch_name,
                    city = EXCLUDED.city,
                    loaded_at = CURRENT_TIMESTAMP
                """,
                (
                    b["branch_id"],
                    (b["branch_code"] or "UNK").strip().upper(),
                    (b["branch_name"] or "Unknown Branch").strip(),
                    (b["city"] or "Unknown").strip(),
                ),
            )

        # Lookup branch_id -> branch_key
        cur.execute("SELECT branch_id, branch_key FROM dw.dim_branch")
        branch_map = {r["branch_id"]: r["branch_key"] for r in cur.fetchall()}

        # 2. EXTRACT & LOAD: dim_customer
        cur.execute(
            """
            SELECT customer_id, full_name, email, phone,
                   COALESCE(branch, 'Guntur Main Branch') AS branch_name,
                   COALESCE(kyc_status, 'verified') AS kyc_status,
                   created_at
            FROM public.customers
            """
        )
        customers = cur.fetchall()
        for c in customers:
            cur.execute(
                """
                INSERT INTO dw.dim_customer (
                    customer_id, full_name, email, phone, branch_name, kyc_status, created_at, loaded_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
                ON CONFLICT (customer_id) DO UPDATE SET
                    full_name = EXCLUDED.full_name,
                    email = EXCLUDED.email,
                    phone = EXCLUDED.phone,
                    branch_name = EXCLUDED.branch_name,
                    kyc_status = EXCLUDED.kyc_status,
                    loaded_at = CURRENT_TIMESTAMP
                """,
                (
                    c["customer_id"],
                    (c["full_name"] or "").strip(),
                    (c["email"] or "").strip().lower(),
                    (c["phone"] or "").strip(),
                    c["branch_name"].strip(),
                    c["kyc_status"].strip().lower(),
                    c["created_at"],
                ),
            )

        # Lookup customer_id -> customer_key
        cur.execute("SELECT customer_id, customer_key FROM dw.dim_customer")
        customer_map = {r["customer_id"]: r["customer_key"] for r in cur.fetchall()}

        # 3. EXTRACT & LOAD: dim_account
        cur.execute(
            """
            SELECT account_id, account_number, account_type, status, customer_id, branch_id
            FROM public.accounts
            """
        )
        accounts = cur.fetchall()
        account_customer_map = {}
        account_branch_map = {}
        for a in accounts:
            cust_key = customer_map.get(a["customer_id"])
            br_key = branch_map.get(a["branch_id"])
            account_customer_map[a["account_id"]] = cust_key
            account_branch_map[a["account_id"]] = br_key
            cur.execute(
                """
                INSERT INTO dw.dim_account (
                    account_id, account_number, account_type, status, customer_key, branch_key, loaded_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
                ON CONFLICT (account_id) DO UPDATE SET
                    account_number = EXCLUDED.account_number,
                    account_type = EXCLUDED.account_type,
                    status = EXCLUDED.status,
                    customer_key = EXCLUDED.customer_key,
                    branch_key = EXCLUDED.branch_key,
                    loaded_at = CURRENT_TIMESTAMP
                """,
                (
                    a["account_id"],
                    (a["account_number"] or "").strip(),
                    (a["account_type"] or "savings").strip().lower(),
                    (a["status"] or "active").strip().lower(),
                    cust_key,
                    br_key,
                ),
            )

        # Lookup account_id -> account_key
        cur.execute("SELECT account_id, account_key FROM dw.dim_account")
        account_map = {r["account_id"]: r["account_key"] for r in cur.fetchall()}

        # 4. EXTRACT, TRANSFORM & LOAD: dim_date + fact_transactions
        cur.execute(
            """
            SELECT transaction_id, account_id, txn_type, amount,
                   COALESCE(txn_timestamp, created_at) AS txn_ts
            FROM public.transactions
            """
        )
        txns = cur.fetchall()
        load_dim_date(cur, [t["txn_ts"] for t in txns])

        for t in txns:
            txn_ts = t["txn_ts"]
            date_key = int(txn_ts.strftime("%Y%m%d")) if txn_ts else None
            txn_type = (t["txn_type"] or "unknown").strip().lower()
            amount = Decimal(str(t["amount"] or 0))
            signed_amount = -abs(amount) if txn_type in DEBIT_TYPES else abs(amount)

            cur.execute(
                """
                INSERT INTO dw.fact_transactions (
                    transaction_id, date_key, account_key, customer_key, branch_key,
                    txn_type, amount, signed_amount, txn_timestamp, loaded_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
                ON CONFLICT (transaction_id) DO UPDATE SET
                    date_key = EXCLUDED.date_key,
                    account_key = EXCLUDED.account_key,
                    customer_key = EXCLUDED.customer_key,
                    branch_key = EXCLUDED.branch_key,
                    txn_type = EXCLUDED.txn_type,
                    amount = EXCLUDED.amount,
                    signed_amount = EXCLUDED.signed_amount,
                    txn_timestamp = EXCLUDED.txn_timestamp,
                    loaded_at = CURRENT_TIMESTAMP
                """,
                (
                    t["transaction_id"],
                    date_key,
                    account_map.get(t["account_id"]),
                    account_customer_map.get(t["account_id"]),
                    account_branch_map.get(t["account_id"]),
                    txn_type,
                    abs(amount),
                    signed_amount,
                    txn_ts,
                ),
            )

        conn.commit()

        # Print row counts for verification
        print("ETL Pipeline completed successfully!")
        for tbl in [
            "dw.dim_date",
            "dw.dim_branch",
            "dw.dim_customer",
            "dw.dim_account",
            "dw.fact_transactions",
        ]:
            cur.execute(f"SELECT COUNT(*) AS cnt FROM {tbl}")
            print(f"  {tbl}: {cur.fetchone()['cnt']} rows")


if __name__ == "__main__":
    run_etl()
