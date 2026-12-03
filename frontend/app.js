/* DormIQ Frontend Controller */

const state = {
  token: localStorage.getItem("dormiq_token") || "",
  user: null,
  activeView: "dashboard",
  allocTab: "allocations",
  selectedQueryId: null,
  queriesCatalog: [],
  dbObjects: [],
};

function isStaff() {
  return Boolean(state.user && (state.user.role === "Admin" || state.user.role === "Warden"));
}

const VIEW_META = {
  dashboard: {
    title: "Overview & Insights",
    subtitle: "Live metrics from SQL views, triggers, and analytical aggregations",
  },
  students: {
    title: "Student Directory",
    subtitle: "Manage student profiles and monitor room residency status",
  },
  rooms: {
    title: "Hostel Blocks & Rooms",
    subtitle: "Track bed utilization (auto-synced by SQL triggers) and room maintenance",
  },
  allocations: {
    title: "Allocations & Fee Ledger",
    subtitle: "Transactional bed assignments, check-outs, and monthly fee tracking",
  },
  complaints: {
    title: "Complaints & Maintenance",
    subtitle: "Track resident issues with trigger-stamped resolution timestamps",
  },
  sqllab: {
    title: "SQL Lab & Relational Model",
    subtitle: "Run live analytical Joins, Subqueries, CTEs, Window Functions, and inspect Views/Triggers",
  },
};

// ------------------------------------------------------------------
// Utilities
// ------------------------------------------------------------------
async function api(url, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json();
  if (res.status === 401 && url !== "/api/auth/login") {
    clearSessionAndShowLogin();
    throw new Error(data.error || "Session expired. Please sign in.");
  }
  if (!res.ok) {
    throw new Error(data.error || "Request failed");
  }
  return data;
}

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function inr(amount) {
  return "₹" + Number(amount || 0).toLocaleString("en-IN");
}

function toast(message, type = "success") {
  const root = document.getElementById("toastContainer");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

function openModal(title, html) {
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalBody").innerHTML = html;
  document.getElementById("modalBackdrop").classList.remove("hidden");
}

function closeModal() {
  document.getElementById("modalBackdrop").classList.add("hidden");
}

function statusBadge(status) {
  const map = {
    Allocated: "badge-success",
    Active: "badge-success",
    Available: "badge-success",
    Paid: "badge-success",
    Resolved: "badge-success",
    Partial: "badge-warning",
    "In Progress": "badge-warning",
    Pending: "badge-danger",
    Open: "badge-danger",
    Full: "badge-primary",
    Maintenance: "badge-neutral",
    Unassigned: "badge-neutral",
    Vacated: "badge-neutral",
    High: "badge-danger",
    Medium: "badge-warning",
    Low: "badge-neutral",
  };
  return `<span class="badge ${map[status] || "badge-neutral"}">${esc(status)}</span>`;
}

// ------------------------------------------------------------------
// Navigation
// ------------------------------------------------------------------
function switchView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });
  document.querySelectorAll(".view").forEach((v) => {
    v.classList.toggle("active", v.id === `view-${viewName}`);
  });
  document.getElementById("pageTitle").textContent = VIEW_META[viewName].title;
  document.getElementById("pageSubtitle").textContent = VIEW_META[viewName].subtitle;

  renderTopbarActions(viewName);
  loadActiveView();
}

function renderTopbarActions(viewName) {
  const actions = document.getElementById("topbarActions");
  if (viewName === "students" && isStaff()) {
    actions.innerHTML = `<button class="btn btn-primary" onclick="showAddStudentModal()">+ Add Student</button>`;
  } else if (viewName === "rooms" && isStaff()) {
    actions.innerHTML = `<button class="btn btn-primary" onclick="showAddRoomModal()">+ Add Room</button>`;
  } else if (viewName === "allocations" && isStaff()) {
    actions.innerHTML = `
      <button class="btn btn-secondary" onclick="showGenerateFeesModal()">Generate Monthly Bills</button>
      <button class="btn btn-primary" onclick="showAllocateModal()">+ Allocate Room</button>`;
  } else if (viewName === "complaints") {
    actions.innerHTML = `<button class="btn btn-primary" onclick="showAddComplaintModal()">+ Log Complaint</button>`;
  } else {
    actions.innerHTML = `<button class="btn btn-secondary" onclick="loadActiveView()">↻ Refresh</button>`;
  }
}

async function loadActiveView() {
  try {
    if (state.activeView === "dashboard") await renderDashboard();
    else if (state.activeView === "students") await renderStudents();
    else if (state.activeView === "rooms") await renderRooms();
    else if (state.activeView === "allocations") await renderAllocationsAndFees();
    else if (state.activeView === "complaints") await renderComplaints();
    else if (state.activeView === "sqllab") await renderSqlLab();
  } catch (err) {
    toast(err.message, "error");
  }
}

