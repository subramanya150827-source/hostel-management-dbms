-- ============================================================================
-- Hostel Management System - Realistic Seed Data
-- Note: Allocations trigger automatic room occupied_beds & status updates!
-- ============================================================================

PRAGMA foreign_keys = ON;

-- 1. Wardens
INSERT INTO wardens (full_name, email, phone, office_room, joined_date) VALUES
('Dr. Rajesh Kulkarni', 'r.kulkarni@campus.edu', '9845011223', 'A-001', '2021-07-15'),
('Prof. Meenakshi Iyer', 'm.iyer@campus.edu', '9845022334', 'B-001', '2022-01-10'),
('Mr. Arvind Deshmukh', 'a.deshmukh@campus.edu', '9845033445', 'C-001', '2023-08-01');

-- 2. Hostel Blocks
INSERT INTO hostel_blocks (block_code, block_name, gender_type, total_floors, warden_id) VALUES
('BLK-A', 'Aryabhatta Boys Hostel', 'Boys', 3, 1),
('BLK-B', 'Gargi Girls Hostel',     'Girls', 3, 2),
('BLK-C', 'CV Raman PG Block',      'Co-Ed', 2, 3);

-- 3. Rooms (occupied_beds starts at 0; triggers update it on allocation insert)
INSERT INTO rooms (block_id, room_number, floor_number, room_type, capacity, monthly_rent, has_ac, status) VALUES
-- Block A (Boys)
(1, '101', 1, 'Double', 2, 5500, 0, 'Available'),
(1, '102', 1, 'Triple', 3, 4200, 0, 'Available'),
(1, '201', 2, 'Double', 2, 7000, 1, 'Available'),
(1, '202', 2, 'Single', 1, 9500, 1, 'Available'),
(1, '301', 3, 'Triple', 3, 4200, 0, 'Maintenance'),
-- Block B (Girls)
(2, '101', 1, 'Double', 2, 5500, 0, 'Available'),
(2, '102', 1, 'Triple', 3, 4200, 0, 'Available'),
(2, '201', 2, 'Double', 2, 7000, 1, 'Available'),
(2, '202', 2, 'Single', 1, 9500, 1, 'Available'),
-- Block C (Co-Ed PG)
(3, '101', 1, 'Single', 1, 10500, 1, 'Available'),
(3, '102', 1, 'Double', 2, 7500, 1, 'Available'),
(3, '201', 2, 'Double', 2, 7500, 1, 'Available');

-- 4. Students
INSERT INTO students (roll_number, full_name, gender, email, phone, department, academic_year, guardian_name, guardian_phone, city) VALUES
('CS23001', 'Aarav Sharma',      'Male',   'aarav.s@campus.edu',    '9100112201', 'CSE',   3, 'Vikram Sharma',    '9811001101', 'Bengaluru'),
('CS23002', 'Rohan Verma',       'Male',   'rohan.v@campus.edu',    '9100112202', 'CSE',   3, 'Suresh Verma',     '9811001102', 'Pune'),
('EC24003', 'Karthik Nair',      'Male',   'karthik.n@campus.edu',  '9100112203', 'ECE',   2, 'Prakash Nair',     '9811001103', 'Kochi'),
('ME22004', 'Siddharth Rao',     'Male',   'siddharth.r@campus.edu','9100112204', 'ME',    4, 'Mohan Rao',        '9811001104', 'Hyderabad'),
('AI24005', 'Devansh Joshi',     'Male',   'devansh.j@campus.edu',  '9100112205', 'AI&DS', 2, 'Nitin Joshi',      '9811001105', 'Jaipur'),
('CS25006', 'Pranav Kulkarni',   'Male',   'pranav.k@campus.edu',   '9100112206', 'CSE',   1, 'Sanjay Kulkarni',  '9811001106', 'Mysuru'),
('CS23007', 'Ananya Reddy',      'Female', 'ananya.r@campus.edu',   '9100112207', 'CSE',   3, 'Ramesh Reddy',     '9811001107', 'Hyderabad'),
('AI23008', 'Diya Menon',        'Female', 'diya.m@campus.edu',     '9100112208', 'AI&DS', 3, 'Gopakumar Menon',  '9811001108', 'Thiruvananthapuram'),
('EC24009', 'Sneha Patel',       'Female', 'sneha.p@campus.edu',    '9100112209', 'ECE',   2, 'Kiran Patel',      '9811001109', 'Ahmedabad'),
('CS22010', 'Ishita Chatterjee', 'Female', 'ishita.c@campus.edu',   '9100112210', 'CSE',   4, 'Subrata Chatterjee','9811001110', 'Kolkata'),
('BT25011', 'Kavya Hegde',       'Female', 'kavya.h@campus.edu',    '9100112211', 'Biotech',1,'Ganesh Hegde',     '9811001111', 'Mangaluru'),
('PG25012', 'Nikhil Bansal',     'Male',   'nikhil.b@campus.edu',   '9100112212', 'MTech-AI',1,'Ashok Bansal',    '9811001112', 'Delhi'),
('PG25013', 'Meera Krishnan',    'Female', 'meera.k@campus.edu',    '9100112213', 'MTech-CS',1,'Srinivas Krishnan','9811001113', 'Chennai'),
('EC25014', 'Aditya Kapoor',     'Male',   'aditya.k@campus.edu',   '9100112214', 'ECE',   1, 'Rajeev Kapoor',    '9811001114', 'Chandigarh'),
('ME24015', 'Tanvi Deshpande',   'Female', 'tanvi.d@campus.edu',    '9100112215', 'ME',    2, 'Milind Deshpande', '9811001115', 'Nagpur');

