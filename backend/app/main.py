from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import get_conn
from app.routers import analytics, admin, auth, customer, otp, profile, transfers

app = FastAPI(title="NovaBank Full-Stack API", version="3.0.0")

# Allow your local React app (localhost:5173) and Amplify domain to call this API
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["Health"])
def health():
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT 1 AS ok;")
        return {"status": "healthy", "database": "connected"}


# Mount all modular routers
app.include_router(auth.router)
app.include_router(customer.router)
app.include_router(admin.router)
app.include_router(transfers.router)
app.include_router(profile.router)
app.include_router(otp.router)
app.include_router(analytics.router)

@app.get("/health", tags=["Health"])
def health_check():
    from datetime import datetime, timezone, timedelta
    from pathlib import Path
    from app.database import get_conn

    ist = timezone(timedelta(hours=5, minutes=30))
    etl_log = Path.home() / "novabank-etl.log"
    last_etl_sync = None
    if etl_log.exists():
        last_etl_sync = datetime.fromtimestamp(etl_log.stat().st_mtime, tz=ist).strftime(
            "%d %b %Y, %I:%M %p IST"
        )

    db_status = "ok"
    try:
        with get_conn() as conn, conn.cursor() as cur:
            cur.execute("SELECT 1;")
            cur.fetchone()
    except Exception as exc:
        db_status = f"error: {exc}"

    return {
        "status": "healthy" if db_status == "ok" else "degraded",
        "database": db_status,
        "last_etl_sync": last_etl_sync,
    }