// ------------------------------------------------------------------
// 1. Dashboard & Insights
// ------------------------------------------------------------------
async function renderDashboard() {
  const data = await api("/api/dashboard");
  const k = data.kpis;
  const el = document.getElementById("view-dashboard");

  el.innerHTML = `
    <div class="kpi-grid">
      <div class="card">
        <div class="kpi-label">Bed Occupancy Rate</div>
        <div class="kpi-value">${k.occupancy_pct}%</div>
        <div class="kpi-sub">${k.occupied_beds} of ${k.active_capacity} active beds occupied</div>
      </div>
      <div class="card">
        <div class="kpi-label">Active Residents</div>
        <div class="kpi-value">${k.active_residents}</div>
        <div class="kpi-sub">${k.unassigned_students} student(s) awaiting room</div>
      </div>
      <div class="card">
        <div class="kpi-label">Fees Collected</div>
        <div class="kpi-value">${inr(k.total_collected)}</div>
        <div class="kpi-sub">${inr(k.total_outstanding)} outstanding dues</div>
      </div>
      <div class="card">
        <div class="kpi-label">Open Maintenance</div>
        <div class="kpi-value">${k.open_complaints}</div>
        <div class="kpi-sub">${k.high_priority_complaints} high-priority issue(s)</div>
      </div>
    </div>

    <div class="card" style="margin-bottom: 22px;">
      <div class="card-header">
        <span class="card-title">Automated Data Insights (Derived from SQL Views & Aggregations)</span>
        <span class="badge badge-primary">Live Analysis</span>
      </div>
      <div class="insights-list">
        ${data.insights
          .map(
            (text) => `
          <div class="insight-pill">
            <span class="insight-bullet">✦</span>
            <span>${esc(text)}</span>
          </div>`
          )
          .join("")}
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <span class="card-title">Block-Wise Utilization</span>
          <span class="muted">vw_block_occupancy_analytics</span>
        </div>
        ${data.blocks
          .map(
            (b) => `
          <div class="progress-row">
            <div class="progress-meta">
              <span><strong>${esc(b.block_code)}</strong> · ${esc(b.block_name)} (${esc(b.gender_type)})</span>
              <span class="mono">${b.occupied_beds}/${b.total_capacity} (${b.occupancy_pct}%)</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width: ${b.occupancy_pct}%"></div>
            </div>
          </div>`
          )
          .join("")}
      </div>

      <div class="card">
        <div class="card-header">
          <span class="card-title">Monthly Fee Collection Trend</span>
          <span class="muted">vw_fee_collection_summary</span>
        </div>
        <div class="bar-chart">
          ${data.monthly_fees
            .map(
              (m) => `
            <div class="bar-item">
              <span class="mono">${esc(m.billing_month)}</span>
              <div class="bar-dual-track">
                <div class="bar-dual-fill" style="width: ${m.collection_rate_pct || 0}%"></div>
              </div>
              <span class="mono" style="text-align:right">${inr(m.total_collected)} (${m.collection_rate_pct}%)</span>
            </div>`
            )
            .join("")}
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <span class="card-title">Unassigned Students (LEFT JOIN)</span>
          ${isStaff() ? `<button class="btn btn-sm btn-secondary" onclick="switchView('allocations')">Assign Rooms</button>` : ""}
        </div>
        ${
          data.unassigned_students.length === 0
            ? `<p class="muted">All registered students currently have rooms.</p>`
            : `<div class="table-wrap"><table>
                <thead><tr><th>Roll No</th><th>Name</th><th>Dept</th><th>Gender</th>${isStaff() ? "<th>Action</th>" : ""}</tr></thead>
                <tbody>
                  ${data.unassigned_students
                    .map(
                      (s) => `
                    <tr>
                      <td class="mono">${esc(s.roll_number)}</td>
                      <td>${esc(s.full_name)}</td>
                      <td>${esc(s.department)} (Y${s.academic_year})</td>
                      <td>${esc(s.gender)}</td>
                      ${isStaff() ? `<td><button class="btn btn-sm btn-primary" onclick="showAllocateModal(${s.student_id})">Allocate</button></td>` : ""}
                    </tr>`
                    )
                    .join("")}
                </tbody>
              </table></div>`
        }
      </div>

      <div class="card">
        <div class="card-header">
          <span class="card-title">Complaints by Category</span>
          <span class="muted">vw_complaint_insights</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Category</th><th>Total</th><th>Open</th><th>In Progress</th><th>Resolved</th></tr></thead>
            <tbody>
              ${data.complaint_insights
                .map(
                  (c) => `
                <tr>
                  <td><strong>${esc(c.category)}</strong></td>
                  <td class="mono">${c.total_complaints}</td>
                  <td class="mono">${c.open_count}</td>
                  <td class="mono">${c.in_progress_count}</td>
                  <td class="mono">${c.resolved_count}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

// ------------------------------------------------------------------
// 2. Students
// ------------------------------------------------------------------
async function renderStudents(search = "", dept = "All") {
  const qs = new URLSearchParams({ q: search, department: dept });
  const data = await api(`/api/students?${qs.toString()}`);
  const el = document.getElementById("view-students");

  el.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <input id="studentSearch" class="search-input" placeholder="Search roll number, name, or city..." value="${esc(search)}" />
        <select id="studentDeptFilter">
          <option value="All">All Departments</option>
          ${data.departments
            .map((d) => `<option value="${esc(d)}" ${d === dept ? "selected" : ""}>${esc(d)}</option>`)
            .join("")}
        </select>
        <button class="btn btn-secondary" onclick="applyStudentFilters()">Filter</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Roll No</th><th>Student</th><th>Gender</th><th>Department</th>
              <th>City</th><th>Room</th><th>Status</th><th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${data.students
              .map(
                (s) => `
              <tr>
                <td class="mono">${esc(s.roll_number)}</td>
                <td>
                  <strong>${esc(s.full_name)}</strong>
                  <div class="muted" style="font-size:12px">${esc(s.email)}</div>
                </td>
                <td>${esc(s.gender)}</td>
                <td>${esc(s.department)} · Y${s.academic_year}</td>
                <td>${esc(s.city)}</td>
                <td class="mono">${s.room_number ? `${esc(s.block_code)}-${esc(s.room_number)}` : "—"}</td>
                <td>${statusBadge(s.residency_status)}</td>
                <td>
                  ${
                    s.residency_status === "Unassigned" && isStaff()
                      ? `<button class="btn btn-sm btn-danger-soft" onclick="deleteStudent(${s.student_id})">Delete</button>`
                      : `<span class="muted" style="font-size:12px">${esc(s.residency_status)}</span>`
                  }
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("studentSearch").addEventListener("keydown", (e) => {
    if (e.key === "Enter") applyStudentFilters();
  });
}

function applyStudentFilters() {
  const q = document.getElementById("studentSearch").value;
  const d = document.getElementById("studentDeptFilter").value;
  renderStudents(q, d);
}

function showAddStudentModal() {
  openModal(
    "Register New Student",
    `<form id="addStudentForm" class="form-grid">
      <div class="form-field"><label>Roll Number</label><input name="roll_number" placeholder="CS25099" required /></div>
      <div class="form-field"><label>Full Name</label><input name="full_name" placeholder="Riya Verma" required /></div>
      <div class="form-field"><label>Gender</label>
        <select name="gender" required><option>Male</option><option>Female</option><option>Other</option></select>
      </div>
      <div class="form-field"><label>Department</label><input name="department" placeholder="CSE" required /></div>
      <div class="form-field"><label>Academic Year</label>
        <select name="academic_year"><option>1</option><option>2</option><option>3</option><option>4</option></select>
      </div>
      <div class="form-field"><label>Phone</label><input name="phone" placeholder="9123456789" required /></div>
      <div class="form-field full"><label>Email</label><input type="email" name="email" placeholder="riya@campus.edu" required /></div>
      <div class="form-field"><label>Guardian Name</label><input name="guardian_name" placeholder="Suresh Verma" required /></div>
      <div class="form-field"><label>Guardian Phone</label><input name="guardian_phone" placeholder="9811223344" required /></div>
      <div class="form-field full"><label>Home City</label><input name="city" placeholder="Bengaluru" required /></div>
      <div class="form-actions full">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Save Student</button>
      </div>
    </form>`
  );

  document.getElementById("addStudentForm").onsubmit = async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      await api("/api/students", { method: "POST", body: JSON.stringify(payload) });
      closeModal();
      toast("Student registered.");
      renderStudents();
    } catch (err) {
      toast(err.message, "error");
    }
  };
}

async function deleteStudent(id) {
  try {
    await api(`/api/students/${id}`, { method: "DELETE" });
    toast("Student removed.");
    renderStudents();
  } catch (err) {
    toast(err.message, "error");
  }
}

// ------------------------------------------------------------------
// 3. Blocks & Rooms
// ------------------------------------------------------------------
async function renderRooms(blockId = "All", status = "All") {
  const [blocksRes, roomsRes] = await Promise.all([
    api("/api/blocks"),
    api(`/api/rooms?block_id=${encodeURIComponent(blockId)}&status=${encodeURIComponent(status)}`),
  ]);

  const el = document.getElementById("view-rooms");
  el.innerHTML = `
    <div class="grid-3">
      ${blocksRes.blocks
        .map(
          (b) => `
        <div class="card">
          <div class="card-header" style="margin-bottom:8px;">
            <span class="badge badge-primary">${esc(b.block_code)} · ${esc(b.gender_type)}</span>
            <span class="mono" style="font-size:13px">${b.occupancy_pct}% Full</span>
          </div>
          <h3 style="font-size:16px;margin-bottom:4px;">${esc(b.block_name)}</h3>
          <p class="muted" style="font-size:13px;margin-bottom:12px;">Warden: ${esc(b.warden_name || "Unassigned")}</p>
          <div class="progress-track" style="margin-bottom:8px;">
            <div class="progress-fill" style="width:${b.occupancy_pct}%"></div>
          </div>
          <div class="muted" style="font-size:12.5px">
            ${b.occupied_beds}/${b.total_capacity} beds · ${b.total_rooms} rooms · Est. ${inr(b.monthly_projected_revenue)}/mo
          </div>
        </div>`
        )
        .join("")}
    </div>

    <div class="card">
      <div class="toolbar">
        <select id="roomBlockFilter">
          <option value="All">All Blocks</option>
          ${blocksRes.blocks
            .map(
              (b) => `<option value="${b.block_id}" ${String(b.block_id) === String(blockId) ? "selected" : ""}>${esc(b.block_code)} - ${esc(b.block_name)}</option>`
            )
            .join("")}
        </select>
        <select id="roomStatusFilter">
          <option value="All">All Statuses</option>
          ${["Available", "Full", "Maintenance"]
            .map((st) => `<option ${st === status ? "selected" : ""}>${st}</option>`)
            .join("")}
        </select>
        <button class="btn btn-secondary" onclick="applyRoomFilters()">Apply</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Block</th><th>Room</th><th>Type</th><th>Cooling</th>
              <th>Occupancy</th><th>Rent / Mo</th><th>Status</th><th>Maintenance</th>
            </tr>
          </thead>
          <tbody>
            ${roomsRes.rooms
              .map(
                (r) => `
              <tr>
                <td><span class="badge badge-neutral">${esc(r.block_code)}</span> ${esc(r.gender_type)}</td>
                <td class="mono"><strong>${esc(r.room_number)}</strong> (F${r.floor_number})</td>
                <td>${esc(r.room_type)}</td>
                <td>${r.has_ac ? "AC" : "Non-AC"}</td>
                <td class="mono">${r.occupied_beds} / ${r.capacity}</td>
                <td class="mono">${inr(r.monthly_rent)}</td>
                <td>${statusBadge(r.status)}</td>
                <td>
                  ${
                    !isStaff()
                      ? `<span class="muted" style="font-size:12px">${esc(r.status)}</span>`
                      : r.status === "Maintenance"
                      ? `<button class="btn btn-sm btn-secondary" onclick="toggleRoomMaintenance(${r.room_id}, 'Available')">Mark Ready</button>`
                      : r.occupied_beds === 0
                      ? `<button class="btn btn-sm btn-ghost" onclick="toggleRoomMaintenance(${r.room_id}, 'Maintenance')">Set Maintenance</button>`
                      : `<span class="muted" style="font-size:12px">Occupied</span>`
                  }
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function applyRoomFilters() {
  renderRooms(
    document.getElementById("roomBlockFilter").value,
    document.getElementById("roomStatusFilter").value
  );
}

async function toggleRoomMaintenance(roomId, targetStatus) {
  try {
    await api(`/api/rooms/${roomId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: targetStatus }),
    });
    toast("Room status updated.");
    renderRooms();
  } catch (err) {
    toast(err.message, "error");
  }
}

async function showAddRoomModal() {
  const { blocks } = await api("/api/blocks");
  openModal(
    "Add Hostel Room",
    `<form id="addRoomForm" class="form-grid">
      <div class="form-field full"><label>Hostel Block</label>
        <select name="block_id" required>
          ${blocks.map((b) => `<option value="${b.block_id}">${esc(b.block_code)} - ${esc(b.block_name)}</option>`).join("")}
        </select>
      </div>
      <div class="form-field"><label>Room Number</label><input name="room_number" placeholder="302" required /></div>
      <div class="form-field"><label>Floor Number</label><input type="number" name="floor_number" value="3" min="0" required /></div>
      <div class="form-field"><label>Room Type</label>
        <select name="room_type"><option>Single</option><option selected>Double</option><option>Triple</option></select>
      </div>
      <div class="form-field"><label>Capacity</label><input type="number" name="capacity" value="2" min="1" max="4" required /></div>
      <div class="form-field"><label>Monthly Rent (INR)</label><input type="number" name="monthly_rent" value="6500" min="1000" required /></div>
      <div class="form-field"><label>Air Conditioning</label>
        <select name="has_ac"><option value="0">Non-AC</option><option value="1">AC</option></select>
      </div>
      <div class="form-actions full">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Add Room</button>
      </div>
    </form>`
  );

  document.getElementById("addRoomForm").onsubmit = async (e) => {
    e.preventDefault();
    const raw = Object.fromEntries(new FormData(e.target).entries());
    raw.has_ac = raw.has_ac === "1";
    try {
      await api("/api/rooms", { method: "POST", body: JSON.stringify(raw) });
      closeModal();
      toast("Room added.");
      renderRooms();
    } catch (err) {
      toast(err.message, "error");
    }
  };
}

// ------------------------------------------------------------------
// 4. Allocations & Fees
// ------------------------------------------------------------------
async function renderAllocationsAndFees() {
  const [allocRes, feesRes] = await Promise.all([api("/api/allocations"), api("/api/fees")]);
  const el = document.getElementById("view-allocations");

  el.innerHTML = `
    <div class="tabs">
      <button class="tab-btn ${state.allocTab === "allocations" ? "active" : ""}" onclick="setAllocTab('allocations')">
        Room Allocations (${allocRes.allocations.length})
      </button>
      <button class="tab-btn ${state.allocTab === "fees" ? "active" : ""}" onclick="setAllocTab('fees')">
        Fee Payments (${feesRes.fees.length})
      </button>
    </div>

    <div class="card" id="allocTabContent"></div>
  `;

  const container = document.getElementById("allocTabContent");
  if (state.allocTab === "allocations") {
    container.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Roll No</th><th>Student</th><th>Block & Room</th><th>Warden</th>
              <th>Term</th><th>Allocated</th><th>Status</th><th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${allocRes.allocations
              .map(
                (a) => `
              <tr>
                <td class="mono">${esc(a.roll_number)}</td>
                <td><strong>${esc(a.student_name)}</strong> <span class="muted">(${esc(a.department)})</span></td>
                <td class="mono">${esc(a.block_code)}-${esc(a.room_number)} (${esc(a.room_type)})</td>
                <td>${esc(a.warden_name || "—")}</td>
                <td class="mono">${esc(a.academic_term)}</td>
                <td class="mono">${esc(a.allocated_date)}</td>
                <td>${statusBadge(a.allocation_status)}</td>
                <td>
                  ${
                    a.allocation_status === "Active" && isStaff()
                      ? `<button class="btn btn-sm btn-danger-soft" onclick="vacateAllocation(${a.allocation_id})">Vacate</button>`
                      : `<span class="muted" style="font-size:12px">${a.allocation_status === "Active" ? "Active" : `Vacated ${esc(a.vacated_date || "")}`}</span>`
                  }
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  } else {
    container.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Month</th><th>Student</th><th>Room</th><th>Billed</th>
              <th>Paid</th><th>Method</th><th>Status</th><th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${feesRes.fees
              .map((f) => {
                const bal = f.amount_due - f.amount_paid;
                return `
                <tr>
                  <td class="mono">${esc(f.billing_month)}</td>
                  <td><strong>${esc(f.student_name)}</strong> <span class="mono muted">(${esc(f.roll_number)})</span></td>
                  <td class="mono">${esc(f.block_code)}-${esc(f.room_number)}</td>
                  <td class="mono">${inr(f.amount_due)}</td>
                  <td class="mono">${inr(f.amount_paid)}</td>
                  <td>${esc(f.payment_method || "—")}</td>
                  <td>${statusBadge(f.payment_status)}</td>
                  <td>
                    ${
                      f.payment_status !== "Paid"
                        ? `<button class="btn btn-sm btn-primary" onclick="showPayModal(${f.payment_id}, ${bal}, '${esc(f.student_name)}')">Record Payment</button>`
                        : `<span class="muted" style="font-size:12px">${esc(f.payment_date || "")}</span>`
                    }
                  </td>
                </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  }
}

function setAllocTab(tab) {
  state.allocTab = tab;
  renderAllocationsAndFees();
}

async function showAllocateModal(preselectedStudentId = null) {
  const [studentsRes, roomsRes] = await Promise.all([
    api("/api/students"),
    api("/api/rooms?status=Available"),
  ]);
  const unassigned = studentsRes.students.filter((s) => s.residency_status === "Unassigned");

  if (unassigned.length === 0) {
    toast("All students already have active room allocations.", "error");
    return;
  }
  if (roomsRes.rooms.length === 0) {
    toast("No available beds right now.", "error");
    return;
  }

  openModal(
    "Allocate Room (Atomic SQL Transaction)",
    `<p class="muted" style="margin-bottom:14px;">
       Database triggers automatically verify <strong>block gender policy</strong>, <strong>room capacity</strong>, and sync <code>occupied_beds</code>.
     </p>
     <form id="allocateForm" class="form-grid">
      <div class="form-field full"><label>Student (Unassigned)</label>
        <select name="student_id" required>
          ${unassigned
            .map(
              (s) => `<option value="${s.student_id}" ${s.student_id === preselectedStudentId ? "selected" : ""}>${esc(s.roll_number)} · ${esc(s.full_name)} (${esc(s.gender)})</option>`
            )
            .join("")}
        </select>
      </div>
      <div class="form-field full"><label>Available Room</label>
        <select name="room_id" required>
          ${roomsRes.rooms
            .map(
              (r) => `<option value="${r.room_id}">${esc(r.block_code)}-${esc(r.room_number)} (${esc(r.gender_type)}) · ${r.free_beds} bed(s) free · ${inr(r.monthly_rent)}/mo</option>`
            )
            .join("")}
        </select>
      </div>
      <div class="form-field"><label>Academic Term</label><input name="academic_term" value="2026-Sem1" required /></div>
      <div class="form-field"><label>Initial Billing Month</label><input name="billing_month" value="2026-12" required /></div>
      <div class="form-actions full">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Confirm Allocation</button>
      </div>
    </form>`
  );

  document.getElementById("allocateForm").onsubmit = async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      const res = await api("/api/allocations", { method: "POST", body: JSON.stringify(payload) });
      closeModal();
      toast(res.message);
      loadActiveView();
    } catch (err) {
      toast(err.message, "error");
    }
  };
}

async function vacateAllocation(allocId) {
  try {
    const res = await api(`/api/allocations/${allocId}/vacate`, { method: "POST", body: "{}" });
    toast(res.message);
    renderAllocationsAndFees();
  } catch (err) {
    toast(err.message, "error");
  }
}

function showPayModal(paymentId, balance, studentName) {
  openModal(
    `Record Fee Payment · ${studentName}`,
    `<form id="payForm" class="form-grid">
      <div class="form-field"><label>Amount (Max ${inr(balance)})</label>
        <input type="number" name="amount" value="${balance}" max="${balance}" min="1" step="0.01" required />
      </div>
      <div class="form-field"><label>Payment Method</label>
        <select name="payment_method"><option>UPI</option><option>NetBanking</option><option>Card</option><option>Cash</option></select>
      </div>
      <div class="form-actions full">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Record Payment</button>
      </div>
    </form>`
  );

  document.getElementById("payForm").onsubmit = async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      const res = await api(`/api/fees/${paymentId}/pay`, { method: "POST", body: JSON.stringify(payload) });
      closeModal();
      toast(res.message);
      renderAllocationsAndFees();
    } catch (err) {
      toast(err.message, "error");
    }
  };
}

