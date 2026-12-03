# Hostel Management System — DBMS Design & Analysis

## 1. Problem Statement & Scope
Managing student hostel operations manually or with spreadsheets leads to double-booked beds, gender-policy mismatches across blocks, untracked fee arrears, and delayed maintenance resolution.  
This project designs and implements a **3NF/BCNF normalized relational database** (`SQLite 3` / Standard SQL) paired with a lightweight Python backend and a modern web UI to manage **Wardens, Hostel Blocks, Rooms, Students, Allocations, Fee Payments, and Maintenance Complaints**, and analyzes the stored data to surface actionable insights.

---

## 2. Entity-Relationship (ER) Model

```mermaid
erDiagram
    WARDENS ||--o{ HOSTEL_BLOCKS : supervises
    HOSTEL_BLOCKS ||--|{ ROOMS : contains
    STUDENTS ||--o{ ALLOCATIONS : holds
    ROOMS ||--o{ ALLOCATIONS : assigned_in
    ALLOCATIONS ||--o{ FEE_PAYMENTS : generates
    STUDENTS ||--o{ COMPLAINTS : raises
    ROOMS ||--o{ COMPLAINTS : pertains_to

    WARDENS {
        int warden_id PK
        string full_name
        string email UK
        string phone UK
        string office_room
        date joined_date
    }

    HOSTEL_BLOCKS {
        int block_id PK
        string block_code UK
        string block_name
        string gender_type
        int total_floors
        int warden_id FK
    }

    ROOMS {
        int room_id PK
        int block_id FK
        string room_number
        int floor_number
        string room_type
        int capacity
        int occupied_beds
        real monthly_rent
        int has_ac
        string status
    }

    STUDENTS {
        int student_id PK
        string roll_number UK
        string full_name
        string gender
        string email UK
        string phone
        string department
        int academic_year
        string guardian_name
        string guardian_phone
        string city
    }

    ALLOCATIONS {
        int allocation_id PK
        int student_id FK
        int room_id FK
        date allocated_date
        date vacated_date
        string academic_term
        string status
    }

    FEE_PAYMENTS {
        int payment_id PK
        int allocation_id FK
        string billing_month
        real amount_due
        real amount_paid
        string payment_status
        date payment_date
        string payment_method
    }

    COMPLAINTS {
        int complaint_id PK
        int student_id FK
        int room_id FK
        string category
        string priority
        string description
        string status
        datetime created_at
        datetime resolved_at
    }

    USERS {
        int user_id PK
        string username UK
        string password_hash
        string full_name
        string role
        int student_id FK
        int warden_id FK
        datetime last_login_at
    }

    SESSIONS {
        string token PK
        int user_id FK
        datetime created_at
        datetime expires_at
    }
```

### Cardinality Summary
- **Wardens (1) → Hostel Blocks (N):** One warden can supervise one or more blocks; each block is supervised by at most one primary warden.
- **Hostel Blocks (1) → Rooms (N):** A block contains many rooms; `(block_id, room_number)` uniquely identifies a room inside a block.
- **Students (1) ↔ Allocations (N) ↔ Rooms (1):** Resolves the many-to-many historical relationship between students and rooms across terms, while a partial unique index (`WHERE status = 'Active'`) guarantees a student holds **at most one active room** at any point in time.
- **Allocations (1) → Fee Payments (N):** Monthly invoices (`billing_month`) are tied to an allocation (`UNIQUE(allocation_id, billing_month)`).
- **Students (1) → Complaints (N)** and **Rooms (1) → Complaints (N):** A student logs maintenance complaints for a specific room.

---

## 3. Normalization Walkthrough (UNF → 1NF → 2NF → 3NF / BCNF)

Consider a naive unnormalized spreadsheet **`HostelRegister`** storing everything together:
> `(roll_number, student_name, gender, dept, guardian_name, block_code, block_name, warden_name, warden_phone, room_number, room_type, monthly_rent, allocated_date, billing_months_paid, complaint_descriptions)`

