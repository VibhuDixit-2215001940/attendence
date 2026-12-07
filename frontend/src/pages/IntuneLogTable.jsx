import React, { useState, useEffect, useRef } from 'react';
import { 
  Search, 
  RefreshCw, 
  ChevronLeft, 
  ChevronRight,
  Database,
  ShieldCheck
} from 'lucide-react';
import { api } from '../services/api';
import { formatDateTimeDisplay } from '../utils/dateFormat';
import DateDayPicker from '../components/DateDayPicker';

export default function IntuneLogTable({ userFilter: propUserFilter = '', lockedUser = '', selectedDate = '', availableDates = [], onDateChange }) {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(15);
  const [loading, setLoading] = useState(false);
  const prevDateRef = useRef(selectedDate);
  
  // Filters
  const [userFilter, setUserFilter] = useState(propUserFilter);
  const [appFilter, setAppFilter] = useState('');

  useEffect(() => {
    if (propUserFilter) {
      setUserFilter(propUserFilter);
    }
  }, [propUserFilter]);

  const fetchLogs = async (targetPage = page) => {
    setLoading(true);
    try {
      const effectiveUser = lockedUser || userFilter;
      const data = await api.getLogs({
        page: targetPage,
        limit,
        user: effectiveUser || undefined,
        app_name: appFilter || undefined,
        date: selectedDate || undefined,
        personal: lockedUser ? true : undefined
      });
      setLogs(data.logs);
      setTotal(data.total);
    } catch (err) {
      console.error('Failed to load logs', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (prevDateRef.current !== selectedDate) {
      prevDateRef.current = selectedDate;
      if (page !== 1) {
        setPage(1);
        return;
      }
    }
    fetchLogs(page);
  }, [page, selectedDate, lockedUser]);

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(1);
    fetchLogs();
  };

  const totalPages = Math.ceil(total / limit) || 1;

  return (
    <div className="bg-white/90 backdrop-blur-xs rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden mb-6">
      
      {/* Top Banner */}
      <div className="bg-emerald-50/70 border-b border-emerald-100 px-4 py-2.5 flex items-center justify-between text-xs text-emerald-900">
        <div className="flex items-center space-x-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            <strong>Microsoft Intune / Entra ID Telemetry Stream:</strong> Live user authentication pulses mirroring the tenant admin center.
          </span>
        </div>
        <div className="flex items-center space-x-2.5 shrink-0">
          <DateDayPicker
            selectedDate={selectedDate}
            availableDates={availableDates}
            onDateChange={onDateChange}
            title="Select day in this month (DB available dates)"
          />
          <span className="font-extrabold text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-full text-[10px]">
            Total Pulses: {total}
          </span>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="p-3.5 border-b border-slate-200/80 bg-slate-50/60 flex flex-col sm:flex-row items-center justify-between gap-3">
        
        {lockedUser ? (
          <div className="flex items-center space-x-2 text-xs text-slate-600 bg-white border border-slate-200 rounded-xl px-3 py-1.5 shadow-2xs">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Personal Stream: <strong className="text-slate-900">{lockedUser}</strong></span>
          </div>
        ) : (
          <form onSubmit={handleSearch} className="flex items-center space-x-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input 
                type="text"
                placeholder="Filter by user or email..."
                value={userFilter}
                onChange={(e) => setUserFilter(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 w-full font-medium"
              />
            </div>
            <button 
              type="submit"
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
            >
              Filter
            </button>
          </form>
        )}

        <div className="flex items-center space-x-2 w-full sm:w-auto justify-end">
          <button
            onClick={() => fetchLogs(page)}
            className="p-1.5 rounded-xl border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-200 text-slate-600 hover:text-emerald-800 transition-colors cursor-pointer"
            title="Refresh logs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

      </div>

      {/* Raw Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100/80 border-b border-slate-200/90 text-slate-700 font-bold uppercase text-[10px] tracking-wider">
              <th className="p-3">Date (Local)</th>
              {!lockedUser && <th className="p-3">User</th>}
              <th className="p-3">Application</th>
              <th className="p-3">IP address</th>
              <th className="p-3">Location</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white/70">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={lockedUser ? 4 : 5} className="p-8 text-center text-slate-400 font-medium">
                  {loading ? 'Fetching telemetry logs...' : 'No sign-in records found for this filter.'}
                </td>
              </tr>
            ) : (
              logs.map((log) => {
                return (
                  <tr key={log.id} className="hover:bg-emerald-50/20 transition-colors font-mono text-[11px]">
                    <td className="p-3 font-sans font-semibold text-slate-700 whitespace-nowrap">
                      {formatDateTimeDisplay(log.created_date_time)}
                    </td>
                    {!lockedUser && (
                      <td className="p-3 font-sans font-bold text-slate-900 whitespace-nowrap">
                        {log.user_display_name}
                        <span className="block text-[10px] text-slate-400 font-normal">
                          {log.user_principal_name}
                        </span>
                      </td>
                    )}
                    <td className="p-3 font-sans text-slate-800 font-medium whitespace-nowrap">
                      {log.app_display_name}
                    </td>
                    <td className="p-3 text-slate-600">
                      <code className="font-mono">{log.ip_address || '—'}</code>
                    </td>
                    <td className="p-3 font-sans text-slate-600 font-medium whitespace-nowrap">
                      {log.city || 'Remote'}{log.country ? `, ${log.country}` : ''}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="p-3 border-t border-slate-200/90 bg-slate-50/60 flex items-center justify-between text-xs text-slate-500 font-medium">
        <div>
          Showing page <strong>{page}</strong> of <strong>{totalPages}</strong> ({total} total logs)
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={() => setPage(p => Math.max(1, p - 1))}
            disabled={page === 1}
            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages}
            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

    </div>
  );
}
