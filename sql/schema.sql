-- ============================================================================
-- Hostel Management System - Relational Database Schema (3NF / BCNF)
-- Dialect: SQLite 3 (Standard SQL with Foreign Keys, Checks, Triggers & Views)
-- ============================================================================

PRAGMA foreign_keys = ON;

-- Drop views first (depend on tables)
DROP VIEW IF EXISTS vw_student_allocation_details;
DROP VIEW IF EXISTS vw_block_occupancy_analytics;
DROP VIEW IF EXISTS vw_fee_collection_summary;
DROP VIEW IF EXISTS vw_complaint_insights;
DROP VIEW IF EXISTS vw_available_rooms;

-- Drop tables in reverse dependency order
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS complaints;
DROP TABLE IF EXISTS fee_payments;
DROP TABLE IF EXISTS allocations;
DROP TABLE IF EXISTS students;
DROP TABLE IF EXISTS rooms;
DROP TABLE IF EXISTS hostel_blocks;
DROP TABLE IF EXISTS wardens;

-- ----------------------------------------------------------------------------
-- 1. WARDENS
-- ----------------------------------------------------------------------------
CREATE TABLE wardens (
    warden_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name    TEXT    NOT NULL,
    email        TEXT    NOT NULL UNIQUE,
    phone        TEXT    NOT NULL UNIQUE,
    office_room  TEXT,
    joined_date  DATE    NOT NULL DEFAULT (DATE('now'))
);

-- ----------------------------------------------------------------------------
-- 2. HOSTEL BLOCKS
-- ----------------------------------------------------------------------------
CREATE TABLE hostel_blocks (
    block_id      INTEGER PRIMARY KEY AUTOINCREMENT,
    block_code    TEXT    NOT NULL UNIQUE,
    block_name    TEXT    NOT NULL,
    gender_type   TEXT    NOT NULL CHECK (gender_type IN ('Boys', 'Girls', 'Co-Ed')),
    total_floors  INTEGER NOT NULL CHECK (total_floors > 0),
    warden_id     INTEGER REFERENCES wardens(warden_id) ON DELETE SET NULL
);

-- ----------------------------------------------------------------------------
-- 3. ROOMS
-- ----------------------------------------------------------------------------
CREATE TABLE rooms (
    room_id       INTEGER PRIMARY KEY AUTOINCREMENT,
    block_id      INTEGER NOT NULL REFERENCES hostel_blocks(block_id) ON DELETE CASCADE,
    room_number   TEXT    NOT NULL,
    floor_number  INTEGER NOT NULL CHECK (floor_number >= 0),
    room_type     TEXT    NOT NULL CHECK (room_type IN ('Single', 'Double', 'Triple')),
    capacity      INTEGER NOT NULL CHECK (capacity BETWEEN 1 AND 4),
    occupied_beds INTEGER NOT NULL DEFAULT 0 CHECK (occupied_beds >= 0 AND occupied_beds <= capacity),
    monthly_rent  REAL    NOT NULL CHECK (monthly_rent > 0),
    has_ac        INTEGER NOT NULL DEFAULT 0 CHECK (has_ac IN (0, 1)),
    status        TEXT    NOT NULL DEFAULT 'Available' CHECK (status IN ('Available', 'Full', 'Maintenance')),
    UNIQUE (block_id, room_number)
);

