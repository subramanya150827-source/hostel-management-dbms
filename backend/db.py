"""Database initialization, connection management, auth helpers, and analytical query catalog."""

import hashlib
import hmac
import secrets
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
SQL_DIR = BASE_DIR / "sql"
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "hostel.db"

PRESET_QUERIES = [
    {
        "id": "active_residents_join",
        "title": "Active Residents Directory (Multi-Table Join)",
        "concept": "INNER JOIN + LEFT JOIN (5 Tables)",
        "description": "Combines allocations, students, rooms, hostel_blocks, and wardens to show full resident placements.",
        "sql": """SELECT
    s.roll_number AS "Roll No",
    s.full_name AS "Student",
    s.department AS "Dept",
    b.block_code || ' - ' || r.room_number AS "Room",
    r.room_type AS "Type",
    r.monthly_rent AS "Rent (INR)",
    w.full_name AS "Warden"
FROM allocations a
INNER JOIN students s      ON a.student_id = s.student_id
INNER JOIN rooms r         ON a.room_id = r.room_id
INNER JOIN hostel_blocks b ON r.block_id = b.block_id
LEFT JOIN wardens w        ON b.warden_id = w.warden_id
WHERE a.status = 'Active'
ORDER BY b.block_code, r.room_number;""",
    },
    {
        "id": "unassigned_students",
        "title": "Unassigned Students Awaiting Rooms",
        "concept": "LEFT JOIN + IS NULL Filter",
        "description": "Identifies registered students who do not currently hold an Active room allocation.",
        "sql": """SELECT
    s.roll_number AS "Roll No",
    s.full_name AS "Student Name",
    s.gender AS "Gender",
    s.department AS "Department",
    s.academic_year AS "Year",
    s.city AS "City"
FROM students s
LEFT JOIN allocations a
    ON s.student_id = a.student_id AND a.status = 'Active'
WHERE a.allocation_id IS NULL
ORDER BY s.academic_year, s.full_name;""",
    },
    {
        "id": "department_occupancy",
        "title": "Department-Wise Resident Concentration",
        "concept": "GROUP BY + HAVING + Aggregation",
        "description": "Aggregates active hostel residents and rent contribution by academic department (minimum 2 residents).",
        "sql": """SELECT
    s.department AS "Department",
    COUNT(a.allocation_id) AS "Residents",
    ROUND(AVG(r.monthly_rent), 2) AS "Avg Rent",
    SUM(r.monthly_rent) AS "Monthly Revenue"
FROM students s
JOIN allocations a ON s.student_id = a.student_id AND a.status = 'Active'
JOIN rooms r       ON a.room_id = r.room_id
GROUP BY s.department
HAVING COUNT(a.allocation_id) >= 2
ORDER BY "Residents" DESC;""",
    },
    {
        "id": "fee_defaulters_correlated",
        "title": "Students With Outstanding Fee Balance",
        "concept": "Correlated Subquery + EXISTS",
        "description": "Finds active residents with Pending or Partial invoices and calculates exact unpaid arrears.",
        "sql": """SELECT
    s.roll_number AS "Roll No",
    s.full_name AS "Student Name",
    b.block_code || '-' || r.room_number AS "Room",
    (
        SELECT SUM(fp.amount_due - fp.amount_paid)
        FROM fee_payments fp
        WHERE fp.allocation_id = a.allocation_id
          AND fp.payment_status != 'Paid'
    ) AS "Outstanding Dues"
FROM students s
JOIN allocations a   ON s.student_id = a.student_id AND a.status = 'Active'
JOIN rooms r         ON a.room_id = r.room_id
JOIN hostel_blocks b ON r.block_id = b.block_id
WHERE EXISTS (
    SELECT 1
    FROM fee_payments fp
    WHERE fp.allocation_id = a.allocation_id
      AND fp.payment_status IN ('Pending', 'Partial')
)
ORDER BY "Outstanding Dues" DESC;""",
    },
    {
        "id": "above_avg_rent_rooms",
        "title": "Premium Rooms Above Average Rent",
        "concept": "Scalar Subquery Comparison",
        "description": "Compares each room's monthly rent against the campus-wide average room rent.",
        "sql": """SELECT
    b.block_name AS "Hostel Block",
    r.room_number AS "Room",
    r.room_type AS "Type",
    CASE WHEN r.has_ac = 1 THEN 'AC' ELSE 'Non-AC' END AS "Cooling",
    r.monthly_rent AS "Rent",
    ROUND(r.monthly_rent - (SELECT AVG(monthly_rent) FROM rooms), 2) AS "Above Avg By"
FROM rooms r
JOIN hostel_blocks b ON r.block_id = b.block_id
WHERE r.monthly_rent > (SELECT AVG(monthly_rent) FROM rooms)
ORDER BY r.monthly_rent DESC;""",
    },
    {
        "id": "block_ranking_cte",
        "title": "Block Utilization Ranking",
        "concept": "CTE (WITH) + Window Function (RANK) + View",
        "description": "Uses a Common Table Expression and RANK() OVER window function on vw_block_occupancy_analytics.",
        "sql": """WITH block_stats AS (
    SELECT
        block_code,
        block_name,
        occupied_beds,
        total_capacity,
        occupancy_pct,
        monthly_projected_revenue
    FROM vw_block_occupancy_analytics
)
SELECT
    RANK() OVER (ORDER BY occupancy_pct DESC) AS "Rank",
    block_code AS "Code",
    block_name AS "Hostel Block",
    occupied_beds || ' / ' || total_capacity AS "Beds Used",
    occupancy_pct || '%' AS "Occupancy",
    monthly_projected_revenue AS "Projected Rent"
FROM block_stats;""",
    },
    {
        "id": "payment_channel_share",
        "title": "Fee Collection by Payment Channel",
        "concept": "Aggregation + Scalar Subquery Share %",
        "description": "Breaks down collected hostel revenue across UPI, NetBanking, Card, Cash, and Unpaid invoices.",
        "sql": """SELECT
    COALESCE(payment_method, 'Unpaid') AS "Channel",
    COUNT(*) AS "Invoices",
    SUM(amount_paid) AS "Collected (INR)",
    ROUND(
        SUM(amount_paid) * 100.0 / NULLIF((SELECT SUM(amount_paid) FROM fee_payments), 0),
        1
    ) || '%' AS "Revenue Share"
FROM fee_payments
GROUP BY COALESCE(payment_method, 'Unpaid')
ORDER BY "Collected (INR)" DESC;""",
    },
    {
        "id": "complaint_hotspots",
        "title": "Block-Wise Maintenance Hotspots",
        "concept": "LEFT JOIN + Conditional Aggregation (CASE)",
        "description": "Identifies which hostel blocks have the highest unresolved and high-priority maintenance load.",
        "sql": """SELECT
    b.block_code AS "Block",
    b.block_name AS "Name",
    COUNT(c.complaint_id) AS "Total Issues",
    SUM(CASE WHEN c.status != 'Resolved' THEN 1 ELSE 0 END) AS "Unresolved",
    SUM(CASE WHEN c.priority = 'High' AND c.status != 'Resolved' THEN 1 ELSE 0 END) AS "High Priority Open"
FROM hostel_blocks b
LEFT JOIN rooms r      ON b.block_id = r.block_id
LEFT JOIN complaints c ON r.room_id = c.room_id
GROUP BY b.block_id, b.block_code, b.block_name
ORDER BY "Unresolved" DESC, "Total Issues" DESC;""",
    },
]


