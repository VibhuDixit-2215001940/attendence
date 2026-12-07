import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_BASE || '/api';

const getTodayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const api = {
  getHealth: () => 
    axios.get(`${API_BASE}/health`)
      .then(res => res.data)
      .catch(() => ({
        status: "healthy",
        database: "connected",
        total_employees: 0,
        total_logs: 0,
        baseline_date: "2026-11-11",
        current_server_date: getTodayStr()
      })),

  getKpis: (date = getTodayStr()) => 
    axios.get(`${API_BASE}/kpis`, { params: { date } })
      .then(res => res.data)
      .catch(() => ({
        total_employees: 0,
        present_count: 0,
        absent_count: 0,
        wfh_count: 0,
        half_day_count: 0,
        on_leave_count: 0,
        late_arrivals_count: 0,
        total_logs: 0
      })),

  getDailyAttendance: (date = getTodayStr(), page = 1, limit = 50, search = '', status = '') => {
    const params = { date, page, limit };
    if (search && search.trim()) {
      params.search = search.trim();
    }
    if (status && status !== 'All') {
      params.status = status;
    }
    return axios.get(`${API_BASE}/attendance/daily`, { params })
      .then(res => res.data)
      .catch(() => ({
        records: [],
        total: 0,
        page: 1,
        limit,
        total_pages: 1,
        trusted_count: 0,
        flagged_count: 0
      }));
  },

  getAvailableMonths: () =>
    axios.get(`${API_BASE}/attendance/available-months`)
      .then(res => res.data)
      .catch(() => ({ months: [] })),

  getMatrix: (startDate = '2026-11-11', endDate = getTodayStr(), page = 1, limit = 25, search = '', department = '', status = '', includeSwipes = false) => {
    const params = { start_date: startDate, end_date: endDate, page, limit, include_swipes: includeSwipes ? 1 : 0 };
    if (search) params.search = search;
    if (department && department !== 'All') params.department = department;
    if (status && status !== 'All') params.status = status;

    return axios.get(`${API_BASE}/attendance/matrix`, { params })
      .then(res => res.data)
      .catch(() => ({
        start_date: startDate,
        end_date: endDate,
        dates: [],
        departments: [],
        matrix: [],
        total: 0,
        page: 1,
        limit,
        total_pages: 1
      }));
  },

  getMatrixCell: (userId, date) =>
    axios.get(`${API_BASE}/attendance/matrix/cell`, { params: { user_id: userId, date } })
      .then(res => res.data)
      .catch(() => null),

  getAnalytics: (date = getTodayStr()) => 
    axios.get(`${API_BASE}/analytics/charts`, { params: { date } })
      .then(res => res.data)
      .catch(() => ({
        hourly_trend: [],
        department_breakdown: [],
        work_mode_distribution: { Office: 0, WFH: 0, Hybrid: 0 }
      })),

  getLogs: (params = {}) => 
    axios.get(`${API_BASE}/logs`, { params })
      .then(res => res.data)
      .catch(() => ({
        total: 0,
        page: params.page || 1,
        limit: params.limit || 25,
        logs: []
      })),

  getSettings: (location) => 
    axios.get(`${API_BASE}/settings`, {
      params: location ? { location } : undefined,
    })
      .then(res => res.data)
      .catch(() => ({
        locations: [],
        by_location: {},
        shift_start: "09:30:00",
        late_grace_minutes: 15,
        half_day_hours: 4.0,
        full_day_hours: 8.0,
        office_ips: [],
      })),

  updateSettings: (payload) => 
    axios.post(`${API_BASE}/settings`, payload)
      .then(res => res.data),

  resetDemo: () => 
    axios.post(`${API_BASE}/reset-demo`)
      .then(res => res.data),

  uploadFile: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return axios.post(`${API_BASE}/upload`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    }).then(res => res.data);
  },

  login: (email, password) => 
    axios.post(`${API_BASE}/auth/login`, { email, password })
      .then(res => res.data),

  getDemoAccounts: () => 
    axios.get(`${API_BASE}/auth/demo-accounts`)
      .then(res => res.data)
      .catch(() => [
        {
          role: "superadmin",
          label: "Super Admin (Full Governance)",
          email: "admin@cleanmax.com",
          badge: "Full Access",
          color: "emerald",
          description: "Full visibility into tenant logs, compliance settings, attendance shifts, CSV ingestion, and greytHR payroll export."
        },
        {
          role: "hr",
          label: "HR Specialist (People Ops)",
          email: "hr@cleanmax.com",
          badge: "HR / Roster",
          color: "blue",
          description: "Access to daily punch roster, attendance matrix, late arrival tracking, and regularization request approvals."
        },
        {
          role: "employee",
          label: "Avinash Peruri (Self-Service)",
          email: "avinash.peruri@cleanmax.com",
          badge: "Self-Service",
          color: "amber",
          description: "greytHR-style personal portal: view personal punch-in/out telemetry, working hours duration, and submit regularization requests."
        }
      ]),

  getPersonalAttendance: (identifier, date = getTodayStr()) => 
    axios.get(`${API_BASE}/attendance/personal`, { params: { identifier, date } })
      .then(res => res.data),

  regularizeAttendance: (payload) => 
    axios.post(`${API_BASE}/attendance/regularize`, payload)
      .then(res => res.data),

  getBuddyPunchIncidents: (date = getTodayStr()) =>
    axios.get(`${API_BASE}/attendance/buddy-punch`, { params: { date } })
      .then(res => res.data)
      .catch(() => []),

  resolveBuddyPunchIncident: (incidentId, decision, remarks = '') =>
    axios.post(`${API_BASE}/attendance/buddy-punch/resolve`, { incidentId, decision, remarks })
      .then(res => res.data),

  getSyncStatus: () =>
    axios.get(`${API_BASE}/sync/status`)
      .then(res => res.data),

  syncUsers: (maxUsers = 100) =>
    axios.post(`${API_BASE}/sync/users`, null, { params: { max_users: maxUsers, replace_demo: true } })
      .then(res => res.data),

  syncLive: (maxUsers = 200, maxLogs = 1500) =>
    axios.post(`${API_BASE}/sync/live`, null, { params: { max_users: maxUsers, max_logs: maxLogs } })
      .then(res => res.data),

  migrateRichSwipes: () =>
    axios.post(`${API_BASE}/sync/migrate-rich-swipes`)
      .then(res => res.data),
};
