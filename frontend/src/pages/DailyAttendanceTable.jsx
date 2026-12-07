import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
  Clock, 
  MapPin, 
  Building2, 
  Home, 
  CheckCircle2, 
  CheckCircle,
  Laptop,
  Filter,
  BarChart2,
  X,
  Activity,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ChevronDown,
  Users,
  MinusCircle,
  Check,
  UserCheck,
  Loader2
} from 'lucide-react';
import { api } from '../services/api';
import { formatDateDisplay } from '../utils/dateFormat';
import DateDayPicker from '../components/DateDayPicker';

const STATUS_OPTIONS = [
  { id: 'Office', label: 'Office (Present)', icon: Building2 },
  { id: 'All', label: 'All Statuses', icon: Users },
  { id: 'WFH', label: 'Remote (WFH)', icon: Home },
  { id: 'Half Day', label: 'Half Day', icon: Clock },
  { id: 'Absent', label: 'Absent', icon: MinusCircle },
  { id: 'Present', label: 'All Working (Office + WFH)', icon: UserCheck },
];

export default function DailyAttendanceTable({ 
  dailyRecords = [], 
  selectedDate, 
  availableDates = [], 
  onDateChange, 
  onSelectTab 
}) {
  const [records, setRecords] = useState(() => Array.isArray(dailyRecords) ? dailyRecords : (dailyRecords?.records || []));
  const [totalRecords, setTotalRecords] = useState(() => dailyRecords?.total || (Array.isArray(dailyRecords) ? dailyRecords.length : 0));
  const [totalPages, setTotalPages] = useState(() => dailyRecords?.total_pages || Math.max(1, Math.ceil(totalRecords / 50)));
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize] = useState(50); // Exactly 50 users per page as requested
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('Office'); // Default to Office (Present)
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const statusDropdownRef = useRef(null);
  const [loading, setLoading] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState(null);

  // Close status dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(e.target)) {
        setIsStatusOpen(false);
      }
    };
    if (isStatusOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isStatusOpen]);

  // Sync prop changes from parent initially
  useEffect(() => {
    if (dailyRecords) {
      if (Array.isArray(dailyRecords)) {
        setRecords(dailyRecords);
        setTotalRecords(dailyRecords.length);
        setTotalPages(Math.max(1, Math.ceil(dailyRecords.length / 50)));
      } else if (dailyRecords.records) {
        setRecords(dailyRecords.records);
        setTotalRecords(dailyRecords.total || dailyRecords.records.length);
        setTotalPages(dailyRecords.total_pages || Math.max(1, Math.ceil((dailyRecords.total || dailyRecords.records.length) / 50)));
      }
    }
  }, [dailyRecords]);

  // Server-side debounced page & search fetch (50 users per page)
  const isInitialMount = useRef(true);
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      fetchDailyData(1, searchTerm, statusFilter);
      return;
    }

    let isCancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.getDailyAttendance(selectedDate, currentPage, pageSize, searchTerm, statusFilter);
        if (!isCancelled) {
          if (res && res.records) {
            setRecords(res.records);
            setTotalRecords(res.total ?? res.records.length);
            setTotalPages(res.total_pages ?? Math.max(1, Math.ceil((res.total ?? res.records.length) / pageSize)));
          } else if (Array.isArray(res)) {
            setRecords(res);
            setTotalRecords(res.length);
            setTotalPages(Math.max(1, Math.ceil(res.length / pageSize)));
          }
        }
      } catch (err) {
        console.error('Failed to fetch daily attendance logs', err);
      } finally {
        if (!isCancelled) setLoading(false);
      }
    }, 250);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [selectedDate, currentPage, searchTerm, statusFilter]);

  const fetchDailyData = async (pageToFetch, searchToFetch, statusToFetch) => {
    setLoading(true);
    try {
      const activeStatus = statusToFetch !== undefined ? statusToFetch : statusFilter;
      const res = await api.getDailyAttendance(selectedDate, pageToFetch, pageSize, searchToFetch, activeStatus);
      if (res && res.records) {
        setRecords(res.records);
        setTotalRecords(res.total ?? res.records.length);
        setTotalPages(res.total_pages ?? Math.max(1, Math.ceil((res.total ?? res.records.length) / pageSize)));
      } else if (Array.isArray(res)) {
        setRecords(res);
        setTotalRecords(res.length);
        setTotalPages(Math.max(1, Math.ceil(res.length / pageSize)));
      }
    } catch (err) {
      console.error('Failed to load daily attendance', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSearchChange = (e) => {
    setSearchTerm(e.target.value);
    setCurrentPage(1); // Reset to page 1 on search
  };

  const handleClearSearch = () => {
    setSearchTerm('');
    setCurrentPage(1);
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedEmployee(null);
    };
    if (selectedEmployee) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedEmployee]);

  const getHourlyBreakdown = (empRecord) => {
    if (!empRecord || !empRecord.total_hours || empRecord.total_hours === 0) {
      return [
        { hour: "09:00", active: 0 },
        { hour: "10:00", active: 0 },
        { hour: "11:00", active: 0 },
        { hour: "12:00", active: 0 },
        { hour: "13:00", active: 0 },
        { hour: "14:00", active: 0 },
        { hour: "15:00", active: 0 },
        { hour: "16:00", active: 0 },
        { hour: "17:00", active: 0 }
      ];
    }
    const hrs = empRecord.total_hours;
    const activePct = Math.min(0.95, Math.max(0.2, (hrs / 9) * 0.9));
    return [
      { hour: "09:00", active: Math.round(50 * activePct) },
      { hour: "10:00", active: Math.round(55 * activePct) },
      { hour: "11:00", active: Math.round(55 * activePct) },
      { hour: "12:00", active: Math.round(45 * activePct) },
      { hour: "13:00", active: Math.round(20 * activePct) },
      { hour: "14:00", active: Math.round(50 * activePct) },
      { hour: "15:00", active: Math.round(55 * activePct) },
      { hour: "16:00", active: Math.round(50 * activePct) },
      { hour: "17:00", active: Math.round(40 * activePct) }
    ];
  };

  const filteredRecords = records;

  const getStatusBadge = (status) => {
    switch (status) {
      case 'Present':
      case 'Present (Overtime)':
        return <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">Present</span>;
      case 'Present (Active)':
        return <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">Present (Active)</span>;
      case 'WFH':
      case 'Work From Home':
        return <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-200">WFH</span>;
      case 'WFH (Active)':
        return <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-200">WFH (Active)</span>;
      case 'Half Day':
      case 'Half-Day':
        return <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-orange-100 text-orange-800 border border-orange-200">Half Day</span>;
      case 'Absent':
        return <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200">Absent</span>;
      case 'Weekend':
        return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-500 border border-slate-200">Weekend</span>;
      case 'Awaiting Sign-In':
        return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">Awaiting Sign-In</span>;
      case 'Upcoming':
        return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-400 border border-slate-200">Upcoming</span>;
      case 'Late':
        return <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">Late Arrival</span>;
      default:
        return <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700">{status}</span>;
    }
  };

  return (
    <div className="space-y-4 mb-6">
      {/* Main Table Card — attendance only; device compliance lives on Device Compliance tab */}
      <div className="bg-white/90 backdrop-blur-xs rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        
        {/* Table Header: Controls, Search, Date Picker */}
        <div className="p-3.5 border-b border-slate-200/80 bg-slate-50/60 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                Daily Attendance & Punch Roster ({formatDateDisplay(selectedDate)})
              </h3>
              {loading && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
              )}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Automated Punch-In (earliest sign-in) derived from Intune telemetry • Showing 50 users per page
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            
            {/* Integrated Search by Employee Name */}
            <div className="relative min-w-[220px]">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search by employee name..."
                value={searchTerm}
                onChange={handleSearchChange}
                className="w-full bg-white border border-slate-200/90 rounded-xl pl-8 pr-7 py-1.5 text-xs text-slate-800 font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 shadow-2xs placeholder:text-slate-400"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Date Selector */}
            <DateDayPicker
              selectedDate={selectedDate}
              availableDates={availableDates}
              onDateChange={onDateChange}
              title="Select day in this month"
            />
          </div>
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100/80 border-b border-slate-200/90 text-slate-700 font-bold uppercase text-[10px] tracking-wider whitespace-nowrap">
                <th className="py-3 px-3.5 whitespace-nowrap">Employee</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Punch-In (First Login)</th>
                
                {/* Attendance Status Column with Enterprise Dropdown Filter */}
                <th className="py-2 px-3.5 whitespace-nowrap">
                  <div className="relative inline-block" ref={statusDropdownRef}>
                    <button
                      type="button"
                      onClick={() => setIsStatusOpen(prev => !prev)}
                      className={`inline-flex items-center space-x-1.5 text-xs rounded-xl border px-2.5 py-1 transition-all cursor-pointer font-bold shadow-2xs select-none ${
                        isStatusOpen
                          ? 'border-emerald-500 ring-2 ring-emerald-500/20 bg-white text-emerald-950'
                          : statusFilter === 'Office'
                          ? 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100/70'
                          : statusFilter === 'WFH'
                          ? 'bg-blue-50 text-blue-900 border-blue-300 hover:bg-blue-100/70'
                          : statusFilter === 'Half Day'
                          ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100/70'
                          : statusFilter === 'Absent'
                          ? 'bg-rose-50 text-rose-900 border-rose-300 hover:bg-rose-100/70'
                          : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                      }`}
                      title="Filter Attendance Status"
                    >
                      {(() => {
                        const activeOpt = STATUS_OPTIONS.find(o => o.id === statusFilter) || STATUS_OPTIONS[0];
                        const Icon = activeOpt.icon;
                        return (
                          <>
                            <Icon className={`w-3.5 h-3.5 shrink-0 ${
                              statusFilter === 'Office' ? 'text-emerald-700' :
                              statusFilter === 'WFH' ? 'text-blue-700' :
                              statusFilter === 'Half Day' ? 'text-amber-700' :
                              statusFilter === 'Absent' ? 'text-rose-700' : 'text-slate-600'
                            }`} />
                            <span className="font-extrabold">{activeOpt.label}</span>
                            <ChevronDown className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform duration-150 ${
                              isStatusOpen ? 'rotate-180 text-emerald-600' : ''
                            }`} />
                          </>
                        );
                      })()}
                    </button>

                    {/* Custom Dropdown Menu */}
                    {isStatusOpen && (
                      <div 
                        className="absolute left-0 top-full mt-1.5 w-56 bg-white rounded-2xl shadow-xl border border-slate-200/90 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150 font-normal normal-case"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          Filter Attendance Status
                        </div>
                        {STATUS_OPTIONS.map(opt => {
                          const isSelected = statusFilter === opt.id;
                          const OptionIcon = opt.icon;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setStatusFilter(opt.id);
                                setCurrentPage(1);
                                setIsStatusOpen(false);
                              }}
                              className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors cursor-pointer ${
                                isSelected 
                                  ? 'bg-emerald-50 text-emerald-900 font-extrabold' 
                                  : 'text-slate-700 hover:bg-slate-50 font-medium'
                              }`}
                            >
                              <div className="flex items-center space-x-2">
                                <OptionIcon className={`w-3.5 h-3.5 shrink-0 ${
                                  isSelected ? 'text-emerald-600' : 'text-slate-500'
                                }`} />
                                <span>{opt.label}</span>
                              </div>
                              {isSelected && (
                                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </th>
                <th className="py-3 px-3.5 whitespace-nowrap">Work Mode &amp; Location</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white/70">
              {filteredRecords.length > 0 ? (
                filteredRecords.map(rec => {
                  return (
                    <tr 
                      key={rec.employee_id} 
                      className="transition-colors whitespace-nowrap hover:bg-emerald-50/20"
                    >
                      {/* Employee Info */}
                      <td 
                        onClick={() => setSelectedEmployee(rec)}
                        className="py-3 px-3.5 whitespace-nowrap cursor-pointer group hover:bg-emerald-50/50 transition-colors"
                        title="Click to view telemetry activity heatstrip"
                      >
                        <div className="flex items-center space-x-2.5">
                          <div className="w-7 h-7 rounded-full font-extrabold text-[11px] flex items-center justify-center shrink-0 border transition-transform group-hover:scale-105 shadow-2xs bg-emerald-100 text-emerald-800 border-emerald-200">
                            {rec.employee_name.split(' ').map(n => n[0]).join('')}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 group-hover:text-emerald-700 transition-colors text-xs flex items-center space-x-1.5 whitespace-nowrap">
                              <span className="underline decoration-slate-300 group-hover:decoration-emerald-500 underline-offset-2">{rec.employee_name}</span>
                            </div>
                            <div className="text-[10px] text-slate-400 group-hover:text-slate-600 transition-colors whitespace-nowrap">
                              {rec.department}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Punch-In (First Login) */}
                      <td className="py-3 px-3.5 font-semibold text-slate-800 whitespace-nowrap">
                        {rec.punch_in ? (
                          <div className="flex items-center space-x-1.5 whitespace-nowrap">
                            <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span className="font-mono text-xs">{rec.punch_in}</span>
                            {rec.anomalies && rec.anomalies.some(a => a.toLowerCase().includes('late')) && (
                              <span className="text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300 px-1.5 py-0.2 rounded" title="First sign-in after shift grace period">
                                Late
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 font-medium">—</span>
                        )}
                      </td>

                      {/* Attendance Status */}
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        {getStatusBadge(rec.status)}
                      </td>

                      {/* Work Mode & Location + office/remote hours */}
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        {rec.work_mode === 'Office' ? (
                          <div className="space-y-0.5">
                            <div className="flex items-center space-x-1.5 text-slate-700 whitespace-nowrap">
                              <Building2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span className="font-semibold text-xs whitespace-nowrap">Office ({rec.primary_location})</span>
                            </div>
                            {!rec.is_ongoing && (Number(rec.office_hours) > 0 || Number(rec.remote_hours) > 0) && (
                              <div className="text-[10px] font-bold text-slate-500 pl-5">
                                <span className="text-emerald-700">{Number(rec.office_hours || 0).toFixed(1)}h office</span>
                                <span className="mx-1 text-slate-300">·</span>
                                <span className="text-blue-700">{Number(rec.remote_hours || 0).toFixed(1)}h remote</span>
                              </div>
                            )}
                          </div>
                        ) : rec.work_mode === 'WFH' ? (
                          <div className="space-y-0.5">
                            <div className="flex items-center space-x-1.5 text-blue-700 whitespace-nowrap">
                              <Home className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              <span className="font-semibold text-xs whitespace-nowrap">Remote ({rec.primary_location})</span>
                            </div>
                            {!rec.is_ongoing && (Number(rec.office_hours) > 0 || Number(rec.remote_hours) > 0) && (
                              <div className="text-[10px] font-bold text-slate-500 pl-5">
                                <span className="text-emerald-700">{Number(rec.office_hours || 0).toFixed(1)}h office</span>
                                <span className="mx-1 text-slate-300">·</span>
                                <span className="text-blue-700">{Number(rec.remote_hours || 0).toFixed(1)}h remote</span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 font-medium">—</span>
                        )}
                      </td>

                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-slate-400">
                    {loading ? (
                      <div className="flex items-center justify-center space-x-2">
                        <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
                        <span className="text-xs font-semibold text-slate-600">Loading daily attendance records...</span>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-slate-500">
                          {searchTerm
                            ? `No employees matching "${searchTerm}" with status "${statusFilter}" on ${formatDateDisplay(selectedDate)}.`
                            : `No attendance records found with status "${statusFilter}" on ${formatDateDisplay(selectedDate)}.`}
                        </p>
                        <div className="flex items-center justify-center gap-2">
                          {searchTerm && (
                            <button
                              type="button"
                              onClick={handleClearSearch}
                              className="px-3 py-1 rounded-lg text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                            >
                              Clear Search Filter
                            </button>
                          )}
                          {statusFilter !== 'All' && (
                            <button
                              type="button"
                              onClick={() => {
                                setStatusFilter('All');
                                setCurrentPage(1);
                              }}
                              className="px-3 py-1 rounded-lg text-xs font-bold text-slate-700 bg-slate-100 border border-slate-200 hover:bg-slate-200 cursor-pointer"
                            >
                              Show All Statuses
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Server-Side Pagination Bar (50 users per page) */}
        <div className="p-3.5 border-t border-slate-200/80 bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex items-center space-x-2">
            <span className="font-semibold text-slate-700">
              Showing {totalRecords === 0 ? 0 : (currentPage - 1) * pageSize + 1} to {Math.min(currentPage * pageSize, totalRecords)} of {totalRecords} employees
            </span>
            <span className="text-[11px] text-slate-400 bg-slate-200/60 px-2 py-0.5 rounded-md font-mono">
              50 per page
            </span>
          </div>

          <div className="flex items-center space-x-1.5 self-center sm:self-auto flex-wrap gap-y-2 justify-center">
            {totalPages > 1 && (
              <div className="flex items-center space-x-1.5 mr-1 pr-2 border-r border-slate-200">
                <span className="text-[11px] text-slate-400 font-medium">Go to:</span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, totalPages)}
                  placeholder={String(currentPage)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      const pageVal = parseInt(e.target.value, 10);
                      if (!isNaN(pageVal) && pageVal >= 1 && pageVal <= totalPages) {
                        setCurrentPage(pageVal);
                        e.target.value = '';
                      }
                    }
                  }}
                  className="w-12 px-1.5 py-0.5 text-xs text-center border border-slate-200 rounded-lg bg-white font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
                <span className="text-[11px] text-slate-400">/ {Math.max(1, totalPages)}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setCurrentPage(1)}
              disabled={currentPage === 1 || loading}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 transition-colors shadow-2xs"
              title="First Page"
            >
              <ChevronsLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage === 1 || loading}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 transition-colors shadow-2xs"
              title="Previous Page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {/* Sliding window of 3 page pills */}
            <div className="flex items-center space-x-1 px-0.5">
              {(() => {
                const tp = Math.max(1, totalPages);
                const start = tp <= 3 ? 1 : Math.max(1, Math.min(currentPage - 1, tp - 2));
                const pages = tp <= 3
                  ? Array.from({ length: tp }, (_, i) => i + 1)
                  : [start, start + 1, start + 2];
                return pages.map((p) => {
                  const isSelected = p === currentPage;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setCurrentPage(p)}
                      disabled={loading}
                      className={`min-w-[28px] h-7 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
                        isSelected
                          ? 'bg-emerald-600 text-white shadow-xs border border-emerald-600'
                          : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200 shadow-2xs'
                      }`}
                    >
                      {p}
                    </button>
                  );
                });
              })()}
            </div>

            <button
              type="button"
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages || loading}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 transition-colors shadow-2xs"
              title="Next Page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setCurrentPage(totalPages)}
              disabled={currentPage >= totalPages || loading}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 transition-colors shadow-2xs"
              title="Last Page"
            >
              <ChevronsRight className="w-4 h-4" />
            </button>
          </div>
        </div>

      </div>

      {/* Hourly Activity Heatstrip Pop-Up Modal */}
      {selectedEmployee && createPortal(
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 overflow-y-auto animate-in fade-in duration-150"
          onClick={() => setSelectedEmployee(null)}
        >
          <div 
            className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Top Header */}
            <div className="bg-[#192b1e] text-white p-4 flex items-center justify-between border-b-2 border-emerald-500 shrink-0">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-900/80 border border-emerald-500/40 text-emerald-300 font-bold flex items-center justify-center text-xs shadow-inner shrink-0">
                  {selectedEmployee.employee_name.split(' ').map(n => n[0]).join('')}
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <Activity size={13} className="text-emerald-400" />
                    <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">
                      Endpoint Activity Telemetry
                    </span>
                  </div>
                  <h3 className="text-base font-extrabold text-white leading-tight mt-0.5">
                    {selectedEmployee.employee_name}
                  </h3>
                  <p className="text-[11px] text-slate-300 font-medium">
                    {selectedEmployee.department}
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setSelectedEmployee(null)}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition-colors"
                title="Close (Esc)"
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 space-y-3.5">
              
              {/* Quick Summary Strip */}
              <div className="grid grid-cols-2 gap-2 text-center text-xs">
                <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/80">
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider block">First Punch In</span>
                    {selectedEmployee.anomalies && selectedEmployee.anomalies.some(a => a.toLowerCase().includes('late')) && (
                      <span className="text-[9px] font-black bg-amber-100 text-amber-900 border border-amber-300 px-1 py-0.2 rounded">
                        Late
                      </span>
                    )}
                  </div>
                  <span className="font-mono font-bold text-slate-800 text-xs block mt-0.5">
                    {selectedEmployee.punch_in ? selectedEmployee.punch_in : 'No Sign-In'}
                  </span>
                </div>
                <div className="bg-emerald-50/70 p-2.5 rounded-xl border border-emerald-200/80">
                  <span className="text-[9px] text-emerald-700 font-bold uppercase tracking-wider block">Status</span>
                  <span className="font-black text-emerald-800 text-xs block mt-0.5">
                    {selectedEmployee.status} ({selectedEmployee.work_mode})
                  </span>
                </div>
              </div>

              {/* Late Arrival Notice inside Modal if applicable */}
              {selectedEmployee.anomalies && selectedEmployee.anomalies.some(a => a.toLowerCase().includes('late')) && (
                <div className="p-2.5 px-3 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between text-xs text-amber-900">
                  <span className="font-semibold text-[11px]">
                    Late Arrival: Checked in after shift grace window ({selectedEmployee.punch_in})
                  </span>
                  <span className="font-bold text-[10px] bg-amber-200/80 text-amber-950 px-2 py-0.5 rounded">
                    Late
                  </span>
                </div>
              )}

              {/* Hourly Activity Heatstrip — hidden for now (keep code for later restore)
              <div className="bg-slate-50/90 rounded-2xl p-4 border border-slate-200/90 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800 flex items-center gap-1.5">
                    <BarChart2 size={15} className="text-emerald-600" />
                    Hourly Activity Heatstrip (Intune / Defender Telemetry)
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono">09:00 AM – 06:00 PM</span>
                </div>

                <div className="grid grid-cols-9 gap-1.5 pt-1">
                  {getHourlyBreakdown(selectedEmployee).map((h, i) => {
                    const isZeroActive = h.active === 0;
                    const isLowActive = h.active > 0 && h.active < 20;

                    return (
                      <div key={i} className="text-center group relative">
                        <div className="text-[9px] font-mono text-slate-400 mb-1">{h.hour}</div>
                        <div className="h-12 w-full rounded-md bg-slate-200/80 overflow-hidden flex flex-col justify-end p-0.5 shadow-2xs">
                          <div 
                            style={{ height: `${(h.active / 60) * 100}%` }}
                            className={`w-full rounded-sm transition-all ${
                              isZeroActive 
                                ? 'h-0' 
                                : isLowActive 
                                ? 'bg-amber-400' 
                                : 'bg-emerald-500'
                            }`}
                          />
                        </div>
                        <div className="text-[9px] font-bold text-slate-700 mt-1">
                          {h.active}m
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between pt-2 text-[10px] text-slate-600 border-t border-slate-200/60 font-medium">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" /> Active Focus
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0" /> Partial / Intermittent
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" /> Zero Input (Ghost Gap)
                  </span>
                </div>
              </div>
              */}

              {/* Primary IP + per-pulse Intune IPs */}
              <div className="bg-white rounded-2xl p-3.5 border border-slate-200/90 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800">IP Telemetry</span>
                  <div className="flex items-center gap-1.5">
                    {selectedEmployee.office_ip_anchored && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-emerald-50 text-emerald-800 border border-emerald-200">
                        Office Anchored
                      </span>
                    )}
                    <code className="font-mono text-[10px] text-slate-600 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                      {selectedEmployee.primary_ip || '—'}
                    </code>
                  </div>
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1">
                  {(Array.isArray(selectedEmployee.swipes) ? selectedEmployee.swipes : []).length > 0 ? (
                    selectedEmployee.swipes.map((s, idx) => {
                      const swipe = typeof s === 'object' ? s : { time: s, ip: selectedEmployee.primary_ip };
                      return (
                        <div key={idx} className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-100 text-[11px]">
                          <span className="font-mono font-semibold text-slate-800">{swipe.time || '—'}</span>
                          <span className="text-slate-400 truncate max-w-[100px] px-2">{swipe.app || ''}</span>
                          <code className="font-mono text-slate-600">{swipe.ip || '—'}</code>
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-black border ${
                            swipe.is_office
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}>
                            {swipe.is_office ? (swipe.location || 'Office') : 'Remote'}
                          </span>
                        </div>
                      );
                    })
                  ) : (
                    <div className="text-center text-[11px] text-slate-400 py-2">No per-pulse IP data for this day yet.</div>
                  )}
                </div>
              </div>

            </div>

            {/* Modal Footer */}
            <div className="p-3 bg-slate-50 border-t border-slate-200/80 flex items-center justify-end px-4">
              <button
                type="button"
                onClick={() => setSelectedEmployee(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
              >
                Close
              </button>
            </div>

          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
