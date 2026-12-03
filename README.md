# DormIQ — Hostel Management System (DBMS Project)

> **Note:** This is an academic **DBMS Project built with AI assistance**, demonstrating relational database design, normalization, SQL analytics, triggers, views, transactions, and a full-stack web application.

A clean, modern, full-stack **Hostel Management System** built on a **BCNF-normalized SQLite relational database** with a zero-dependency Python REST backend and a responsive web UI.

## Features & DBMS Coverage
- **ER Modeling & Normalization (UNF → 1NF → 2NF → 3NF / BCNF):** Documented in [docs/DBMS_DESIGN.md](docs/DBMS_DESIGN.md) with Mermaid ER diagram and functional dependencies.
- **Schema & Constraints ([sql/schema.sql](sql/schema.sql)):** 9 normalized tables (`wardens`, `hostel_blocks`, `rooms`, `students`, `allocations`, `fee_payments`, `complaints`, `users`, `sessions`) with `PRIMARY KEY`, `FOREIGN KEY`, `UNIQUE`, `CHECK`, and a partial unique index (`idx_one_active_allocation_per_student`).
- **Authentication & RBAC:** Salted PBKDF2-SHA256 login (`users`) with persistent SQL session tokens (`sessions`) and role-based permissions (`Admin`, `Warden`, `Student`).
  - Demo accounts: `admin` / `admin123` · `warden` / `warden123` · `CS23001` / `student123`
- **Triggers (4):** Enforces hostel block gender policy, blocks allocation to full/maintenance rooms, auto-updates `rooms.occupied_beds` & `rooms.status`, and auto-stamps `complaints.resolved_at`.
- **Views (5):** `vw_student_allocation_details`, `vw_block_occupancy_analytics`, `vw_fee_collection_summary`, `vw_complaint_insights`, `vw_available_rooms`.
- **Analytical SQL ([sql/queries.sql](sql/queries.sql)):** Multi-table `INNER`/`LEFT JOIN`s, correlated `EXISTS` subqueries, `GROUP BY` + `HAVING`, `WITH` CTEs, and `RANK() OVER` window functions—executable interactively inside the **SQL Lab & ER** tab.
- **Atomic Transactions ([backend/server.py](backend/server.py)):** Room allocation + initial monthly fee invoice created inside a single database transaction.

## Project Structure
```text
hostel-management-dbms/
├── backend/
│   ├── db.py          # DB init, connection helper, preset analytical queries
│   └── server.py      # Python HTTP REST API + static frontend server
├── frontend/
│   ├── index.html     # Single-page modern dashboard shell
│   ├── styles.css     # Clean SaaS styling
│   └── app.js         # UI state, modals, API integration, SQL Lab
├── sql/
│   ├── schema.sql     # DDL, indexes, triggers, and views
│   ├── seed.sql       # Realistic sample data
│   └── queries.sql    # Analytical SQL showcase
├── docs/
│   └── DBMS_DESIGN.md # ER diagram, normalization proof, DBMS concepts
└── data/
    └── hostel.db      # Auto-generated on first run
```

## Quick Start
Requires **Python 3.10+** (no external packages needed):

```bash
git clone <your-repo-url>
cd hostel-management-dbms
python backend/server.py
```

Open **http://127.0.0.1:8000** in your browser.
To reset the database back to the initial seed state, run:
```bash
python backend/server.py --reset
```
