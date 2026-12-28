from fastapi import APIRouter, Depends, Query
from app.database import get_conn
from app.routers.admin import require_admin

router = APIRouter(prefix="/analytics", tags=["Analytics"])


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
    }
