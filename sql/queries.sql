-- ============================================================================
-- Hostel Management System - Analytical SQL Queries Library
-- Demonstrates: JOINS, SUBQUERIES, AGGREGATIONS, HAVING, CTEs, WINDOW FUNCTIONS & VIEWS
-- ============================================================================

-- 1. MULTI-TABLE INNER & LEFT JOIN: Active residents with block, room & warden details
SELECT
    s.roll_number,
    s.full_name AS student_name,
    s.department,
    b.block_code,
    r.room_number,
    r.room_type,
    r.monthly_rent,
    w.full_name AS warden_name
FROM allocations a
INNER JOIN students s      ON a.student_id = s.student_id
INNER JOIN rooms r         ON a.room_id = r.room_id
INNER JOIN hostel_blocks b ON r.block_id = b.block_id
LEFT JOIN wardens w        ON b.warden_id = w.warden_id
WHERE a.status = 'Active'
ORDER BY b.block_code, r.room_number;

-- 2. LEFT JOIN + NULL FILTER: Unassigned students awaiting hostel room allocation
SELECT
    s.student_id,
    s.roll_number,
    s.full_name,
    s.gender,
    s.department,
    s.academic_year,
    s.city
FROM students s
LEFT JOIN allocations a
    ON s.student_id = a.student_id AND a.status = 'Active'
WHERE a.allocation_id IS NULL
ORDER BY s.academic_year, s.full_name;

-- 3. AGGREGATION + GROUP BY + HAVING: Departments with >= 2 active hostel residents
SELECT
    s.department,
    COUNT(a.allocation_id)        AS active_residents,
    ROUND(AVG(r.monthly_rent), 2) AS avg_monthly_rent,
    SUM(r.monthly_rent)           AS total_monthly_rent
FROM students s
JOIN allocations a ON s.student_id = a.student_id AND a.status = 'Active'
JOIN rooms r       ON a.room_id = r.room_id
GROUP BY s.department
HAVING COUNT(a.allocation_id) >= 2
ORDER BY active_residents DESC;

-- 4. CORRELATED SUBQUERY: Students with total unpaid fee balance > 0
SELECT
    s.roll_number,
    s.full_name,
    b.block_code || '-' || r.room_number AS room_label,
    (
        SELECT SUM(fp.amount_due - fp.amount_paid)
        FROM fee_payments fp
        WHERE fp.allocation_id = a.allocation_id
          AND fp.payment_status != 'Paid'
    ) AS total_dues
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
ORDER BY total_dues DESC;

-- 5. SUBQUERY WITH AGGREGATE COMPARISON: Rooms charging above average monthly rent
SELECT
    b.block_name,
    r.room_number,
    r.room_type,
    r.has_ac,
    r.monthly_rent,
    ROUND(r.monthly_rent - (SELECT AVG(monthly_rent) FROM rooms), 2) AS above_avg_by
FROM rooms r
JOIN hostel_blocks b ON r.block_id = b.block_id
WHERE r.monthly_rent > (SELECT AVG(monthly_rent) FROM rooms)
ORDER BY r.monthly_rent DESC;

-- 6. CTE + WINDOW FUNCTION: Rank hostel blocks by occupancy percentage & revenue
WITH block_stats AS (
    SELECT
        block_code,
        block_name,
        total_rooms,
        occupied_beds,
        total_capacity,
        occupancy_pct,
        monthly_projected_revenue
    FROM vw_block_occupancy_analytics
)
SELECT
    RANK() OVER (ORDER BY occupancy_pct DESC) AS occupancy_rank,
    block_code,
    block_name,
    occupied_beds || '/' || total_capacity    AS bed_utilization,
    occupancy_pct,
    monthly_projected_revenue
FROM block_stats;

-- 7. PAYMENT METHOD BREAKDOWN (Aggregation + CASE): Revenue share by payment channel
SELECT
    COALESCE(payment_method, 'Unpaid') AS payment_method,
    COUNT(*)                           AS invoice_count,
    SUM(amount_paid)                   AS total_collected,
    ROUND(
        SUM(amount_paid) * 100.0 / NULLIF((SELECT SUM(amount_paid) FROM fee_payments), 0),
        1
    )                                  AS revenue_share_pct
FROM fee_payments
GROUP BY COALESCE(payment_method, 'Unpaid')
ORDER BY total_collected DESC;

-- 8. VIEW QUERY: Monthly fee collection trend
SELECT * FROM vw_fee_collection_summary;

-- 9. VIEW + JOIN: Block-wise unresolved complaints hotspot analysis
SELECT
    b.block_code,
    b.block_name,
    COUNT(c.complaint_id)                                                  AS total_complaints,
    SUM(CASE WHEN c.status != 'Resolved' THEN 1 ELSE 0 END)                AS active_issues,
    SUM(CASE WHEN c.priority = 'High' AND c.status != 'Resolved' THEN 1 ELSE 0 END) AS critical_open
FROM hostel_blocks b
LEFT JOIN rooms r      ON b.block_id = r.block_id
LEFT JOIN complaints c ON r.room_id = c.room_id
GROUP BY b.block_id, b.block_code, b.block_name
ORDER BY active_issues DESC, total_complaints DESC;