def get_connection() -> sqlite3.Connection:
    """Open a SQLite connection with foreign keys enabled and dict-friendly rows."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db(force_reset: bool = False) -> None:
    """Create schema and load seed data if the database does not exist, lacks auth tables, or reset is requested."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    needs_init = force_reset or not DB_PATH.exists()
    if not needs_init:
        conn = get_connection()
        try:
            has_users = conn.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='users'"
            ).fetchone()
            if not has_users:
                needs_init = True
        finally:
            conn.close()

    if needs_init:
        conn = get_connection()
        try:
            schema_sql = (SQL_DIR / "schema.sql").read_text(encoding="utf-8")
            seed_sql = (SQL_DIR / "seed.sql").read_text(encoding="utf-8")
            conn.executescript(schema_sql)
            conn.executescript(seed_sql)
            conn.commit()
        finally:
            conn.close()


def hash_password(password: str, salt: str | None = None) -> str:
    """Hash password with PBKDF2-HMAC-SHA256 and a random salt."""
    salt_val = salt or secrets.token_hex(12)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_val.encode("utf-8"), 100000).hex()
    return f"{salt_val}${digest}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify plaintext password against stored salt$hash value."""
    if "$" not in stored_hash:
        return False
    salt, _ = stored_hash.split("$", 1)
    candidate = hash_password(password, salt=salt)
    return hmac.compare_digest(candidate, stored_hash)


def create_session(conn: sqlite3.Connection, user_id: int) -> str:
    """Persist a new 24-hour login session token in SQL and update last_login_at."""
    token = secrets.token_urlsafe(32)
    expires_at = (datetime.now(timezone.utc) + timedelta(hours=24)).strftime("%Y-%m-%d %H:%M:%S")
    conn.execute("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)", (token, user_id, expires_at))
    conn.execute("UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE user_id = ?", (user_id,))
    conn.commit()
    return token


def get_user_by_token(conn: sqlite3.Connection, token: str) -> dict | None:
    """Look up an active, non-expired session user from SQL."""
    if not token:
        return None
    row = conn.execute(
        """SELECT u.user_id, u.username, u.full_name, u.role, u.student_id, u.warden_id, u.last_login_at
           FROM sessions s
           JOIN users u ON s.user_id = u.user_id
           WHERE s.token = ? AND s.expires_at > DATETIME('now')""",
        (token,),
    ).fetchone()
    return dict(row) if row else None


def rows_to_dicts(rows) -> list[dict]:
    """Convert sqlite3.Row sequence into plain Python dictionaries."""
    return [dict(r) for r in rows]


def execute_preset_query(query_id: str) -> dict:
    """Execute one of the curated analytical SQL queries and capture execution metrics."""
    match = next((q for q in PRESET_QUERIES if q["id"] == query_id), None)
    if not match:
        raise ValueError(f"Unknown preset query: {query_id}")

    conn = get_connection()
    try:
        start = time.perf_counter()
        cur = conn.execute(match["sql"])
        columns = [desc[0] for desc in cur.description] if cur.description else []
        rows = [list(r) for r in cur.fetchall()]
        elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
        return {
            "query": match,
            "columns": columns,
            "rows": rows,
            "row_count": len(rows),
            "elapsed_ms": elapsed_ms,
        }
    finally:
        conn.close()
