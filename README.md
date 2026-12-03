# DormIQ — Hostel Management System (DBMS Project)

> **Note:** This is an academic **DBMS Project built with AI assistance**, demonstrating relational database design, normalization, SQL analytics, triggers, views, transactions, role-based authentication, and a full-stack web application.

A clean, modern, full-stack **Hostel Management System** built on a **BCNF-normalized SQLite relational database** with a zero-dependency Python REST backend and a responsive web UI.

---

## System Architecture

```mermaid
flowchart TB
    subgraph Client["1. Presentation Layer (Browser SPA)"]
        UI["HTML5 + CSS3 + Vanilla JS<br/>(frontend/index.html, styles.css, app.js)"]
        Views["Modules: Login · Dashboard · Students · Blocks & Rooms · Allocations & Fees · Complaints · SQL Lab"]
    end

    subgraph Server["2. Application & API Layer (Python 3)"]
        HTTP["ThreadingHTTPServer + HostelAPIHandler<br/>(backend/server.py)"]
        Auth["PBKDF2-HMAC-SHA256 Auth & RBAC<br/>(Admin / Warden / Student)"]
        TX["Atomic Room Allocation + Fee Invoice Transaction"]
        QueryEngine["Preset SQL Lab Runner<br/>(backend/db.py)"]
    end

    subgraph Database["3. Relational Database Layer (SQLite 3)"]
        Tables["9 BCNF Tables:<br/>wardens · hostel_blocks · rooms · students · allocations · fee_payments · complaints · users · sessions"]
        Triggers["4 Triggers & Partial Unique Index"]
        SQLViews["5 Analytical Views"]
    end

    UI <-->|"JSON over HTTP (Bearer Token)"| HTTP
    UI --- Views
    HTTP --> Auth --> TX
    Auth --> QueryEngine
    TX <-->|"Parameterized SQL"| Tables
    QueryEngine <-->|"Joins · Subqueries · CTEs · Window Functions"| SQLViews
    Tables --- Triggers
    Tables --- SQLViews
```

---

## Features & DBMS Coverage
- **ER Modeling & Normalization (UNF → 1NF → 2NF → 3NF / BCNF):** Documented in [docs/DBMS_DESIGN.md](docs/DBMS_DESIGN.md) with Mermaid ER diagram and functional dependencies.
- **Schema & Constraints ([sql/schema.sql](sql/schema.sql)):** 9 normalized tables (`wardens`, `hostel_blocks`, `rooms`, `students`, `allocations`, `fee_payments`, `complaints`, `users`, `sessions`) with `PRIMARY KEY`, `FOREIGN KEY`, `UNIQUE`, `CHECK`, and partial unique index `idx_one_active_allocation_per_student`.
- **Authentication & RBAC:** Salted PBKDF2-SHA256 login (`users`) with persistent SQL session tokens (`sessions`) and role-based permissions (`Admin`, `Warden`, `Student`).
  - Demo accounts: `admin` / `admin123` · `warden` / `warden123` · `CS23001` / `student123`
- **Triggers (4):** Enforces hostel block gender policy, prevents allocation to full or maintenance rooms, auto-updates `rooms.occupied_beds` & `rooms.status`, and auto-stamps `complaints.resolved_at`.
- **Views (5):** `vw_student_allocation_details`, `vw_block_occupancy_analytics`, `vw_fee_collection_summary`, `vw_complaint_insights`, `vw_available_rooms`.
- **Analytical SQL ([sql/queries.sql](sql/queries.sql)):** Multi-table `INNER`/`LEFT JOIN`s, correlated `EXISTS` subqueries, `GROUP BY` + `HAVING`, `WITH` CTEs, and `RANK() OVER` window functions—executable interactively inside the **SQL Lab & ER** tab.
- **Atomic Transactions ([backend/server.py](backend/server.py)):** Room allocation + initial monthly fee invoice created inside a single `BEGIN ... COMMIT` transaction.

---

## Project Structure
```text
hostel-management-dbms/
├── .gitignore
├── README.md
├── backend/
│   ├── db.py          # DB init, PBKDF2 auth, session helpers, preset SQL runner
│   └── server.py      # Python HTTP REST API + static frontend server
├── frontend/
│   ├── index.html     # Login screen & single-page dashboard shell
│   ├── styles.css     # Modern SaaS styling
│   └── app.js         # Auth state, modals, API integration, SQL Lab
├── sql/
│   ├── schema.sql     # DDL, indexes, triggers, and views
│   ├── seed.sql       # Realistic sample data & demo logins
│   └── queries.sql    # Analytical SQL showcase
├── docs/
│   └── DBMS_DESIGN.md # ER diagram, normalization proof, DBMS concepts
└── data/
    └── hostel.db      # Auto-generated on first run (gitignored)
```

---

## Quick Start
Requires **Python 3.10+** (no external packages needed):

```bash
git clone https://github.com/subramanya150827-source/hostel-management-dbms.git
cd hostel-management-dbms
python backend/server.py
```

Open **http://127.0.0.1:8000** in your browser.  
To reset the database back to the initial seed state:

```bash
python backend/server.py --reset
```