-- 5. Allocations (12 Active + 1 Historical Vacated; students 14 & 15 are unassigned for demo)
INSERT INTO allocations (student_id, room_id, allocated_date, vacated_date, academic_term, status) VALUES
-- Historical vacated record for Aarav
(1, 2, '2025-08-01', '2026-05-15', '2025-Sem2', 'Vacated'),
-- Active allocations in Block A (Rooms 1..4)
(1, 1, '2026-08-01', NULL, '2026-Sem1', 'Active'),
(2, 1, '2026-08-01', NULL, '2026-Sem1', 'Active'), -- Room 101 now Full (2/2)
(3, 2, '2026-08-02', NULL, '2026-Sem1', 'Active'),
(4, 3, '2026-08-03', NULL, '2026-Sem1', 'Active'),
(5, 3, '2026-08-03', NULL, '2026-Sem1', 'Active'), -- Room 201 now Full (2/2)
(6, 4, '2026-08-05', NULL, '2026-Sem1', 'Active'), -- Room 202 now Full (1/1)
-- Active allocations in Block B (Rooms 6..9)
(7, 6, '2026-08-01', NULL, '2026-Sem1', 'Active'),
(8, 6, '2026-08-01', NULL, '2026-Sem1', 'Active'), -- Room 101 now Full (2/2)
(9, 7, '2026-08-04', NULL, '2026-Sem1', 'Active'),
(10, 8, '2026-08-04', NULL, '2026-Sem1', 'Active'),
(11, 9, '2026-08-06', NULL, '2026-Sem1', 'Active'), -- Room 202 now Full (1/1)
-- Active allocations in Block C (Rooms 10..12)
(12, 10, '2026-08-10', NULL, '2026-Sem1', 'Active'), -- Room 101 now Full (1/1)
(13, 11, '2026-08-10', NULL, '2026-Sem1', 'Active');