### Step 1: First Normal Form (1NF)
- **Violation in UNF:** Repeating/multi-valued attributes (`billing_months_paid`, `complaint_descriptions`) inside a single cell.
- **Fix:** Ensure every column is atomic and give each relation a primary key. Separate repeating payment rows and complaint rows into distinct relations.

### Step 2: Second Normal Form (2NF)
- **Requirement:** In 1NF, and every non-prime attribute is fully functionally dependent on the entire primary key (no partial dependencies on composite keys).
- **Example:** In an allocation/fee composite relation `(student_id, room_id, billing_month)`:
  - `student_name, dept` depend only on `student_id`.
  - `monthly_rent, room_type` depend only on `room_id`.
- **Fix:** Decompose into `students(student_id, ...)`, `rooms(room_id, ...)`, `allocations(allocation_id, student_id, room_id, ...)`, and `fee_payments(payment_id, allocation_id, billing_month, ...)`.

### Step 3: Third Normal Form (3NF) & Boyce-Codd Normal Form (BCNF)
- **Requirement:** No transitive dependencies (`Non-Key → Non-Key`), and for every non-trivial functional dependency $X \to Y$, $X$ is a superkey.
- **Transitive Dependency Eliminated #1:**
  - `room_id → block_id → {block_name, gender_type, warden_id}`
  - Moving block attributes into `hostel_blocks` removes the transitive dependency from `rooms`.
- **Transitive Dependency Eliminated #2:**
  - `block_id → warden_id → {warden_name, warden_email, warden_phone}`
  - Moving warden attributes into `wardens` removes the transitive dependency from `hostel_blocks`.
- **Result:** All 7 tables (`wardens`, `hostel_blocks`, `rooms`, `students`, `allocations`, `fee_payments`, `complaints`) satisfy **BCNF**—every determinant in each table is a candidate key.

*(Note: `rooms.occupied_beds` and `rooms.status` are controlled derived cache columns kept strictly synchronized via database triggers `trg_allocation_after_insert` and `trg_allocation_after_vacate` to enforce real-time capacity constraints.)*

---

## 4. DBMS Concepts Implemented

| Concept | Where Implemented | Purpose |
|---|---|---|
| **Constraints** | [schema.sql](file:///C:/Users/subra/.gemini/antigravity/scratch/hostel-management-dbms/sql/schema.sql) | `PRIMARY KEY`, `FOREIGN KEY` (`CASCADE`/`RESTRICT`/`SET NULL`), `UNIQUE`, `CHECK` (valid enums, positive rents, `occupied_beds <= capacity`, `amount_paid <= amount_due`) |
| **Partial Unique Index** | `idx_one_active_allocation_per_student` | Enforces business rule: a student cannot occupy two rooms concurrently while preserving vacated history |
| **Performance Indexes** | `idx_students_department`, `idx_rooms_block_status`, etc. | Speeds up filtering by department, block availability, payment status, and complaint category |
| **Triggers (4)** | `trg_allocation_before_insert`, `trg_allocation_after_insert`, `trg_allocation_after_vacate`, `trg_complaint_resolved_at` | Enforces block gender policy, prevents overcapacity/maintenance allocation, syncs `occupied_beds`, auto-stamps `resolved_at` |
| **Views (5)** | `vw_student_allocation_details`, `vw_block_occupancy_analytics`, `vw_fee_collection_summary`, `vw_complaint_insights`, `vw_available_rooms` | Reusable abstractions for analytics and UI screens |
| **Transactions** | [server.py](file:///C:/Users/subra/.gemini/antigravity/scratch/hostel-management-dbms/backend/server.py) | Atomic room allocation + initial monthly fee invoice generation inside `BEGIN ... COMMIT` with automatic `ROLLBACK` on trigger/constraint failure |
| **Joins, Subqueries, CTEs & Window Functions** | [queries.sql](file:///C:/Users/subra/.gemini/antigravity/scratch/hostel-management-dbms/sql/queries.sql) | `INNER`/`LEFT JOIN`, `EXISTS` correlated subqueries, `GROUP BY`/`HAVING`, `WITH` CTEs, and `RANK() OVER (...)` |
