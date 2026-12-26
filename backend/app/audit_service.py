from app.database import get_conn


def log_audit(
    actor_id: int | None,
    actor_role: str,
    action: str,
    target_type: str | None = None,
    target_id: int | None = None,
    details: str | None = None,
) -> None:
    """Safely record an audit log entry without breaking the main request."""
    try:
        with get_conn() as conn, conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO audit_logs
                    (actor_id, actor_role, action, target_type, target_id, details)
                VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (actor_id, actor_role, action, target_type, target_id, details),
            )
            conn.commit()
    except Exception as exc:
        print(f"[audit_log warning] failed to write log: {exc}")