-- ----------------------------------------------------------------------------
-- 4. STUDENTS
-- ----------------------------------------------------------------------------
CREATE TABLE students (
    student_id      INTEGER PRIMARY KEY AUTOINCREMENT,
    roll_number     TEXT    NOT NULL UNIQUE,
    full_name       TEXT    NOT NULL,
    gender          TEXT    NOT NULL CHECK (gender IN ('Male', 'Female', 'Other')),
    email           TEXT    NOT NULL UNIQUE,
    phone           TEXT    NOT NULL,
    department      TEXT    NOT NULL,
    academic_year   INTEGER NOT NULL CHECK (academic_year BETWEEN 1 AND 5),
    guardian_name   TEXT    NOT NULL,
    guardian_phone  TEXT    NOT NULL,
    city            TEXT    NOT NULL,
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ----------------------------------------------------------------------------
-- 5. ALLOCATIONS
-- ----------------------------------------------------------------------------
CREATE TABLE allocations (
    allocation_id   INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id      INTEGER NOT NULL REFERENCES students(student_id) ON DELETE CASCADE,
    room_id         INTEGER NOT NULL REFERENCES rooms(room_id) ON DELETE RESTRICT,
    allocated_date  DATE    NOT NULL DEFAULT (DATE('now')),
    vacated_date    DATE,
    academic_term   TEXT    NOT NULL,
    status          TEXT    NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Vacated'))
);

-- A student may have at most ONE active room allocation at a time
CREATE UNIQUE INDEX idx_one_active_allocation_per_student
    ON allocations(student_id)
    WHERE status = 'Active';

-- ----------------------------------------------------------------------------
-- 6. FEE PAYMENTS
-- ----------------------------------------------------------------------------
CREATE TABLE fee_payments (
    payment_id      INTEGER PRIMARY KEY AUTOINCREMENT,
    allocation_id   INTEGER NOT NULL REFERENCES allocations(allocation_id) ON DELETE CASCADE,
    billing_month   TEXT    NOT NULL, -- Format: YYYY-MM
    amount_due      REAL    NOT NULL CHECK (amount_due > 0),
    amount_paid     REAL    NOT NULL DEFAULT 0 CHECK (amount_paid >= 0 AND amount_paid <= amount_due),
    payment_status  TEXT    NOT NULL DEFAULT 'Pending' CHECK (payment_status IN ('Pending', 'Partial', 'Paid')),
    payment_date    DATE,
    payment_method  TEXT    CHECK (payment_method IN ('UPI', 'Card', 'NetBanking', 'Cash')),
    UNIQUE (allocation_id, billing_month)
);

-- ----------------------------------------------------------------------------
-- 7. COMPLAINTS
-- ----------------------------------------------------------------------------
CREATE TABLE complaints (
    complaint_id  INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id    INTEGER NOT NULL REFERENCES students(student_id) ON DELETE CASCADE,
    room_id       INTEGER NOT NULL REFERENCES rooms(room_id) ON DELETE CASCADE,
    category      TEXT    NOT NULL CHECK (category IN ('Electrical', 'Plumbing', 'Wi-Fi', 'Cleaning', 'Furniture', 'Other')),
    priority      TEXT    NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low', 'Medium', 'High')),
    description   TEXT    NOT NULL,
    status        TEXT    NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In Progress', 'Resolved')),
    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at   DATETIME
);

-- ----------------------------------------------------------------------------
-- 8. USERS (Authentication & Role-Based Access Control)
-- ----------------------------------------------------------------------------
CREATE TABLE users (
    user_id       INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT    NOT NULL UNIQUE,
    password_hash TEXT    NOT NULL, -- Format: salt$pbkdf2_sha256_hex
    full_name     TEXT    NOT NULL,
    role          TEXT    NOT NULL CHECK (role IN ('Admin', 'Warden', 'Student')),
    student_id    INTEGER REFERENCES students(student_id) ON DELETE CASCADE,
    warden_id     INTEGER REFERENCES wardens(warden_id) ON DELETE CASCADE,
    last_login_at DATETIME,
    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ----------------------------------------------------------------------------
-- 9. SESSIONS (Persistent Login Tokens)
-- ----------------------------------------------------------------------------
CREATE TABLE sessions (
    token       TEXT PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at  DATETIME NOT NULL
);

-- ============================================================================
-- INDEXES FOR QUERY PERFORMANCE
-- ============================================================================
CREATE INDEX idx_students_department     ON students(department);
CREATE INDEX idx_rooms_block_status      ON rooms(block_id, status);
CREATE INDEX idx_allocations_room_status ON allocations(room_id, status);
CREATE INDEX idx_fees_status_month       ON fee_payments(payment_status, billing_month);
CREATE INDEX idx_complaints_status_cat   ON complaints(status, category);

-- ============================================================================
-- TRIGGERS (Automated Integrity & Business Rules)
-- ============================================================================

-- 1. Validate room availability, capacity, and block gender policy before allocation
CREATE TRIGGER trg_allocation_before_insert
BEFORE INSERT ON allocations
WHEN NEW.status = 'Active'
BEGIN
    SELECT RAISE(ABORT, 'Cannot allocate: room is under maintenance')
    FROM rooms
    WHERE room_id = NEW.room_id AND status = 'Maintenance';

    SELECT RAISE(ABORT, 'Cannot allocate: room is already at full capacity')
    FROM rooms
    WHERE room_id = NEW.room_id AND occupied_beds >= capacity;

    SELECT RAISE(ABORT, 'Gender policy mismatch for selected hostel block')
    FROM students s
    JOIN rooms r ON r.room_id = NEW.room_id
    JOIN hostel_blocks b ON b.block_id = r.block_id
    WHERE s.student_id = NEW.student_id
      AND (
          (b.gender_type = 'Boys' AND s.gender != 'Male') OR
          (b.gender_type = 'Girls' AND s.gender != 'Female')
      );
END;

-- 2. Increment occupied_beds & update room status after active allocation
CREATE TRIGGER trg_allocation_after_insert
AFTER INSERT ON allocations
WHEN NEW.status = 'Active'
BEGIN
    UPDATE rooms
    SET occupied_beds = occupied_beds + 1,
        status = CASE
            WHEN occupied_beds + 1 >= capacity THEN 'Full'
            ELSE 'Available'
        END
    WHERE room_id = NEW.room_id;
END;

-- 3. Decrement occupied_beds & update room status when allocation is vacated
CREATE TRIGGER trg_allocation_after_vacate
AFTER UPDATE OF status ON allocations
WHEN OLD.status = 'Active' AND NEW.status = 'Vacated'
BEGIN
    UPDATE rooms
    SET occupied_beds = MAX(0, occupied_beds - 1),
        status = CASE
            WHEN status = 'Maintenance' THEN 'Maintenance'
            WHEN MAX(0, occupied_beds - 1) < capacity THEN 'Available'
            ELSE 'Full'
        END
    WHERE room_id = NEW.room_id;
END;

-- 4. Automatically stamp resolved_at when a complaint moves to Resolved
CREATE TRIGGER trg_complaint_resolved_at
AFTER UPDATE OF status ON complaints
WHEN NEW.status = 'Resolved' AND NEW.resolved_at IS NULL
BEGIN
    UPDATE complaints
    SET resolved_at = CURRENT_TIMESTAMP
    WHERE complaint_id = NEW.complaint_id;
END;

-- ============================================================================
-- VIEWS (Reusable Analytical & Operational Abstractions)
-- ============================================================================

-- View 1: Comprehensive active & historical student room allocations
CREATE VIEW vw_student_allocation_details AS
SELECT
    a.allocation_id,
    s.student_id,
    s.roll_number,
    s.full_name       AS student_name,
    s.gender,
    s.department,
    s.academic_year,
    s.phone,
    b.block_code,
    b.block_name,
    r.room_id,
    r.room_number,
    r.room_type,
    r.monthly_rent,
    w.full_name       AS warden_name,
    a.academic_term,
    a.allocated_date,
    a.vacated_date,
    a.status          AS allocation_status
FROM allocations a
JOIN students s       ON a.student_id = s.student_id
JOIN rooms r          ON a.room_id = r.room_id
JOIN hostel_blocks b  ON r.block_id = b.block_id
LEFT JOIN wardens w   ON b.warden_id = w.warden_id;

-- View 2: Block-level occupancy and revenue potential analytics
CREATE VIEW vw_block_occupancy_analytics AS
SELECT
    b.block_id,
    b.block_code,
    b.block_name,
    b.gender_type,
    w.full_name                                              AS warden_name,
    COUNT(r.room_id)                                         AS total_rooms,
    COALESCE(SUM(r.capacity), 0)                             AS total_capacity,
    COALESCE(SUM(r.occupied_beds), 0)                        AS occupied_beds,
    COALESCE(SUM(r.capacity - r.occupied_beds), 0)           AS vacant_beds,
    ROUND(
        CASE
            WHEN COALESCE(SUM(r.capacity), 0) = 0 THEN 0.0
            ELSE (SUM(r.occupied_beds) * 100.0) / SUM(r.capacity)
        END, 1
    )                                                        AS occupancy_pct,
    COALESCE(SUM(r.occupied_beds * r.monthly_rent), 0)       AS monthly_projected_revenue
FROM hostel_blocks b
LEFT JOIN wardens w ON b.warden_id = w.warden_id
LEFT JOIN rooms r   ON b.block_id = r.block_id
GROUP BY b.block_id, b.block_code, b.block_name, b.gender_type, w.full_name;

-- View 3: Monthly and overall fee collection summary
CREATE VIEW vw_fee_collection_summary AS
SELECT
    fp.billing_month,
    COUNT(fp.payment_id)                                                 AS total_invoices,
    SUM(fp.amount_due)                                                   AS total_billed,
    SUM(fp.amount_paid)                                                  AS total_collected,
    SUM(fp.amount_due - fp.amount_paid)                                  AS total_outstanding,
    SUM(CASE WHEN fp.payment_status = 'Paid' THEN 1 ELSE 0 END)          AS paid_count,
    SUM(CASE WHEN fp.payment_status = 'Partial' THEN 1 ELSE 0 END)       AS partial_count,
    SUM(CASE WHEN fp.payment_status = 'Pending' THEN 1 ELSE 0 END)       AS pending_count,
    ROUND((SUM(fp.amount_paid) * 100.0) / NULLIF(SUM(fp.amount_due), 0), 1) AS collection_rate_pct
FROM fee_payments fp
GROUP BY fp.billing_month
ORDER BY fp.billing_month DESC;

-- View 4: Complaint analytics grouped by category and status
CREATE VIEW vw_complaint_insights AS
SELECT
    category,
    COUNT(*)                                                        AS total_complaints,
    SUM(CASE WHEN status = 'Open' THEN 1 ELSE 0 END)                AS open_count,
    SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END)         AS in_progress_count,
    SUM(CASE WHEN status = 'Resolved' THEN 1 ELSE 0 END)            AS resolved_count,
    SUM(CASE WHEN priority = 'High' AND status != 'Resolved' THEN 1 ELSE 0 END) AS high_priority_pending
FROM complaints
GROUP BY category;

-- View 5: Currently available rooms with block details
CREATE VIEW vw_available_rooms AS
SELECT
    r.room_id,
    b.block_code,
    b.block_name,
    b.gender_type,
    r.room_number,
    r.floor_number,
    r.room_type,
    r.capacity,
    r.occupied_beds,
    (r.capacity - r.occupied_beds) AS free_beds,
    r.monthly_rent,
    r.has_ac
FROM rooms r
JOIN hostel_blocks b ON r.block_id = b.block_id
WHERE r.status = 'Available' AND r.occupied_beds < r.capacity;