function showGenerateFeesModal() {
  openModal(
    "Generate Monthly Invoices",
    `<form id="genFeeForm" class="form-grid">
      <div class="form-field full"><label>Billing Month (YYYY-MM)</label>
        <input name="billing_month" value="2027-01" pattern="\\d{4}-\\d{2}" required />
      </div>
      <div class="form-actions full">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Generate Invoices</button>
      </div>
    </form>`
  );

  document.getElementById("genFeeForm").onsubmit = async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      const res = await api("/api/fees/generate", { method: "POST", body: JSON.stringify(payload) });
      closeModal();
      toast(res.message);
      state.allocTab = "fees";
      renderAllocationsAndFees();
    } catch (err) {
      toast(err.message, "error");
    }
  };
}

// ------------------------------------------------------------------
// 5. Complaints
// ------------------------------------------------------------------
async function renderComplaints() {
  const { complaints } = await api("/api/complaints");
  const el = document.getElementById("view-complaints");
  el.innerHTML = `
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th><th>Resident</th><th>Room</th><th>Category</th>
              <th>Priority</th><th>Description</th><th>Status</th><th>Update</th>
            </tr>
          </thead>
          <tbody>
            ${complaints
              .map(
                (c) => `
              <tr>
                <td class="mono">#${c.complaint_id}</td>
                <td><strong>${esc(c.student_name)}</strong></td>
                <td class="mono">${esc(c.block_code)}-${esc(c.room_number)}</td>
                <td>${esc(c.category)}</td>
                <td>${statusBadge(c.priority)}</td>
                <td style="max-width:300px">
                  ${esc(c.description)}
                  ${c.resolved_at ? `<div class="muted" style="font-size:11.5px">Resolved: ${esc(c.resolved_at)}</div>` : ""}
                </td>
                <td>${statusBadge(c.status)}</td>
                <td>
                  ${
                    isStaff()
                      ? `<select onchange="updateComplaintStatus(${c.complaint_id}, this.value)">
                          ${["Open", "In Progress", "Resolved"]
                            .map((st) => `<option ${st === c.status ? "selected" : ""}>${st}</option>`)
                            .join("")}
                        </select>`
                      : `<span class="muted" style="font-size:12px">Staff managed</span>`
                  }
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

async function updateComplaintStatus(id, status) {
  try {
    const res = await api(`/api/complaints/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    toast(res.message);
    renderComplaints();
  } catch (err) {
    toast(err.message, "error");
  }
}

async function showAddComplaintModal() {
  const { allocations } = await api("/api/allocations");
  const active = allocations.filter((a) => a.allocation_status === "Active");
  openModal(
    "Log Maintenance Complaint",
    `<form id="complaintForm" class="form-grid">
      <div class="form-field full"><label>Resident Student</label>
        <select name="student_id" required>
          ${active.map((a) => `<option value="${a.student_id}">${esc(a.student_name)} (${esc(a.block_code)}-${esc(a.room_number)})</option>`).join("")}
        </select>
      </div>
      <div class="form-field"><label>Category</label>
        <select name="category"><option>Electrical</option><option>Plumbing</option><option>Wi-Fi</option><option>Cleaning</option><option>Furniture</option><option>Other</option></select>
      </div>
      <div class="form-field"><label>Priority</label>
        <select name="priority"><option>Low</option><option selected>Medium</option><option>High</option></select>
      </div>
      <div class="form-field full"><label>Description</label>
        <textarea name="description" rows="3" placeholder="Describe the maintenance issue..." required></textarea>
      </div>
      <div class="form-actions full">
        <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Submit Complaint</button>
      </div>
    </form>`
  );

  document.getElementById("complaintForm").onsubmit = async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      await api("/api/complaints", { method: "POST", body: JSON.stringify(payload) });
      closeModal();
      toast("Complaint logged.");
      renderComplaints();
    } catch (err) {
      toast(err.message, "error");
    }
  };
}

// ------------------------------------------------------------------
// 6. SQL Lab & ER Overview
// ------------------------------------------------------------------
async function renderSqlLab() {
  const data = await api("/api/insights/queries");
  state.queriesCatalog = data.queries;
  state.dbObjects = data.db_objects;
  if (!state.selectedQueryId && data.queries.length > 0) {
    state.selectedQueryId = data.queries[0].id;
  }

  const el = document.getElementById("view-sqllab");
  el.innerHTML = `
    <div class="sql-layout" style="margin-bottom: 22px;">
      <div class="query-list">
        ${data.queries
          .map(
            (q) => `
          <button class="query-item ${q.id === state.selectedQueryId ? "active" : ""}" onclick="selectPresetQuery('${q.id}')">
            <div class="query-item-title">${esc(q.title)}</div>
            <div class="query-item-concept">${esc(q.concept)}</div>
          </button>`
          )
          .join("")}
      </div>
      <div class="card" id="sqlRunnerCard"></div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <span class="card-title">Live Schema Objects (sqlite_master)</span>
          <span class="badge badge-success">${data.db_objects.length} Objects Active</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Type</th><th>Name</th><th>Table</th></tr></thead>
            <tbody>
              ${data.db_objects
                .map(
                  (obj) => `
                <tr>
                  <td><span class="badge badge-primary">${esc(obj.type.toUpperCase())}</span></td>
                  <td class="mono">${esc(obj.name)}</td>
                  <td class="mono muted">${esc(obj.tbl_name)}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <span class="card-title">Normalized Relational Model (BCNF)</span>
          <span class="badge badge-neutral">7 Entities</span>
        </div>
        <ul style="padding-left:18px;font-size:13.5px;display:flex;flex-direction:column;gap:8px;">
          <li><strong>WARDENS (1) ⟶ HOSTEL_BLOCKS (N):</strong> Eliminates warden transitive dependencies from blocks.</li>
          <li><strong>HOSTEL_BLOCKS (1) ⟶ ROOMS (N):</strong> Composite key <span class="mono">(block_id, room_number)</span> prevents duplicate room numbers per block.</li>
          <li><strong>STUDENTS (1) ⟷ ALLOCATIONS (N) ⟷ ROOMS (1):</strong> Partial unique index guarantees max 1 active room per student while retaining history.</li>
          <li><strong>ALLOCATIONS (1) ⟶ FEE_PAYMENTS (N):</strong> Tracks monthly billing via <span class="mono">(allocation_id, billing_month)</span>.</li>
          <li><strong>STUDENTS & ROOMS ⟶ COMPLAINTS (N):</strong> Trigger auto-populates <span class="mono">resolved_at</span> when marked Resolved.</li>
        </ul>
      </div>
    </div>
  `;

  await runSelectedPresetQuery();
}

function selectPresetQuery(queryId) {
  state.selectedQueryId = queryId;
  document.querySelectorAll(".query-item").forEach((btn, idx) => {
    btn.classList.toggle("active", state.queriesCatalog[idx].id === queryId);
  });
  runSelectedPresetQuery();
}

async function runSelectedPresetQuery() {
  const card = document.getElementById("sqlRunnerCard");
  if (!card || !state.selectedQueryId) return;
  const res = await api("/api/insights/run", {
    method: "POST",
    body: JSON.stringify({ query_id: state.selectedQueryId }),
  });

  card.innerHTML = `
    <div class="card-header" style="margin-bottom:8px;">
      <div>
        <div class="card-title">${esc(res.query.title)}</div>
        <div class="muted" style="font-size:13px">${esc(res.query.description)}</div>
      </div>
      <span class="badge badge-success">${res.row_count} rows · ${res.elapsed_ms} ms</span>
    </div>
    <div class="sql-code">${esc(res.query.sql)}</div>
    <div class="table-wrap">
      <table>
        <thead><tr>${res.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
        <tbody>
          ${res.rows
            .map((r) => `<tr>${r.map((cell) => `<td>${esc(cell ?? "—")}</td>`).join("")}</tr>`)
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

// ------------------------------------------------------------------
// Authentication & Boot
// ------------------------------------------------------------------
function fillDemoLogin(username, password) {
  document.getElementById("loginUsername").value = username;
  document.getElementById("loginPassword").value = password;
  document.getElementById("loginError").classList.add("hidden");
}

function showLogin() {
  document.getElementById("loginScreen").classList.remove("hidden");
  document.getElementById("appShell").classList.add("hidden");
}

function clearSessionAndShowLogin() {
  state.token = "";
  state.user = null;
  localStorage.removeItem("dormiq_token");
  showLogin();
}

function enterApp(user) {
  state.user = user;
  document.getElementById("userFullName").textContent = user.full_name;
  document.getElementById("userRoleBadge").textContent = `${user.role} · @${user.username}`;
  document.getElementById("userAvatar").textContent = (user.full_name || "U")[0].toUpperCase();
  document.getElementById("resetDbBtn").classList.toggle("hidden", !isStaff());

  document.getElementById("loginScreen").classList.add("hidden");
  document.getElementById("appShell").classList.remove("hidden");
  switchView("dashboard");
}

document.getElementById("loginForm").onsubmit = async (e) => {
  e.preventDefault();
  const errBox = document.getElementById("loginError");
  errBox.classList.add("hidden");
  const username = document.getElementById("loginUsername").value.trim();
  const password = document.getElementById("loginPassword").value;

  try {
    const res = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    state.token = res.token;
    localStorage.setItem("dormiq_token", res.token);
    toast(`Welcome, ${res.user.full_name}!`);
    enterApp(res.user);
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove("hidden");
  }
};

document.getElementById("logoutBtn").onclick = async () => {
  try {
    await api("/api/auth/logout", { method: "POST", body: "{}" });
  } catch {
    // Ignore errors during logout
  }
  clearSessionAndShowLogin();
  toast("Signed out.");
};

document.getElementById("navList").addEventListener("click", (e) => {
  const btn = e.target.closest(".nav-item");
  if (btn) switchView(btn.dataset.view);
});

document.getElementById("modalCloseBtn").onclick = closeModal;
document.getElementById("modalBackdrop").addEventListener("click", (e) => {
  if (e.target.id === "modalBackdrop") closeModal();
});

document.getElementById("resetDbBtn").onclick = async () => {
  try {
    const res = await api("/api/reset-db", { method: "POST", body: "{}" });
    toast(res.message);
    clearSessionAndShowLogin();
  } catch (err) {
    toast(err.message, "error");
  }
};

async function initApp() {
  if (!state.token) {
    showLogin();
    return;
  }
  try {
    const { user } = await api("/api/auth/me");
    enterApp(user);
  } catch {
    clearSessionAndShowLogin();
  }
}

initApp();
