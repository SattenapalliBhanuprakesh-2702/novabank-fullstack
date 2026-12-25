from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import get_conn
from app.routers import admin, auth, customer, transfers
from app.security import hash_password

app = FastAPI(title="NovaBank Full-Stack API", version="3.0.0")

# Allow your local React app (localhost:5173) and future Amplify domain to call this API
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def seed_admin():
    try:
        with get_conn() as conn, conn.cursor() as cur:
            cur.execute(
                "SELECT admin_id FROM admin_users WHERE email = 'admin@novabank.com'"
            )
            if not cur.fetchone():
                cur.execute(
                    """
                    INSERT INTO admin_users (full_name, email, password_hash, role)
                    VALUES ('NovaBank Manager', 'admin@novabank.com', %s, 'admin')
                    """,
                    (hash_password("Admin@123"),),
                )
                conn.commit()
    except Exception:
        # Keeps the API from crashing at boot if the database isn't started yet
        pass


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