"""Lightweight REST API + Static Frontend Server for Hostel Management DBMS."""

import argparse
import json
import mimetypes
import sqlite3
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from db import (
    BASE_DIR,
    PRESET_QUERIES,
    create_session,
    execute_preset_query,
    get_connection,
    get_user_by_token,
    init_db,
    rows_to_dicts,
    verify_password,
)

FRONTEND_DIR = BASE_DIR / "frontend"


class HostelAPIHandler(BaseHTTPRequestHandler):
    """Handles REST API routes under /api/* and serves static assets from /frontend."""

    server_version = "HostelDBMS/1.0"

    def log_message(self, format, *args):  # noqa: A002
        # Keep console output concise and readable
        print(f"[{self.log_date_time_string()}] {format % args}")

    # ------------------------------------------------------------------
    # Response helpers
    # ------------------------------------------------------------------
    def _send_json(self, payload: dict | list, status: int = HTTPStatus.OK) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_error(self, message: str, status: int = HTTPStatus.BAD_REQUEST) -> None:
        self._send_json({"error": message}, status=status)

    def _read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw)

    def _get_bearer_token(self) -> str:
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            return auth[7:].strip()
        return ""

    def _require_auth(self, conn: sqlite3.Connection) -> dict | None:
        user = get_user_by_token(conn, self._get_bearer_token())
        if not user:
            self._send_error("Authentication required. Please sign in.", HTTPStatus.UNAUTHORIZED)
            return None
        return user

    def _require_staff(self, user: dict) -> bool:
        if user["role"] not in ("Admin", "Warden"):
            self._send_error("Forbidden: Admin or Warden role required for this action.", HTTPStatus.FORBIDDEN)
            return False
        return True

    # ------------------------------------------------------------------
    # HTTP method dispatch
    # ------------------------------------------------------------------
    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        if path.startswith("/api/"):
            self._handle_api_get(path, qs)
        else:
            self._serve_static(path)

    def do_POST(self):
        parsed = urlparse(self.path)
        if not parsed.path.startswith("/api/"):
            self._send_error("Not found", HTTPStatus.NOT_FOUND)
            return
        self._handle_api_post(parsed.path)

    def do_PATCH(self):
        parsed = urlparse(self.path)
        if not parsed.path.startswith("/api/"):
            self._send_error("Not found", HTTPStatus.NOT_FOUND)
            return
        self._handle_api_patch(parsed.path)

    def do_DELETE(self):
        parsed = urlparse(self.path)
        if not parsed.path.startswith("/api/"):
            self._send_error("Not found", HTTPStatus.NOT_FOUND)
            return
        self._handle_api_delete(parsed.path)

    # ------------------------------------------------------------------
    # Static file serving
    # ------------------------------------------------------------------
    def _serve_static(self, path: str) -> None:
        rel = "index.html" if path in ("", "/") else path.lstrip("/")
        target = (FRONTEND_DIR / rel).resolve()
        if not str(target).startswith(str(FRONTEND_DIR.resolve())) or not target.is_file():
            target = FRONTEND_DIR / "index.html"

        mime_type, _ = mimetypes.guess_type(str(target))
        content = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", f"{mime_type or 'application/octet-stream'}; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    # ------------------------------------------------------------------
    # GET /api/*
    # ------------------------------------------------------------------
    def _handle_api_get(self, path: str, qs: dict) -> None:
        conn = get_connection()
        try:
            user = self._require_auth(conn)
            if not user:
                return

            if path == "/api/auth/me":
                self._send_json({"user": user})
            elif path == "/api/dashboard":
                self._get_dashboard(conn)
            elif path == "/api/students":
                self._get_students(conn, qs)
            elif path == "/api/blocks":
                blocks = rows_to_dicts(conn.execute("SELECT * FROM vw_block_occupancy_analytics ORDER BY block_code"))
                self._send_json({"blocks": blocks})
            elif path == "/api/rooms":
                self._get_rooms(conn, qs)
            elif path == "/api/allocations":
                rows = rows_to_dicts(
                    conn.execute(
                        "SELECT * FROM vw_student_allocation_details ORDER BY CASE WHEN allocation_status='Active' THEN 0 ELSE 1 END, allocated_date DESC"
                    )
                )
                self._send_json({"allocations": rows})
            elif path == "/api/fees":
                rows = rows_to_dicts(
                    conn.execute(
                        """SELECT fp.*, s.roll_number, s.full_name AS student_name,
                                  b.block_code, r.room_number
                           FROM fee_payments fp
                           JOIN allocations a   ON fp.allocation_id = a.allocation_id
                           JOIN students s      ON a.student_id = s.student_id
                           JOIN rooms r         ON a.room_id = r.room_id
                           JOIN hostel_blocks b ON r.block_id = b.block_id
                           ORDER BY fp.billing_month DESC, fp.payment_status DESC, s.full_name"""
                    )
                )
                summary = rows_to_dicts(conn.execute("SELECT * FROM vw_fee_collection_summary"))
                self._send_json({"fees": rows, "monthly_summary": summary})
            elif path == "/api/complaints":
                rows = rows_to_dicts(
                    conn.execute(
                        """SELECT c.*, s.roll_number, s.full_name AS student_name,
                                  b.block_code, r.room_number
                           FROM complaints c
                           JOIN students s      ON c.student_id = s.student_id
                           JOIN rooms r         ON c.room_id = r.room_id
                           JOIN hostel_blocks b ON r.block_id = b.block_id
                           ORDER BY CASE c.status WHEN 'Open' THEN 0 WHEN 'In Progress' THEN 1 ELSE 2 END,
                                    c.created_at DESC"""
                    )
                )
                self._send_json({"complaints": rows})
            elif path == "/api/insights/queries":
                db_objects = rows_to_dicts(
                    conn.execute(
                        """SELECT type, name, tbl_name
                           FROM sqlite_master
                           WHERE type IN ('view', 'trigger', 'index')
                             AND name NOT LIKE 'sqlite_%'
                           ORDER BY type, name"""
                    )
                )
                self._send_json({"queries": PRESET_QUERIES, "db_objects": db_objects})
            else:
                self._send_error("Endpoint not found", HTTPStatus.NOT_FOUND)
        finally:
            conn.close()

    def _get_dashboard(self, conn: sqlite3.Connection) -> None:
        kpis = dict(
            conn.execute(
                """SELECT
                    (SELECT COUNT(*) FROM students) AS total_students,
                    (SELECT COUNT(*) FROM allocations WHERE status = 'Active') AS active_residents,
                    (SELECT COALESCE(SUM(capacity), 0) FROM rooms WHERE status != 'Maintenance') AS active_capacity,
                    (SELECT COALESCE(SUM(occupied_beds), 0) FROM rooms) AS occupied_beds,
                    (SELECT COALESCE(SUM(amount_paid), 0) FROM fee_payments) AS total_collected,
                    (SELECT COALESCE(SUM(amount_due - amount_paid), 0) FROM fee_payments) AS total_outstanding,
                    (SELECT COUNT(*) FROM complaints WHERE status != 'Resolved') AS open_complaints,
                    (SELECT COUNT(*) FROM complaints WHERE priority = 'High' AND status != 'Resolved') AS high_priority_complaints"""
            ).fetchone()
        )
        kpis["unassigned_students"] = kpis["total_students"] - kpis["active_residents"]
        kpis["occupancy_pct"] = (
            round(kpis["occupied_beds"] * 100.0 / kpis["active_capacity"], 1)
            if kpis["active_capacity"]
            else 0.0
        )

        blocks = rows_to_dicts(conn.execute("SELECT * FROM vw_block_occupancy_analytics ORDER BY block_code"))
        monthly_fees = rows_to_dicts(conn.execute("SELECT * FROM vw_fee_collection_summary"))
        complaints = rows_to_dicts(conn.execute("SELECT * FROM vw_complaint_insights ORDER BY total_complaints DESC"))
        unassigned = rows_to_dicts(
            conn.execute(
                """SELECT s.student_id, s.roll_number, s.full_name, s.gender, s.department, s.academic_year
                   FROM students s
                   LEFT JOIN allocations a ON s.student_id = a.student_id AND a.status = 'Active'
                   WHERE a.allocation_id IS NULL
                   ORDER BY s.full_name"""
            )
        )

        # Data-driven insights extracted directly from SQL views & aggregates
        top_block = max(blocks, key=lambda b: b["occupancy_pct"], default=None)
        top_dept = conn.execute(
            """SELECT s.department, COUNT(*) AS cnt
               FROM students s
               JOIN allocations a ON s.student_id = a.student_id AND a.status = 'Active'
               GROUP BY s.department
               ORDER BY cnt DESC LIMIT 1"""
        ).fetchone()
        top_channel = conn.execute(
            """SELECT payment_method, SUM(amount_paid) AS total
               FROM fee_payments WHERE payment_method IS NOT NULL
               GROUP BY payment_method ORDER BY total DESC LIMIT 1"""
        ).fetchone()

        insights = []
        if top_block:
            insights.append(
                f"{top_block['block_name']} ({top_block['block_code']}) leads utilization at {top_block['occupancy_pct']}% ({top_block['occupied_beds']}/{top_block['total_capacity']} beds)."
            )
        if top_dept:
            insights.append(
                f"{top_dept['department']} has the largest hostel cohort with {top_dept['cnt']} active residents."
            )
        if top_channel:
            insights.append(
                f"{top_channel['payment_method']} is the dominant fee payment channel (INR {int(top_channel['total']):,} collected)."
            )
        if kpis["total_outstanding"] > 0:
            insights.append(
                f"INR {int(kpis['total_outstanding']):,} in hostel fees remains pending/partial across active residents."
            )

        self._send_json(
            {
                "kpis": kpis,
                "blocks": blocks,
                "monthly_fees": monthly_fees,
                "complaint_insights": complaints,
                "unassigned_students": unassigned,
                "insights": insights,
            }
        )

    def _get_students(self, conn: sqlite3.Connection, qs: dict) -> None:
        search = (qs.get("q", [""])[0]).strip()
        dept = (qs.get("department", [""])[0]).strip()

        clauses = []
        params = []
        if search:
            clauses.append("(s.full_name LIKE ? OR s.roll_number LIKE ? OR s.city LIKE ?)")
            like = f"%{search}%"
            params.extend([like, like, like])
        if dept and dept != "All":
            clauses.append("s.department = ?")
            params.append(dept)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"""SELECT s.*,
                         a.allocation_id,
                         b.block_code,
                         r.room_number,
                         CASE WHEN a.allocation_id IS NOT NULL THEN 'Allocated' ELSE 'Unassigned' END AS residency_status
                  FROM students s
                  LEFT JOIN allocations a ON s.student_id = a.student_id AND a.status = 'Active'
                  LEFT JOIN rooms r       ON a.room_id = r.room_id
                  LEFT JOIN hostel_blocks b ON r.block_id = b.block_id
                  {where_sql}
                  ORDER BY s.student_id DESC"""
        students = rows_to_dicts(conn.execute(sql, params))
        depts = [r[0] for r in conn.execute("SELECT DISTINCT department FROM students ORDER BY department")]
        self._send_json({"students": students, "departments": depts})

    def _get_rooms(self, conn: sqlite3.Connection, qs: dict) -> None:
        block_id = (qs.get("block_id", [""])[0]).strip()
        status = (qs.get("status", [""])[0]).strip()

        clauses = []
        params = []
        if block_id and block_id != "All":
            clauses.append("r.block_id = ?")
            params.append(int(block_id))
        if status and status != "All":
            clauses.append("r.status = ?")
            params.append(status)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"""SELECT r.*, b.block_code, b.block_name, b.gender_type,
                         (r.capacity - r.occupied_beds) AS free_beds
                  FROM rooms r
                  JOIN hostel_blocks b ON r.block_id = b.block_id
                  {where_sql}
                  ORDER BY b.block_code, r.room_number"""
        rooms = rows_to_dicts(conn.execute(sql, params))
        self._send_json({"rooms": rooms})

    # ------------------------------------------------------------------
    # POST /api/*
    # ------------------------------------------------------------------
    def _handle_api_post(self, path: str) -> None:
        try:
            body = self._read_json_body()
        except json.JSONDecodeError:
            self._send_error("Invalid JSON payload")
            return

        if path == "/api/auth/login":
            self._login(body)
            return

        if path == "/api/auth/logout":
            self._logout()
            return

        conn = get_connection()
        try:
            user = self._require_auth(conn)
            if not user:
                return

            if path == "/api/insights/run":
                query_id = body.get("query_id", "")
                try:
                    result = execute_preset_query(query_id)
                    self._send_json(result)
                except Exception as exc:
                    self._send_error(str(exc))
                return

            if path == "/api/reset-db":
                if not self._require_staff(user):
                    return
                conn.close()
                init_db(force_reset=True)
                self._send_json({"message": "Database reset to initial seed state. Please sign in again."})
                return

            if path == "/api/students":
                if not self._require_staff(user):
                    return
                self._create_student(conn, body)
            elif path == "/api/rooms":
                if not self._require_staff(user):
                    return
                self._create_room(conn, body)
            elif path == "/api/allocations":
                if not self._require_staff(user):
                    return
                self._create_allocation_tx(conn, body)
            elif path.startswith("/api/allocations/") and path.endswith("/vacate"):
                if not self._require_staff(user):
                    return
                alloc_id = int(path.split("/")[3])
                self._vacate_allocation(conn, alloc_id)
            elif path.startswith("/api/fees/") and path.endswith("/pay"):
                payment_id = int(path.split("/")[3])
                self._record_fee_payment(conn, payment_id, body)
            elif path == "/api/fees/generate":
                if not self._require_staff(user):
                    return
                self._generate_monthly_fees(conn, body)
            elif path == "/api/complaints":
                self._create_complaint(conn, body)
            else:
                self._send_error("Endpoint not found", HTTPStatus.NOT_FOUND)
        except sqlite3.IntegrityError as exc:
            conn.rollback()
            self._send_error(f"Database constraint error: {exc}")
        except sqlite3.OperationalError as exc:
            conn.rollback()
            self._send_error(str(exc))
        except (KeyError, ValueError) as exc:
            conn.rollback()
            self._send_error(f"Invalid input: {exc}")
        finally:
            conn.close()

    def _login(self, body: dict) -> None:
        username = str(body.get("username", "")).strip()
        password = str(body.get("password", ""))
        if not username or not password:
            self._send_error("Username and password are required.", HTTPStatus.BAD_REQUEST)
            return

        conn = get_connection()
        try:
            row = conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
            if not row or not verify_password(password, row["password_hash"]):
                self._send_error("Invalid username or password.", HTTPStatus.UNAUTHORIZED)
                return

            token = create_session(conn, row["user_id"])
            user = get_user_by_token(conn, token)
            self._send_json({"token": token, "user": user})
        finally:
            conn.close()

    def _logout(self) -> None:
        token = self._get_bearer_token()
        if token:
            conn = get_connection()
            try:
                conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                conn.commit()
            finally:
                conn.close()
        self._send_json({"message": "Signed out."})

    def _create_student(self, conn: sqlite3.Connection, body: dict) -> None:
        required = [
            "roll_number",
            "full_name",
            "gender",
            "email",
            "phone",
            "department",
            "academic_year",
            "guardian_name",
            "guardian_phone",
            "city",
        ]
        for field in required:
            if not str(body.get(field, "")).strip():
                raise ValueError(f"Missing required field: {field}")

        cur = conn.execute(
            """INSERT INTO students
               (roll_number, full_name, gender, email, phone, department, academic_year, guardian_name, guardian_phone, city)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                body["roll_number"].strip().upper(),
                body["full_name"].strip(),
                body["gender"],
                body["email"].strip(),
                body["phone"].strip(),
                body["department"].strip(),
                int(body["academic_year"]),
                body["guardian_name"].strip(),
                body["guardian_phone"].strip(),
                body["city"].strip(),
            ),
        )
        conn.commit()
        self._send_json({"student_id": cur.lastrowid, "message": "Student registered."}, HTTPStatus.CREATED)

    def _create_room(self, conn: sqlite3.Connection, body: dict) -> None:
        cur = conn.execute(
            """INSERT INTO rooms (block_id, room_number, floor_number, room_type, capacity, monthly_rent, has_ac)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (
                int(body["block_id"]),
                str(body["room_number"]).strip(),
                int(body["floor_number"]),
                body["room_type"],
                int(body["capacity"]),
                float(body["monthly_rent"]),
                1 if body.get("has_ac") else 0,
            ),
        )
        conn.commit()
        self._send_json({"room_id": cur.lastrowid, "message": "Room added."}, HTTPStatus.CREATED)

    def _create_allocation_tx(self, conn: sqlite3.Connection, body: dict) -> None:
        """Atomic transaction: allocate room (triggers check gender & capacity) + generate initial monthly invoice."""
        student_id = int(body["student_id"])
        room_id = int(body["room_id"])
        academic_term = body.get("academic_term", "2026-Sem1").strip()
        billing_month = body.get("billing_month", "2026-12").strip()

        conn.execute("BEGIN")
        cur = conn.execute(
            """INSERT INTO allocations (student_id, room_id, academic_term, status)
               VALUES (?, ?, ?, 'Active')""",
            (student_id, room_id, academic_term),
        )
        allocation_id = cur.lastrowid

        rent_row = conn.execute("SELECT monthly_rent FROM rooms WHERE room_id = ?", (room_id,)).fetchone()
        if not rent_row:
            raise ValueError("Selected room not found")

        conn.execute(
            """INSERT INTO fee_payments (allocation_id, billing_month, amount_due, amount_paid, payment_status)
               VALUES (?, ?, ?, 0, 'Pending')""",
            (allocation_id, billing_month, rent_row["monthly_rent"]),
        )
        conn.commit()
        self._send_json(
            {"allocation_id": allocation_id, "message": "Room allocated and initial fee invoice created."},
            HTTPStatus.CREATED,
        )

    def _vacate_allocation(self, conn: sqlite3.Connection, alloc_id: int) -> None:
        cur = conn.execute(
            """UPDATE allocations
               SET status = 'Vacated', vacated_date = DATE('now')
               WHERE allocation_id = ? AND status = 'Active'""",
            (alloc_id,),
        )
        if cur.rowcount == 0:
            self._send_error("Active allocation not found", HTTPStatus.NOT_FOUND)
            return
        conn.commit()
        self._send_json({"message": "Student vacated and room occupancy updated by trigger."})

    def _record_fee_payment(self, conn: sqlite3.Connection, payment_id: int, body: dict) -> None:
        row = conn.execute("SELECT * FROM fee_payments WHERE payment_id = ?", (payment_id,)).fetchone()
        if not row:
            self._send_error("Fee invoice not found", HTTPStatus.NOT_FOUND)
            return

        add_amount = float(body["amount"])
        if add_amount <= 0:
            raise ValueError("Payment amount must be positive")
        method = body.get("payment_method", "UPI")

        new_paid = round(row["amount_paid"] + add_amount, 2)
        if new_paid > row["amount_due"]:
            raise ValueError(f"Payment exceeds remaining balance of INR {row['amount_due'] - row['amount_paid']:.2f}")

        new_status = "Paid" if new_paid >= row["amount_due"] else "Partial"
        conn.execute(
            """UPDATE fee_payments
               SET amount_paid = ?, payment_status = ?, payment_method = ?, payment_date = DATE('now')
               WHERE payment_id = ?""",
            (new_paid, new_status, method, payment_id),
        )
        conn.commit()
        self._send_json({"message": f"Payment recorded ({new_status})."})

    def _generate_monthly_fees(self, conn: sqlite3.Connection, body: dict) -> None:
        billing_month = body.get("billing_month", "").strip()
        if not billing_month:
            raise ValueError("billing_month (YYYY-MM) is required")

        cur = conn.execute(
            """INSERT INTO fee_payments (allocation_id, billing_month, amount_due, amount_paid, payment_status)
               SELECT a.allocation_id, ?, r.monthly_rent, 0, 'Pending'
               FROM allocations a
               JOIN rooms r ON a.room_id = r.room_id
               WHERE a.status = 'Active'
                 AND NOT EXISTS (
                     SELECT 1 FROM fee_payments fp
                     WHERE fp.allocation_id = a.allocation_id AND fp.billing_month = ?
                 )""",
            (billing_month, billing_month),
        )
        conn.commit()
        self._send_json({"created": cur.rowcount, "message": f"Generated {cur.rowcount} invoice(s) for {billing_month}."})

    def _create_complaint(self, conn: sqlite3.Connection, body: dict) -> None:
        student_id = int(body["student_id"])
        alloc = conn.execute(
            "SELECT room_id FROM allocations WHERE student_id = ? AND status = 'Active'",
            (student_id,),
        ).fetchone()
        room_id = int(body["room_id"]) if body.get("room_id") else (alloc["room_id"] if alloc else None)
        if not room_id:
            raise ValueError("Student does not have an active room; please select a room.")

        cur = conn.execute(
            """INSERT INTO complaints (student_id, room_id, category, priority, description)
               VALUES (?, ?, ?, ?, ?)""",
            (
                student_id,
                room_id,
                body["category"],
                body.get("priority", "Medium"),
                body["description"].strip(),
            ),
        )
        conn.commit()
        self._send_json({"complaint_id": cur.lastrowid, "message": "Complaint logged."}, HTTPStatus.CREATED)

    # ------------------------------------------------------------------
    # PATCH /api/*
    # ------------------------------------------------------------------
    def _handle_api_patch(self, path: str) -> None:
        try:
            body = self._read_json_body()
        except json.JSONDecodeError:
            self._send_error("Invalid JSON payload")
            return

        conn = get_connection()
        try:
            user = self._require_auth(conn)
            if not user or not self._require_staff(user):
                return

            if path.startswith("/api/complaints/"):
                complaint_id = int(path.split("/")[3])
                status = body.get("status")
                if status not in ("Open", "In Progress", "Resolved"):
                    raise ValueError("Invalid complaint status")
                conn.execute(
                    """UPDATE complaints
                       SET status = ?,
                           resolved_at = CASE WHEN ? != 'Resolved' THEN NULL ELSE resolved_at END
                       WHERE complaint_id = ?""",
                    (status, status, complaint_id),
                )
                conn.commit()
                self._send_json({"message": f"Complaint marked as {status}."})
            elif path.startswith("/api/rooms/") and path.endswith("/status"):
                room_id = int(path.split("/")[3])
                room = conn.execute("SELECT * FROM rooms WHERE room_id = ?", (room_id,)).fetchone()
                if not room:
                    self._send_error("Room not found", HTTPStatus.NOT_FOUND)
                    return
                target = body.get("status")
                if target == "Maintenance":
                    if room["occupied_beds"] > 0:
                        raise ValueError("Cannot put an occupied room under maintenance")
                    new_status = "Maintenance"
                else:
                    new_status = "Full" if room["occupied_beds"] >= room["capacity"] else "Available"
                conn.execute("UPDATE rooms SET status = ? WHERE room_id = ?", (new_status, room_id))
                conn.commit()
                self._send_json({"message": f"Room status set to {new_status}."})
            else:
                self._send_error("Endpoint not found", HTTPStatus.NOT_FOUND)
        except (ValueError, sqlite3.IntegrityError) as exc:
            conn.rollback()
            self._send_error(str(exc))
        finally:
            conn.close()

    # ------------------------------------------------------------------
    # DELETE /api/*
    # ------------------------------------------------------------------
    def _handle_api_delete(self, path: str) -> None:
        conn = get_connection()
        try:
            user = self._require_auth(conn)
            if not user or not self._require_staff(user):
                return

            if path.startswith("/api/students/"):
                student_id = int(path.split("/")[3])
                active = conn.execute(
                    "SELECT 1 FROM allocations WHERE student_id = ? AND status = 'Active'", (student_id,)
                ).fetchone()
                if active:
                    self._send_error("Vacate the student's active room before deleting the student record.")
                    return
                cur = conn.execute("DELETE FROM students WHERE student_id = ?", (student_id,))
                conn.commit()
                if cur.rowcount == 0:
                    self._send_error("Student not found", HTTPStatus.NOT_FOUND)
                    return
                self._send_json({"message": "Student deleted."})
            else:
                self._send_error("Endpoint not found", HTTPStatus.NOT_FOUND)
        finally:
            conn.close()


def main():
    parser = argparse.ArgumentParser(description="Hostel Management DBMS Server")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--reset", action="store_true", help="Reset SQLite DB to initial seed state")
    args = parser.parse_args()

    init_db(force_reset=args.reset)
    server = ThreadingHTTPServer((args.host, args.port), HostelAPIHandler)
    print(f"Hostel Management DBMS running at http://{args.host}:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server.")
        server.server_close()


if __name__ == "__main__":
    main()
