from datetime import datetime, timezone, timedelta
from pathlib import Path
import subprocess
import sys
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from app.database import get_conn
from app.routers.admin import require_admin

router = APIRouter(prefix="/analytics", tags=["Analytics"])

IST = timezone(timedelta(hours=5, minutes=30))
ETL_SCRIPT = Path.home() / "novabank-fullstack/backend/etl_pipeline.py"
ETL_LOG = Path.home() / "novabank-etl.log"


def get_last_synced() -> Optional[str]:
    if ETL_LOG.exists():
        ts = datetime.fromtimestamp(ETL_LOG.stat().st_mtime, tz=IST)
        return ts.strftime("%d %b %Y, %I:%M %p IST")
    return None


@router.get("/summary")
def get_analytics_summary(
    limit: int = Query(default=5, ge=1, le=500, description="Number of top customers to return"),
    days: int = Query(default=0, ge=0, le=3650, description="0 = All Time, else last N days"),
    txn_type: str = Query(default="ALL", description="ALL, DEPOSIT, WITHDRAWAL, or TRANSFER"),
    _admin: dict = Depends(require_admin),
):
    conditions = []
    params = []

    if days > 0:
        cutoff_key = int((datetime.now(tz=IST) - timedelta(days=days)).strftime("%Y%m%d"))
        conditions.append("f.date_key >= %s")
        params.append(cutoff_key)

    clean_type = txn_type.strip().upper()
    if clean_type and clean_type != "ALL":
        conditions.append("UPPER(f.txn_type) = %s")
        params.append(clean_type)

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""

    with get_conn() as conn, conn.cursor() as cur:
        # 1. Volume by Branch
        cur.execute(
            f"""
            SELECT COALESCE(b.branch_name, 'Unassigned') AS branch_name,
                   COUNT(*) AS txn_count,
                   COALESCE(SUM(f.amount), 0)::FLOAT AS total_volume
            FROM dw.fact_transactions f
            LEFT JOIN dw.dim_branch b ON f.branch_key = b.branch_key
            {where_sql}
            GROUP BY b.branch_name
            ORDER BY total_volume DESC;
            """,
            tuple(params),
        )
        branch_volume = cur.fetchall()

        # 2. Monthly Net Flow
        cur.execute(
            f"""
            SELECT d.year_num,
                   d.month_num,
                   d.month_name,
                   COUNT(*) AS txn_count,
                   COALESCE(SUM(f.signed_amount), 0)::FLOAT AS net_flow
            FROM dw.fact_transactions f
            JOIN dw.dim_date d ON f.date_key = d.date_key
            {where_sql}
            GROUP BY d.year_num, d.month_num, d.month_name
            ORDER BY d.year_num, d.month_num;
            """,
            tuple(params),
        )
        monthly_flow = cur.fetchall()

        # 3. Top N Customers by Volume
        cur.execute(
            f"""
            SELECT c.full_name,
                   COUNT(*) AS txn_count,
                   COALESCE(SUM(f.amount), 0)::FLOAT AS total_volume
            FROM dw.fact_transactions f
            JOIN dw.dim_customer c ON f.customer_key = c.customer_key
            {where_sql}
            GROUP BY c.full_name
            ORDER BY total_volume DESC
            LIMIT %s;
            """,
            tuple(params + [limit]),
        )
        top_customers = cur.fetchall()

        # 4. Overall Totals
        cur.execute(
            f"""
            SELECT COUNT(*) AS total_txns,
                   COALESCE(SUM(f.amount), 0)::FLOAT AS total_volume,
                   COALESCE(SUM(f.signed_amount), 0)::FLOAT AS net_flow
            FROM dw.fact_transactions f
            {where_sql};
            """,
            tuple(params),
        )
        totals = cur.fetchone()

    return {
        "totals": totals,
        "branch_volume": branch_volume,
        "monthly_flow": monthly_flow,
        "top_customers": top_customers,
        "limit": limit,
        "days": days,
        "txn_type": clean_type,
        "last_synced": get_last_synced(),
    }


@router.post("/run-etl")
def run_etl_now(_admin: dict = Depends(require_admin)):
    if not ETL_SCRIPT.exists():
        raise HTTPException(status_code=404, detail="ETL script not found on server")

    try:
        result = subprocess.run(
            [sys.executable, str(ETL_SCRIPT)],
            capture_output=True,
            text=True,
            timeout=120,
            check=False,
        )
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=504, detail="ETL pipeline timed out")

    timestamp = datetime.now(tz=IST).strftime("%Y-%m-%d %H:%M:%S IST")
    with ETL_LOG.open("a", encoding="utf-8") as log_file:
        log_file.write(f"\n--- Manual ETL Run ({timestamp}) ---\n")
        if result.stdout:
            log_file.write(result.stdout + "\n")
        if result.stderr:
            log_file.write(result.stderr + "\n")

    if result.returncode != 0:
        raise HTTPException(
            status_code=500,
            detail=f"ETL failed (exit {result.returncode}): {result.stderr.strip()[:300]}",
        )

    actor = _admin.get("email") or _admin.get("sub") or "admin"
    log_audit_event(actor, "MANUAL_ETL_RUN", f"ETL succeeded at {timestamp}")
    return {
        "status": "success",
        "last_synced": get_last_synced(),
        "output": result.stdout.strip()[-500:],
    }

def ensure_audit_table():
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS public.audit_logs (
                log_id SERIAL PRIMARY KEY,
                actor_email TEXT NOT NULL,
                action TEXT NOT NULL,
                details TEXT,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
            """
        )
        conn.commit()


def log_audit_event(actor_email: str, action: str, details: str = ""):
    try:
        ensure_audit_table()
        with get_conn() as conn, conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.audit_logs (actor_email, action, details)
                VALUES (%s, %s, %s);
                """,
                (actor_email, action, details),
            )
            conn.commit()
    except Exception:
        pass


@router.get("/audit-logs")
def get_audit_logs(
    limit: int = Query(default=15, ge=1, le=100),
    _admin: dict = Depends(require_admin),
):
    ensure_audit_table()
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT log_id, actor_email, action, details, created_at
            FROM public.audit_logs
            ORDER BY created_at DESC
            LIMIT %s;
            """,
            (limit,),
        )
        rows = cur.fetchall()
    return {"logs": rows}
