from datetime import datetime, timezone, timedelta
from pathlib import Path
import subprocess
import sys

from fastapi import APIRouter, Depends, HTTPException, Query
from app.database import get_conn
from app.routers.admin import require_admin

router = APIRouter(prefix="/analytics", tags=["Analytics"])

IST = timezone(timedelta(hours=5, minutes=30))
ETL_SCRIPT = Path.home() / "novabank-fullstack/backend/etl_pipeline.py"
ETL_LOG = Path.home() / "novabank-etl.log"


def get_last_synced() -> str | None:
    if ETL_LOG.exists():
        ts = datetime.fromtimestamp(ETL_LOG.stat().st_mtime, tz=IST)
        return ts.strftime("%d %b %Y, %I:%M %p IST")
    return None


@router.get("/summary")
def get_analytics_summary(
    limit: int = Query(default=5, ge=1, le=500, description="Number of top customers to return"),
    _admin: dict = Depends(require_admin),
):
    with get_conn() as conn, conn.cursor() as cur:
        # 1. Volume by Branch
        cur.execute(
            """
            SELECT COALESCE(b.branch_name, 'Unassigned') AS branch_name,
                   COUNT(*) AS txn_count,
                   COALESCE(SUM(f.amount), 0)::FLOAT AS total_volume
            FROM dw.fact_transactions f
            LEFT JOIN dw.dim_branch b ON f.branch_key = b.branch_key
            GROUP BY b.branch_name
            ORDER BY total_volume DESC;
            """
        )
        branch_volume = cur.fetchall()

        # 2. Monthly Net Flow
        cur.execute(
            """
            SELECT d.year_num,
                   d.month_num,
                   d.month_name,
                   COUNT(*) AS txn_count,
                   COALESCE(SUM(f.signed_amount), 0)::FLOAT AS net_flow
            FROM dw.fact_transactions f
            JOIN dw.dim_date d ON f.date_key = d.date_key
            GROUP BY d.year_num, d.month_num, d.month_name
            ORDER BY d.year_num, d.month_num;
            """
        )
        monthly_flow = cur.fetchall()

        # 3. Top N Customers by Volume
        cur.execute(
            """
            SELECT c.full_name,
                   COUNT(*) AS txn_count,
                   COALESCE(SUM(f.amount), 0)::FLOAT AS total_volume
            FROM dw.fact_transactions f
            JOIN dw.dim_customer c ON f.customer_key = c.customer_key
            GROUP BY c.full_name
            ORDER BY total_volume DESC
            LIMIT %s;
            """,
            (limit,),
        )
        top_customers = cur.fetchall()

        # 4. Overall Totals
        cur.execute(
            """
            SELECT COUNT(*) AS total_txns,
                   COALESCE(SUM(amount), 0)::FLOAT AS total_volume,
                   COALESCE(SUM(signed_amount), 0)::FLOAT AS net_flow
            FROM dw.fact_transactions;
            """
        )
        totals = cur.fetchone()

    return {
        "totals": totals,
        "branch_volume": branch_volume,
        "monthly_flow": monthly_flow,
        "top_customers": top_customers,
        "limit": limit,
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

    return {
        "status": "success",
        "last_synced": get_last_synced(),
        "output": result.stdout.strip()[-500:],
    }
