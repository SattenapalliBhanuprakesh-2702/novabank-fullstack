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