-- 6. Fee Payments (Across Oct, Nov, Dec 2026)
INSERT INTO fee_payments (allocation_id, billing_month, amount_due, amount_paid, payment_status, payment_date, payment_method) VALUES
-- October 2026 (Mostly Paid)
(2,  '2026-10', 5500,  5500,  'Paid',    '2026-10-04', 'UPI'),
(3,  '2026-10', 5500,  5500,  'Paid',    '2026-10-05', 'NetBanking'),
(4,  '2026-10', 4200,  4200,  'Paid',    '2026-10-03', 'UPI'),
(5,  '2026-10', 7000,  7000,  'Paid',    '2026-10-06', 'Card'),
(6,  '2026-10', 7000,  7000,  'Paid',    '2026-10-07', 'UPI'),
(7,  '2026-10', 9500,  9500,  'Paid',    '2026-10-02', 'NetBanking'),
(8,  '2026-10', 5500,  5500,  'Paid',    '2026-10-03', 'UPI'),
(9,  '2026-10', 5500,  5500,  'Paid',    '2026-10-04', 'UPI'),
(10, '2026-10', 4200,  4200,  'Paid',    '2026-10-08', 'Cash'),
(11, '2026-10', 7000,  7000,  'Paid',    '2026-10-05', 'Card'),
(12, '2026-10', 9500,  9500,  'Paid',    '2026-10-02', 'UPI'),
(13, '2026-10', 10500, 10500, 'Paid',    '2026-10-05', 'NetBanking'),
(14, '2026-10', 7500,  7500,  'Paid',    '2026-10-06', 'UPI'),
-- November 2026 (Mix of Paid & Partial)
(2,  '2026-11', 5500,  5500,  'Paid',    '2026-11-03', 'UPI'),
(3,  '2026-11', 5500,  3000,  'Partial', '2026-11-12', 'UPI'),
(4,  '2026-11', 4200,  4200,  'Paid',    '2026-11-05', 'NetBanking'),
(5,  '2026-11', 7000,  7000,  'Paid',    '2026-11-04', 'Card'),
(6,  '2026-11', 7000,  0,     'Pending', NULL,         NULL),
(7,  '2026-11', 9500,  9500,  'Paid',    '2026-11-02', 'UPI'),
(8,  '2026-11', 5500,  5500,  'Paid',    '2026-11-04', 'UPI'),
(9,  '2026-11', 5500,  5500,  'Paid',    '2026-11-06', 'Card'),
(10, '2026-11', 4200,  2000,  'Partial', '2026-11-15', 'Cash'),
(11, '2026-11', 7000,  7000,  'Paid',    '2026-11-03', 'UPI'),
(12, '2026-11', 9500,  9500,  'Paid',    '2026-11-01', 'NetBanking'),
(13, '2026-11', 10500, 10500, 'Paid',    '2026-11-04', 'UPI'),
(14, '2026-11', 7500,  0,     'Pending', NULL,         NULL),
-- December 2026 (Current Month - Mix of Paid, Partial, Pending)
(2,  '2026-12', 5500,  5500,  'Paid',    '2026-12-01', 'UPI'),
(3,  '2026-12', 5500,  0,     'Pending', NULL,         NULL),
(4,  '2026-12', 4200,  4200,  'Paid',    '2026-12-02', 'UPI'),
(5,  '2026-12', 7000,  3500,  'Partial', '2026-12-03', 'Card'),
(6,  '2026-12', 7000,  0,     'Pending', NULL,         NULL),
(7,  '2026-12', 9500,  9500,  'Paid',    '2026-12-01', 'NetBanking'),
(8,  '2026-12', 5500,  5500,  'Paid',    '2026-12-02', 'UPI'),
(9,  '2026-12', 5500,  0,     'Pending', NULL,         NULL),
(10, '2026-12', 4200,  0,     'Pending', NULL,         NULL),
(11, '2026-12', 7000,  7000,  'Paid',    '2026-12-01', 'UPI'),
(12, '2026-12', 9500,  9500,  'Paid',    '2026-12-02', 'NetBanking'),
(13, '2026-12', 10500, 10500, 'Paid',    '2026-12-01', 'UPI'),
(14, '2026-12', 7500,  4000,  'Partial', '2026-12-03', 'UPI');

-- 7. Complaints & Maintenance Requests
INSERT INTO complaints (student_id, room_id, category, priority, description, status, created_at, resolved_at) VALUES
(1,  1,  'Wi-Fi',      'High',   'Frequent router disconnects on 1st floor east wing.',         'Resolved',    '2026-11-10 09:30:00', '2026-11-11 16:00:00'),
(3,  2,  'Plumbing',   'High',   'Washroom tap leaking continuously in Room 102.',             'Open',        '2026-12-01 11:15:00', NULL),
(4,  3,  'Electrical', 'Medium', 'AC stabilizer trips every 2 hours at night.',                'In Progress', '2026-11-28 21:40:00', NULL),
(7,  6,  'Furniture',  'Low',    'Study chair backrest screw is loose.',                       'Resolved',    '2026-11-18 14:20:00', '2026-11-19 10:30:00'),
(9,  7,  'Wi-Fi',      'High',   'Weak Wi-Fi signal inside Block B Room 102.',                'Open',        '2026-12-02 18:05:00', NULL),
(10, 8,  'Cleaning',   'Medium', 'Balcony drain needs thorough cleaning.',                     'In Progress', '2026-11-30 08:50:00', NULL),
(12, 10, 'Electrical', 'Low',    'Desk lamp tube flickers intermittently.',                   'Resolved',    '2026-11-22 19:00:00', '2026-11-23 12:15:00'),
(13, 11, 'Plumbing',   'Medium', 'Hot water geyser takes over 25 minutes to heat.',            'Open',        '2026-12-03 07:45:00', NULL);

-- 8. Users (Salted PBKDF2-SHA256 password hashes)
-- Demo logins: admin/admin123 | warden/warden123 | CS23001/student123
INSERT INTO users (username, password_hash, full_name, role, student_id, warden_id) VALUES
('admin',   'dormiq_salt_1$76487bdec3d4e86923fcdfd69058442551344f2b5ef5b8b77af24302f8a56d6a', 'Chief Hostel Officer', 'Admin',   NULL, NULL),
('warden',  'dormiq_salt_2$1dbbfceb65e81f2c371f6b293a743ac896fe2934ee46d6396f1df2a76b3ed378', 'Dr. Rajesh Kulkarni',  'Warden',  NULL, 1),
('CS23001', 'dormiq_salt_3$0d78089921067e6ef3bf9d1a358206b75a976bb5fdb5e86c9723251850ae953f', 'Aarav Sharma',         'Student', 1,    NULL);
