import React, { useState, useEffect, useMemo } from 'react';
import { 
  Clock, 
  Calendar, 
  CheckCircle2, 
  Building, 
  Home
} from 'lucide-react';
import { api } from '../services/api';
import { formatDateDisplay } from '../utils/dateFormat';

function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function EmployeePortal({ currentUser, selectedDate }) {
  const [personalData, setPersonalData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const todayStr = getTodayStr();

  const loadPersonalData = async () => {
    setLoading(true);
    try {
      const identifier = currentUser?.employee_id || currentUser?.email;
      if (!identifier) {
        setPersonalData(null);
        return;
      }
      const data = await api.getPersonalAttendance(identifier, selectedDate);
      setPersonalData(data);
    } catch (err) {
      console.error('Failed to load employee personal attendance', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPersonalData();
  }, [currentUser, selectedDate]);

  const {
    employee,
    today_record,
    monthly_records = [],
    total_days = 0,
    present_days = 0,
    late_days = 0,
    half_days = 0,
    wfh_days = 0,
    total_hours = 0,
    avg_hours = 0,
    punctuality_pct = 0
  } = personalData || {};

  const monthLabel = useMemo(() => {
    try {
      const d = new Date(`${selectedDate || todayStr}T00:00:00`);
      return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    } catch {
      return selectedDate || todayStr;
    }
  }, [selectedDate, todayStr]);

  const isWeekendOrOff = (record) => {
    const st = String(record.status || '').toLowerCase();
    if (st.includes('weekend') || st.includes('holiday') || st === 'wo' || st.includes('week off')) {
      return true;
    }
    try {
      return new Date(`${record.date}T00:00:00`).getDay() % 6 === 0; // Sat=6, Sun=0
    } catch {
      return false;
    }
  };

  const isRecordLate = (record) => {
    // Incidental weekend / day-off pulses must never be marked Late
    if (isWeekendOrOff(record)) return false;
    if (record.status === 'Late') return true;
    return Array.isArray(record.anomalies) && record.anomalies.some(a => String(a).includes('Late check-in'));
  };

  const lateTooltip = (record) => {
    const fromAnomaly = (record.anomalies || []).find(a => String(a).includes('Late check-in'));
    if (fromAnomaly) return fromAnomaly;
    if (record.punch_in) return `Late check-in at ${record.punch_in}`;
    return 'Late check-in (after shift grace window)';
  };

  const filteredMonthly = monthly_records.filter(r => {
    if (statusFilter === 'all') return true;
    const st = (r.status || '').toLowerCase();
    if (statusFilter === 'present') {
      return st.includes('present') || st === 'late' || st.includes('half');
    }
    if (statusFilter === 'late') {
      return isRecordLate(r);
    }
    if (statusFilter === 'half-day') return st.includes('half');
    if (statusFilter === 'wfh') return r.work_mode === 'WFH' || st.startsWith('wfh');
    return true;
  });

  if (loading && !personalData) {
    return (
      <div className="flex flex-col items-center justify-center p-16 gap-3 text-slate-500">
        <div className="w-8 h-8 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin" />
        <span className="text-xs font-semibold">Loading your personal attendance records...</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 animate-in fade-in duration-200">
      
      {/* Top Banner: Employee Profile & Today's Punch-In only */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 relative overflow-hidden">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-[#203726] text-white flex items-center justify-center text-xl font-extrabold shadow-sm">
            {currentUser?.avatar || 'EM'}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-extrabold text-slate-900 m-0">
                {employee?.name || currentUser?.name}
              </h2>
              <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-200">
                Self Service
              </span>
            </div>
            <p className="text-xs font-medium text-slate-500 mt-0.5 mb-1">
              {employee?.role || currentUser?.designation} &bull; {employee?.department || currentUser?.department}
            </p>
            <div className="flex items-center gap-3 text-[11px] text-slate-400 font-medium">
              <span className="text-slate-700 font-semibold truncate max-w-[260px]">
                {employee?.email || currentUser?.email || '—'}
              </span>
              <span>&bull;</span>
              <span className="flex items-center gap-1 text-slate-600">
                <Building size={12} className="text-emerald-600" />
                {employee?.office_location || '—'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 bg-slate-50/80 border border-slate-200/90 rounded-2xl p-4 shrink-0">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">
              Today&apos;s Punch In
            </span>
            <div className="flex items-center gap-1.5">
              <Clock size={16} className="text-emerald-600" />
              <span className="text-sm font-extrabold text-slate-800">
                {today_record?.punch_in || 'Awaiting Sign-In'}
              </span>
            </div>
            <span className="text-[10px] text-slate-400 mt-1 block">
              Punch-out &amp; hours finalize at end of day
            </span>
          </div>
        </div>
      </div>

      {/* Monthly KPI Overview Cards — from real computed attendance */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Days</span>
          <div className="text-xl font-extrabold text-slate-800 mt-1">{total_days}</div>
          <span className="text-[10px] text-slate-400">{monthLabel}</span>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Days Present</span>
          <div className="text-xl font-extrabold text-emerald-700 mt-1">{present_days}</div>
          <span className="text-[10px] text-emerald-600 font-semibold">With sign-in pulses</span>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Late Days</span>
          <div className="text-xl font-extrabold text-amber-700 mt-1">{late_days}</div>
          <span className="text-[10px] text-amber-600 font-semibold">After shift + grace</span>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">WFH Days</span>
          <div className="text-xl font-extrabold text-indigo-700 mt-1">{wfh_days}</div>
          <span className="text-[10px] text-indigo-600 font-semibold">Remote IP</span>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600">Total Hours</span>
          <div className="text-xl font-extrabold text-slate-800 mt-1">{total_hours}h</div>
          <span className="text-[10px] text-slate-400">Avg {avg_hours}h / day (sealed)</span>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">Punctuality</span>
          <div className="text-xl font-extrabold text-emerald-700 mt-1">{punctuality_pct}%</div>
          <span className="text-[10px] text-emerald-600 font-semibold">On-time ratio</span>
        </div>
      </div>

      {/* Monthly Attendance Timeline */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="p-4 sm:px-6 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
          <div className="flex items-center gap-2">
            <Calendar size={17} className="text-emerald-600" />
            <h3 className="text-sm font-extrabold text-slate-800 m-0">
              Personal Attendance Matrix (Month-to-Date)
            </h3>
            <span className="text-xs text-slate-400 font-semibold">({filteredMonthly.length} entries)</span>
          </div>

          <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 text-xs">
            {['all', 'present', 'late', 'wfh'].map(status => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold capitalize transition-colors cursor-pointer ${
                  statusFilter === status 
                    ? 'bg-[#203726] text-white' 
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Day</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">First In</th>
                <th className="py-3 px-4">Last Out</th>
                <th className="py-3 px-4">Effective Hours</th>
                <th className="py-3 px-4">Location / IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {filteredMonthly.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    No attendance records for this filter.
                  </td>
                </tr>
              ) : (
                filteredMonthly.map((record) => {
                  const isOffDay = isWeekendOrOff(record);
                  const isLate = isRecordLate(record); // false on weekends / day-off
                  const st = String(record.status || '');
                  const isAbsent = st === 'Absent';
                  const isWfh = !isOffDay && (record.work_mode === 'WFH' || st.startsWith('WFH'));
                  const isHD = !isOffDay && (st === 'Half-Day' || st === 'Half Day');
                  const isPresent = !isOffDay && !isWfh && (st.includes('Present') || st === 'Late');
                  const isOngoingToday = record.date === todayStr || record.is_ongoing;

                  let mainTag = null;
                  if (isOffDay) {
                    mainTag = (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                        Week Off
                      </span>
                    );
                  } else if (isWfh) {
                    mainTag = (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                        <Home size={11} />
                        WFH
                      </span>
                    );
                  } else if (isHD) {
                    mainTag = (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-800 border border-orange-200">
                        Half-Day
                      </span>
                    );
                  } else if (isPresent) {
                    mainTag = (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                        <CheckCircle2 size={11} />
                        Present
                      </span>
                    );
                  } else if (isAbsent) {
                    mainTag = (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                        Absent
                      </span>
                    );
                  } else {
                    mainTag = (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                        {st || '—'}
                      </span>
                    );
                  }

                  return (
                    <tr 
                      key={record.date}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        record.date === selectedDate ? 'bg-emerald-50/40 font-semibold' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-mono font-bold text-slate-800">
                        {formatDateDisplay(record.date)}
                        {record.date === todayStr && (
                          <span className="ml-2 text-[9px] bg-emerald-600 text-white px-1.5 py-0.5 rounded font-sans">
                            Today
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-500">
                        {new Date(`${record.date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short' })}
                      </td>
                      <td className="py-3 px-4">
                        <div className="inline-flex items-center gap-1.5 relative">
                          {mainTag}
                          {/* Late pip — same pattern as Admin/HR matrix; never on day-off */}
                          {isLate && (
                            <span
                              className="w-2 h-2 rounded-full bg-amber-500 border border-amber-600/40 shrink-0 shadow-2xs cursor-help"
                              title={lateTooltip(record)}
                              aria-label={lateTooltip(record)}
                            />
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700">
                        {record.punch_in || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700">
                        {isOngoingToday ? '—' : (record.punch_out || '—')}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-800">
                        {isOngoingToday
                          ? '—'
                          : (record.working_hours_formatted || (record.total_hours != null ? `${record.total_hours}h` : '—'))}
                      </td>
                      <td className="py-3 px-4 text-slate-500">
                        <div className="flex items-center gap-1.5">
                          {isWfh ? (
                            <Home size={12} className="text-indigo-600 shrink-0" />
                          ) : (
                            <Building size={12} className="text-emerald-600 shrink-0" />
                          )}
                          <span className="truncate max-w-[150px]">{record.primary_location || '—'}</span>
                          {record.primary_ip && (
                            <span className="inline-flex items-center gap-1">
                              {record.office_ip_anchored && (
                                <span className="text-[9px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-1 rounded">Office</span>
                              )}
                              <code className="text-[10px] text-slate-400">({record.primary_ip})</code>
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
