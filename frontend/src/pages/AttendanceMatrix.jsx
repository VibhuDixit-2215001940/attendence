import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { 
  Search, 
  Filter, 
  Download, 
  Clock, 
  MapPin, 
  Laptop, 
  Building, 
  Calendar, 
  X,
  Users,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  Check,
  Loader2,
  AlertTriangle
} from 'lucide-react';
import { api } from '../services/api';
import { formatDateDisplay } from '../utils/dateFormat';
import WavesCard from '../components/WavesCard';
import { WavePanel } from '../components/SoftCardWaves';
import {
  getMatrixCached,
  setMatrixCached,
  matrixCacheKey,
  prefetchMatrixPages,
} from '../utils/matrixCache';

/** Delayed tooltip above the target — avoids covering row data (native title sits on the cursor). */
function HoverTip({ label, children, delayMs = 480, className = '' }) {
  const anchorRef = useRef(null);
  const timerRef = useRef(null);
  const [tip, setTip] = useState(null);

  const hideTip = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setTip(null);
  };

  const schedule = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      const el = anchorRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const pad = 10;
      let left = r.left + r.width / 2;
      left = Math.min(window.innerWidth - pad, Math.max(pad, left));
      const above = r.top > 56;
      setTip({
        left,
        top: above ? r.top - 8 : r.bottom + 8,
        place: above ? 'above' : 'below',
      });
    }, delayMs);
  };

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  return (
    <>
      <div
        ref={anchorRef}
        className={className}
        onMouseEnter={schedule}
        onMouseLeave={hideTip}
        onFocus={schedule}
        onBlur={hideTip}
      >
        {children}
      </div>
      {tip &&
        createPortal(
          <div
            role="tooltip"
            className={`pointer-events-none fixed z-[400] max-w-[240px] rounded-md border border-white/15 bg-[rgba(12,18,30,0.96)] px-2.5 py-1.5 text-[11px] font-medium leading-snug text-slate-100 shadow-lg ${
              tip.place === 'above' ? '-translate-x-1/2 -translate-y-full' : '-translate-x-1/2'
            }`}
            style={{ top: tip.top, left: tip.left }}
          >
            {label}
          </div>,
          document.body,
        )}
    </>
  );
}

const STATUS_CONFIG = {
  P: {
    label: 'Present',
    bg: 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-400/30 font-bold',
    description: 'Full day (≥ 8 hrs), on-time'
  },
  L: {
    label: 'Late',
    bg: 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-400/30 font-bold',
    description: 'First sign-in after shift grace period'
  },
  HD: {
    label: 'Half Day',
    bg: 'bg-orange-500/20 hover:bg-orange-500/30 text-orange-300 border-orange-400/30 font-bold',
    description: 'Active session between 4h - 8h'
  },
  WFH: {
    label: 'WFH',
    bg: 'bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 border-blue-400/30 font-bold',
    description: 'Authenticated from residential IP'
  },
  A: {
    label: 'Absent',
    bg: 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border-rose-400/30 font-bold',
    description: 'Zero sign-in telemetry on workday'
  },
  WO: {
    label: 'Weekend',
    bg: 'bg-white/5 text-slate-400 border-white/10 font-normal',
    description: 'Scheduled weekly day off'
  },
  '—': {
    label: 'Upcoming',
    bg: 'bg-white/[0.03] hover:bg-white/5 text-slate-500 border-white/10 font-normal',
    description: 'Upcoming scheduled workday'
  }
};

export default function AttendanceMatrix({ 
  matrixData,
  selectedDate,
  selectedMonth,
  onMatrixLoaded
}) {
  const [data, setData] = useState(matrixData);
  const [loading, setLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDept, setSelectedDept] = useState('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [statusFilter, setStatusFilter] = useState(''); // '' | P | HD | WFH | A | WO | L
  const [isDeptDropdownOpen, setIsDeptDropdownOpen] = useState(false);
  const [selectedCell, setSelectedCell] = useState(null);
  const [cellDetailLoading, setCellDetailLoading] = useState(false);
  const [expandedWeeks, setExpandedWeeks] = useState({});
  const [showSwipes, setShowSwipes] = useState(false);
  const deptDropdownRef = useRef(null);
  const dropdownMenuRef = useRef(null);

  // Helper to reliably compute the active YYYY-MM month range without hardcoded fallbacks
  const getActiveRange = () => {
    if (matrixData?.start_date && matrixData?.end_date) {
      return { sDate: matrixData.start_date, eDate: matrixData.end_date };
    }
    if (data?.start_date && data?.end_date) {
      return { sDate: data.start_date, eDate: data.end_date };
    }
    const base = selectedDate || selectedMonth || '2026-11';
    try {
      const parts = base.split('-');
      if (parts.length >= 2) {
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        const lastDay = new Date(y, m, 0).getDate();
        return {
          sDate: `${y}-${String(m).padStart(2, '0')}-01`,
          eDate: `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
        };
      }
    } catch {
      // fallback
    }
    return { sDate: '2026-11-01', eDate: '2026-11-30' };
  };

  // Reset swipes dropdown state whenever a different cell is selected
  useEffect(() => {
    setShowSwipes(false);
  }, [selectedCell?.employee?.id, selectedCell?.dateStr]);

  // Sync prop changes from parent (page-1 boot payload)
  useEffect(() => {
    if (matrixData && matrixData.matrix) {
      setData(matrixData);
      setCurrentPage(1);
    }
  }, [matrixData]);

  // New filters → back to page 1 (totals stay server-side)
  const filterEpoch = useRef(0);
  useEffect(() => {
    if (filterEpoch.current === 0) {
      filterEpoch.current = 1;
      return;
    }
    setCurrentPage(1);
  }, [searchTerm, selectedDept, statusFilter, pageSize]);

  // Lazy-load full swipe detail when drawer opens
  useEffect(() => {
    if (!selectedCell?.employee?.id || !selectedCell?.dateStr) return;
    const hasSwipes = Array.isArray(selectedCell.cell?.swipes) && selectedCell.cell.swipes.length > 0;
    if (hasSwipes) return;
    let cancelled = false;
    setCellDetailLoading(true);
    api.getMatrixCell(selectedCell.employee.id, selectedCell.dateStr)
      .then((detail) => {
        if (cancelled || !detail) return;
        setSelectedCell((prev) => {
          if (!prev || prev.employee.id !== selectedCell.employee.id || prev.dateStr !== selectedCell.dateStr) {
            return prev;
          }
          return { ...prev, cell: { ...prev.cell, ...detail } };
        });
      })
      .finally(() => {
        if (!cancelled) setCellDetailLoading(false);
      });
    return () => { cancelled = true; };
  }, [selectedCell?.employee?.id, selectedCell?.dateStr]);

  const fetchMatrix = async (pageToFetch, searchToFetch, deptToFetch, statusToFetch, isCancelled = false) => {
    const { sDate, eDate } = getActiveRange();
    const key = matrixCacheKey({
      startDate: sDate,
      endDate: eDate,
      page: pageToFetch,
      pageSize,
      search: searchToFetch,
      department: deptToFetch,
      status: statusToFetch,
    });
    const cached = getMatrixCached(key);
    if (cached) {
      setData(cached);
      return;
    }
    setLoading(true);
    try {
      const res = await api.getMatrix(sDate, eDate, pageToFetch, pageSize, searchToFetch, deptToFetch, statusToFetch);
      if (!isCancelled && res) {
        setMatrixCached(key, res);
        setData(res);
        if (onMatrixLoaded && pageToFetch === 1 && !searchToFetch && (!deptToFetch || deptToFetch === 'All') && !statusToFetch) {
          onMatrixLoaded(res);
        }
        // Warm next two pages for current filter set
        if (pageToFetch === 1) {
          prefetchMatrixPages(api.getMatrix, {
            startDate: sDate,
            endDate: eDate,
            pageSize,
            search: searchToFetch,
            department: deptToFetch,
            status: statusToFetch,
          }, [2, 3]).catch(() => {});
        }
      }
    } catch (err) {
      console.error('Failed to fetch server-paginated matrix', err);
    } finally {
      if (!isCancelled) setLoading(false);
    }
  };

  // Server-side debounced page & filter fetch (with self-healing initial mount)
  const isInitialMount = useRef(true);
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      // If parent gave us matrixData already, use it!
      if (matrixData && matrixData.matrix && matrixData.matrix.length > 0) {
        setData(matrixData);
        return;
      }
      // If data is missing on mount, immediately self-fetch to prevent infinite loading!
      fetchMatrix(1, searchTerm, selectedDept, statusFilter);
      return;
    }

    let isCancelled = false;
    const timer = setTimeout(() => {
      fetchMatrix(currentPage, searchTerm, selectedDept, statusFilter, isCancelled);
    }, 250);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [currentPage, pageSize, searchTerm, selectedDept, statusFilter, selectedDate, selectedMonth, matrixData?.start_date, matrixData?.end_date]);

  // Bifurcate dates into corporate calendar weeks (ending on Sunday or month end)
  const weeks = useMemo(() => {
    const dates = data?.dates || matrixData?.dates || [];
    if (dates.length === 0) return [];

    const weekBuckets = [];
    let currentWeekDates = [];
    let weekIndex = 1;

    dates.forEach((dateStr) => {
      currentWeekDates.push(dateStr);
      const [y, m, d] = dateStr.split('-').map(Number);
      const dateObj = new Date(y, m - 1, d);
      // End week bucket on Sunday (day 0)
      if (dateObj.getDay() === 0) {
        const [startY, startM, startD] = currentWeekDates[0].split('-').map(Number);
        const [endY, endM, endD] = currentWeekDates[currentWeekDates.length - 1].split('-').map(Number);
        const startObj = new Date(startY, startM - 1, startD);
        const endObj = new Date(endY, endM - 1, endD);
        const monthShort = startObj.toLocaleDateString('en-US', { month: 'short' });
        weekBuckets.push({
          id: `week-${weekIndex}`,
          label: `Week ${weekIndex}`,
          rangeLabel: `${monthShort} ${startObj.getDate()}–${endObj.getDate()}`,
          dates: currentWeekDates
        });
        weekIndex++;
        currentWeekDates = [];
      }
    });

    if (currentWeekDates.length > 0) {
      const [startY, startM, startD] = currentWeekDates[0].split('-').map(Number);
      const [endY, endM, endD] = currentWeekDates[currentWeekDates.length - 1].split('-').map(Number);
      const startObj = new Date(startY, startM - 1, startD);
      const endObj = new Date(endY, endM - 1, endD);
      const monthShort = startObj.toLocaleDateString('en-US', { month: 'short' });
      weekBuckets.push({
        id: `week-${weekIndex}`,
        label: `Week ${weekIndex}`,
        rangeLabel: `${monthShort} ${startObj.getDate()}–${endObj.getDate()}`,
        dates: currentWeekDates
      });
    }

    return weekBuckets;
  }, [data?.dates, matrixData?.dates]);

  const hasAnyExpanded = useMemo(() => {
    return weeks.some(w => !!expandedWeeks[w.id]);
  }, [weeks, expandedWeeks]);

  const allWeeksExpanded = useMemo(() => {
    return weeks.length > 0 && weeks.every(w => !!expandedWeeks[w.id]);
  }, [weeks, expandedWeeks]);

  const toggleWeek = (weekId) => {
    setExpandedWeeks(prev => ({
      ...prev,
      [weekId]: !prev[weekId]
    }));
  };

  const expandAllWeeks = () => {
    const all = {};
    weeks.forEach(w => { all[w.id] = true; });
    setExpandedWeeks(all);
  };

  const collapseAllWeeks = () => {
    setExpandedWeeks({});
  };

  const toggleDeptDropdown = () => {
    setIsDeptDropdownOpen(prev => !prev);
  };

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (deptDropdownRef.current && !deptDropdownRef.current.contains(e.target)) {
        setIsDeptDropdownOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setSelectedCell(null);
        setIsDeptDropdownOpen(false);
      }
    };

    if (isDeptDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    if (selectedCell || isDeptDropdownOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDeptDropdownOpen, selectedCell]);

  const departments = useMemo(() => {
    if (data?.departments && data.departments.length > 0) {
      return data.departments;
    }
    return ['All'];
  }, [data?.departments]);

  const totalEmployees = data?.total || 0;
  const totalPages = data?.total_pages || 1;
  const activePage = Math.min(currentPage, totalPages);
  const paginatedRows = data?.matrix || [];

  // Sliding window of at most 3 page pills (e.g. 1,2,3 → 2,3,4 → … → 55,56,57)
  const getPageNumbers = () => {
    if (totalPages <= 3) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const start = Math.max(1, Math.min(activePage - 1, totalPages - 2));
    return [start, start + 1, start + 2];
  };

  const formatDateHeader = (dateStr) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    const day = dateObj.getDate();
    const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'short' });
    const isWeekend = dateObj.getDay() === 0 || dateObj.getDay() === 6;
    return { day, dayName, isWeekend };
  };

  const exportCsv = async () => {
    setIsExporting(true);
    try {
      const { sDate, eDate } = getActiveRange();
      const fullRes = await api.getMatrix(sDate, eDate, 1, 0, searchTerm, selectedDept, statusFilter, false);
      const dates = fullRes?.dates || [];
      const header = ['Employee ID', 'Name', 'Department', 'Role', 'Present Days', 'Late Days', 'Total Hours', ...dates];
      const rows = (fullRes?.matrix || []).map(r => {
        const dayValues = dates.map(d => r.days[d]?.status || 'A');
        return [
          r.employee.id,
          `"${r.employee.name}"`,
          `"${r.employee.department}"`,
          `"${r.employee.role}"`,
          r.present_days,
          r.late_days,
          r.total_hours,
          ...dayValues
        ].join(',');
      });
      
      const csvContent = 'data:text/csv;charset=utf-8,' + [header.join(','), ...rows].join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `attendance_matrix_${sDate}_to_${eDate}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error('Failed to export CSV', err);
    } finally {
      setIsExporting(false);
    }
  };

  if (!data || !data.matrix) {
    return (
      <WavePanel className="rounded-2xl p-8 mb-6 animate-pulse" waves={false}>
        <div className="h-4 w-48 bg-slate-200 rounded mb-4" />
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-9 bg-slate-100 rounded" />
          ))}
        </div>
        <p className="text-center text-slate-500 text-sm font-medium mt-4">Loading attendance matrix…</p>
      </WavePanel>
    );
  }

  return (
    <WavePanel
      className={`rounded-2xl overflow-hidden mb-6 relative ${loading ? 'opacity-90' : ''}`}
      variant="glow"
      waves={false}
    >
      {loading && (
        <div className="absolute inset-0 z-30 bg-black/35 flex items-start justify-center pt-24 pointer-events-none">
          <div className="flex items-center gap-2 bg-[rgba(12,18,30,0.92)] border border-white/15 shadow-sm rounded-full px-3 py-1.5 text-xs font-bold text-slate-200">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-300" />
            Updating page…
          </div>
        </div>
      )}
      
      {/* Top Filter & Search Controls — px-4 clears rounded-2xl corner clip */}
      <div className="px-4 py-3 border-b border-white/10 flex items-center gap-2.5 bg-black/25 relative z-40 flex-nowrap">
        
        <div className="flex items-center space-x-2 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
            <input 
              type="text"
              placeholder="Search name, ID, role, city..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="pl-8 pr-7 py-1.5 text-xs rounded-xl border border-white/12 bg-black/35 text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-400/50 w-44 sm:w-52 font-medium transition-all placeholder:text-slate-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setCurrentPage(1);
                }}
                className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Custom Sleek Dropdown */}
          <div className="relative inline-block" ref={deptDropdownRef}>
            <button
              type="button"
              onClick={toggleDeptDropdown}
              className={`inline-flex items-center space-x-1.5 text-xs rounded-xl border bg-white/5 px-2.5 py-1.5 transition-all cursor-pointer font-semibold select-none ${
                isDeptDropdownOpen 
                  ? 'border-indigo-400/50 ring-2 ring-indigo-500/20 text-slate-100' 
                  : 'border-white/12 text-slate-300 hover:border-white/25 hover:text-slate-100'
              }`}
              title="Filter by Department"
            >
              <Filter className={`w-3.5 h-3.5 transition-colors shrink-0 ${
                selectedDept !== 'All' ? 'text-indigo-600' : 'text-slate-400'
              }`} />
              <span className="max-w-[130px] truncate">{selectedDept}</span>
              <ChevronDown className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-200 ${
                isDeptDropdownOpen ? 'rotate-180 text-indigo-600' : ''
              }`} />
            </button>

            {/* Custom Dropdown Menu anchored directly beneath the button */}
            {isDeptDropdownOpen && (
              <div 
                ref={dropdownMenuRef}
                className="absolute left-0 top-full mt-1.5 w-60 cm-glass-strong rounded-2xl py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150 max-h-64 overflow-y-auto no-scrollbar"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Filter by Department
                </div>
                {departments.map(dept => {
                  const isSelected = selectedDept === dept;
                  return (
                    <button
                      key={dept}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedDept(dept);
                        setCurrentPage(1);
                        setIsDeptDropdownOpen(false);
                      }}
                      className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between transition-colors cursor-pointer ${
                        isSelected 
                          ? 'bg-indigo-500/20 text-indigo-100 font-bold' 
                          : 'text-slate-300 hover:bg-white/5 hover:text-slate-100 font-medium'
                      }`}
                    >
                      <span className="truncate">{dept}</span>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-indigo-600 shrink-0 ml-2" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Week View Switcher Toggle */}
          <div className="flex items-center bg-white/5 p-0.5 rounded-xl border border-white/12 text-[11px] shrink-0">
            <button
              type="button"
              onClick={collapseAllWeeks}
              className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                !hasAnyExpanded 
                  ? 'bg-indigo-500/25 text-indigo-100 border border-indigo-400/30' 
                  : 'text-slate-400 hover:text-slate-100 border border-transparent'
              }`}
              title="Group columns into clean week-by-week summaries"
            >
              Week View
            </button>
            <button
              type="button"
              onClick={expandAllWeeks}
              className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                allWeeksExpanded 
                  ? 'bg-indigo-500/25 text-indigo-100 border border-indigo-400/30' 
                  : 'text-slate-400 hover:text-slate-100 border border-transparent'
              }`}
              title="Expand all 31 individual days"
            >
              All Days
            </button>
          </div>

          {/* Export CSV fixed right next to Week View / All Days */}
          <button
            onClick={exportCsv}
            className="inline-flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl border border-white/12 bg-white/5 hover:bg-indigo-500/15 hover:border-indigo-400/30 text-slate-200 hover:text-indigo-100 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-indigo-300" />
            <span>Export CSV</span>
          </button>
        </div>

        {/* Subtle divider */}
        <div className="h-5 w-px bg-white/15 shrink-0" />

        {/* Status filter pills — filter matrix employees by TODAY's status */}
        <div className="flex items-center flex-nowrap gap-1.5 flex-1 min-w-0 overflow-x-auto matrix-scroll py-0.5">
          {Object.entries(STATUS_CONFIG)
            .filter(([key]) => key !== 'L' && key !== '—')
            .map(([key, config]) => {
              const isActive = statusFilter === key;
              return (
            <button
              type="button"
              key={key}
              title={`${config.description} — click to show employees with this status today`}
              onClick={() => {
                setStatusFilter(prev => (prev === key ? '' : key));
                setCurrentPage(1);
              }}
              className={`flex items-center space-x-1 text-[11px] px-2 py-0.5 rounded-lg border whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                isActive
                  ? 'bg-indigo-500/20 border-indigo-400/40 text-indigo-100 ring-2 ring-indigo-500/20'
                  : 'text-slate-300 bg-white/5 border-white/12 hover:border-white/25 hover:bg-white/[0.08]'
              }`}
            >
              <span className={`min-w-[16px] h-4 px-1 rounded text-center text-[9px] font-extrabold border flex items-center justify-center ${config.bg}`}>
                {key}
              </span>
              <span className={`font-medium ${isActive ? 'font-bold' : ''}`}>{config.label}</span>
            </button>
              );
            })}

          {/* Late Punctuality filter */}
          <button
            type="button"
            title="Show employees who checked in late today (after shift grace)"
            onClick={() => {
              setStatusFilter(prev => (prev === 'L' ? '' : 'L'));
              setCurrentPage(1);
            }}
            className={`flex items-center space-x-1.5 text-[11px] px-2 py-0.5 rounded-lg border whitespace-nowrap shrink-0 transition-all cursor-pointer ${
              statusFilter === 'L'
                ? 'bg-amber-500/20 border-amber-400/40 text-amber-100 ring-2 ring-amber-500/20'
                : 'text-slate-300 bg-white/5 border-white/12 hover:border-white/25 hover:bg-white/[0.08]'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-amber-500 border border-amber-600/30 shrink-0 inline-block" />
            <span className={`font-medium ${statusFilter === 'L' ? 'font-bold text-amber-200' : 'text-slate-300'}`}>Late Pip</span>
          </button>

          {statusFilter && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('');
                setCurrentPage(1);
              }}
              className="flex items-center space-x-1 text-[11px] px-2 py-0.5 rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-slate-100 font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              title="Clear today's status filter"
            >
              <X className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}
        </div>

      </div>

      {/* Main Attendance Matrix Table — sticky cols without backdrop-filter (avoids left clip bug) */}
      <div className="overflow-x-auto matrix-scroll">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            {hasAnyExpanded ? (
              <>
                {/* Two-tier Tier 1: Fixed headers & Week overview */}
                <tr className="bg-black/40 border-b border-white/10">
                  <th rowSpan={2} className="sticky left-0 z-30 bg-[rgba(10,14,24,0.96)] py-3 pl-4 pr-3 min-w-[210px] max-w-[240px] font-bold text-slate-200 border-r border-white/10">
                    Employee ({totalEmployees})
                  </th>

                  <th rowSpan={2} className="p-2 font-bold text-slate-400 text-center border-r border-white/10 min-w-[65px]">
                    Days
                  </th>
                  
                  <th rowSpan={2} className="p-2 font-bold text-slate-400 text-center border-r border-white/10 min-w-[70px]">
                    Total Hrs
                  </th>

                  {weeks.map(week => {
                    const isExpanded = !!expandedWeeks[week.id];
                    if (isExpanded) {
                      return (
                        <th
                          key={week.id}
                          colSpan={week.dates.length}
                          className="p-1.5 text-center border-r border-white/10 bg-indigo-500/15 border-b border-indigo-400/25 text-indigo-100 font-bold"
                        >
                          <div className="flex items-center justify-between px-2">
                            <div className="flex items-center space-x-1.5">
                              <span className="w-2 h-2 rounded-full bg-indigo-400 inline-block"></span>
                              <span className="text-xs font-extrabold text-indigo-100">{week.label}</span>
                              <span className="text-[10px] font-semibold text-indigo-200 bg-indigo-500/25 px-1.5 py-0.5 rounded border border-indigo-400/25">
                                {week.rangeLabel}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleWeek(week.id)}
                              className="text-[10px] font-bold text-slate-200 hover:text-white bg-white/10 hover:bg-indigo-500/25 border border-white/15 hover:border-indigo-400/35 px-2 py-0.5 rounded-md flex items-center space-x-1 cursor-pointer transition-colors"
                              title={`Collapse ${week.label} to summary`}
                            >
                              <span>Collapse</span>
                              <ChevronDown className="w-3 h-3 text-slate-400" />
                            </button>
                          </div>
                        </th>
                      );
                    } else {
                      return (
                        <th
                          key={week.id}
                          rowSpan={2}
                          onClick={() => toggleWeek(week.id)}
                          className="p-0 text-center border-r border-white/10 bg-white/[0.04] hover:bg-indigo-500/15 cursor-pointer transition-colors min-w-[125px] select-none group align-middle"
                        >
                          <HoverTip
                            label={`Click to expand ${week.label} date columns`}
                            className="flex h-full w-full flex-col items-center justify-center p-2"
                          >
                            <div className="flex items-center justify-center space-x-1 text-slate-200 group-hover:text-indigo-200">
                              <span className="text-xs font-extrabold">{week.label}</span>
                              <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-indigo-300 transition-transform group-hover:translate-x-0.5" />
                            </div>
                            <div className="text-[10px] text-slate-400 font-medium mt-0.5">
                              {week.rangeLabel}
                            </div>
                            <div className="text-[9px] text-indigo-300 font-bold opacity-0 group-hover:opacity-100 transition-opacity mt-0.5">
                              Tap to Expand
                            </div>
                          </HoverTip>
                        </th>
                      );
                    }
                  })}
                </tr>

                {/* Tier 2: Sub-headers for expanded week days */}
                <tr className="bg-black/30 border-b border-white/10">
                  {weeks.map(week => {
                    const isExpanded = !!expandedWeeks[week.id];
                    if (!isExpanded) return null;

                    return week.dates.map(dateStr => {
                      const { day, dayName, isWeekend } = formatDateHeader(dateStr);
                      return (
                        <th
                          key={dateStr}
                          className={`p-1.5 text-center border-r border-white/10 min-w-[40px] max-w-[44px] ${
                            isWeekend ? 'bg-white/[0.03] text-slate-500 font-normal' : 'bg-transparent text-slate-300 font-bold'
                          }`}
                        >
                          <div className="text-[9px] uppercase font-semibold">{dayName}</div>
                          <div className="text-xs font-black">{day}</div>
                        </th>
                      );
                    });
                  })}
                </tr>
              </>
            ) : (
              /* Single Tier: When all weeks are collapsed in spacious week summary mode */
              <tr className="bg-black/40 border-b border-white/10">
                <th className="sticky left-0 z-20 bg-[rgba(10,14,24,0.96)] py-3 pl-4 pr-3 min-w-[210px] max-w-[240px] font-bold text-slate-200 border-r border-white/10">
                  Employee ({totalEmployees})
                </th>

                <th className="p-2 font-bold text-slate-400 text-center border-r border-white/10 min-w-[65px]">
                  Days
                </th>
                
                <th className="p-2 font-bold text-slate-400 text-center border-r border-white/10 min-w-[70px]">
                  Total Hrs
                </th>

                {weeks.map(week => (
                  <th
                    key={week.id}
                    onClick={() => toggleWeek(week.id)}
                    className="p-0 text-center border-r border-white/10 bg-white/[0.04] hover:bg-indigo-500/15 cursor-pointer transition-colors min-w-[130px] select-none group align-middle"
                  >
                    <HoverTip
                      label={`Click to expand ${week.label} date columns`}
                      className="flex w-full flex-col items-center justify-center p-2.5"
                    >
                      <div className="flex items-center justify-center space-x-1.5 text-slate-200 group-hover:text-indigo-200">
                        <span className="text-xs font-black">{week.label}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-indigo-300 transition-transform group-hover:translate-x-0.5" />
                      </div>
                      <div className="text-[10px] text-slate-400 font-semibold mt-0.5">
                        {week.rangeLabel}
                      </div>
                      <div className="text-[9px] text-indigo-300 font-bold opacity-0 group-hover:opacity-100 transition-opacity mt-0.5">
                        Tap to Expand
                      </div>
                    </HoverTip>
                  </th>
                ))}
              </tr>
            )}
          </thead>
          <tbody className="divide-y divide-slate-100 bg-transparent">
            {paginatedRows.length === 0 ? (
              <tr>
                <td 
                  colSpan={hasAnyExpanded ? 50 : weeks.length + 3} 
                  className="p-12 text-center text-slate-400 font-medium"
                >
                  <div className="flex flex-col items-center justify-center space-y-2">
                    <Users className="w-8 h-8 text-slate-300" />
                    <p className="text-sm font-semibold text-slate-600">No employees match your search query</p>
                    <p className="text-xs text-slate-400">Try searching with a different name, ID, job role, or department</p>
                    {searchTerm && (
                      <button
                        type="button"
                        onClick={() => setSearchTerm('')}
                        className="mt-2 text-xs font-bold text-indigo-600 hover:text-indigo-700 underline cursor-pointer"
                      >
                        Clear Search
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              paginatedRows.map(row => (
              <tr key={row.employee.id} className="hover:bg-indigo-500/[0.07] transition-colors">
                
                {/* Sticky Employee Info */}
                <td className="sticky left-0 z-10 bg-[rgba(12,18,30,0.96)] py-2.5 pl-4 pr-2.5 border-r border-white/10">
                  <div className="flex items-center space-x-2 min-w-0">
                    <div className="w-7 h-7 rounded-full bg-indigo-500/25 text-indigo-200 font-extrabold text-[11px] flex items-center justify-center shrink-0 border border-indigo-400/30">
                      {row.employee.name.split(' ').map(n => n[0]).join('')}
                    </div>
                    <div className="truncate min-w-0">
                      <div className="font-bold text-slate-100 truncate text-xs">{row.employee.name}</div>
                      <div className="text-[10px] text-slate-400 truncate">{row.employee.department}</div>
                    </div>
                  </div>
                </td>

                <td className="p-2 text-center border-r border-white/10 font-bold text-slate-200 bg-white/[0.03] text-xs">
                  {row.present_days}d
                </td>

                <td className="p-2 text-center border-r border-white/10 font-bold text-slate-200 bg-white/[0.03] text-xs">
                  {row.total_hours}h
                </td>

                {/* Week Columns: Either expanded individual dates or collapsed summary card */}
                {weeks.map(week => {
                  const isExpanded = !!expandedWeeks[week.id];

                  if (isExpanded) {
                    return week.dates.map(dateStr => {
                      const cell = row.days[dateStr];
                      const status = cell?.status || '—';
                      const config = STATUS_CONFIG[status] || STATUS_CONFIG['—'];
                      const isWeekend = status === 'WO';
                      const isUpcoming = status === '—' || status === '-';

                      return (
                        <td 
                          key={dateStr}
                          className={`p-1 text-center border-r border-white/10 ${
                            isWeekend ? 'bg-white/[0.02]' : isUpcoming ? 'bg-transparent' : 'bg-indigo-500/[0.06]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedCell({ employee: row.employee, cell, dateStr })}
                            className={`w-6 h-6 mx-auto rounded text-[10px] border flex items-center justify-center transition-all transform hover:scale-110 active:scale-95 shadow-2xs cursor-pointer relative ${config.bg}`}
                            title={`${row.employee.name} - ${formatDateDisplay(dateStr)}: ${config.label} (${cell?.total_hours || 0}h)${cell?.is_late ? ' • Late Check-In' : ''}`}
                          >
                            {status}
                            {cell?.is_late && (
                              <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-amber-500 border border-white" />
                            )}
                          </button>
                        </td>
                      );
                    });
                  }

                  // Collapsed Week Summary Card
                  let weekPresent = 0;
                  let weekHours = 0;
                  week.dates.forEach(d => {
                    const cell = row.days[d];
                    if (cell && (cell.status === 'P' || cell.status === 'L' || cell.status === 'WFH' || cell.status === 'HD')) {
                      weekPresent += (cell.status === 'HD' ? 0.5 : 1);
                    }
                    if (cell?.total_hours) {
                      weekHours += cell.total_hours;
                    }
                  });

                  // Check if this entire week is in the future / upcoming (must contain at least one '—' day)
                  const hasUpcomingDay = week.dates.some(d => {
                    const st = row.days[d]?.status;
                    return st === '—' || st === '-';
                  });
                  const isWeekUpcoming = hasUpcomingDay && week.dates.every(d => {
                    const st = row.days[d]?.status;
                    return st === '—' || st === '-' || st === 'WO';
                  });

                  return (
                    <td
                      key={week.id}
                      onClick={() => toggleWeek(week.id)}
                      className="p-0 text-center border-r border-white/10 bg-transparent hover:bg-indigo-500/10 cursor-pointer transition-colors group select-none align-middle"
                    >
                      <HoverTip
                        label={`Click to expand ${week.label} for all employees`}
                        className="flex w-full items-center justify-center p-1.5"
                      >
                        <div className="inline-flex flex-col items-center justify-center py-1 px-2.5 rounded-lg bg-white/[0.04] group-hover:bg-indigo-500/15 border border-white/10 group-hover:border-indigo-400/30 transition-all">
                          {isWeekUpcoming ? (
                            <div className="flex items-center space-x-1 text-xs">
                              <span className="font-semibold text-slate-400">Upcoming</span>
                            </div>
                          ) : (
                            <div className="flex items-center space-x-1 text-xs">
                              <span className="font-bold text-slate-100">{weekPresent}d</span>
                              <span className="text-slate-500">•</span>
                              <span className="font-semibold text-slate-300">{weekHours.toFixed(1)}h</span>
                            </div>
                          )}
                          {/* Micro-dots representing daily status in this week */}
                          <div className="flex items-center gap-1 mt-1">
                            {week.dates.map(dateStr => {
                              const s = row.days[dateStr]?.status || '—';
                              const dotColor = 
                                s === 'P' ? 'bg-emerald-500' :
                                s === 'L' ? 'bg-amber-500' :
                                s === 'HD' ? 'bg-orange-500' :
                                s === 'WFH' ? 'bg-blue-500' :
                                s === 'WO' ? 'bg-slate-500' :
                                (s === '—' || s === '-') ? 'bg-slate-600' : 'bg-rose-400';
                              return (
                                <span 
                                  key={dateStr}
                                  className={`w-1.5 h-1.5 rounded-full ${dotColor}`}
                                  title={`${formatDateDisplay(dateStr)}: ${s === '—' || s === '-' ? 'Upcoming' : s}`}
                                />
                              );
                            })}
                          </div>
                        </div>
                      </HoverTip>
                    </td>
                  );
                })}

              </tr>
            )))}
          </tbody>
        </table>
      </div>

      {/* CleanMax Enterprise Pagination Bar */}
      <div className="px-4 py-3 bg-black/30 border-t border-white/10 flex items-center justify-between gap-4 flex-wrap select-none text-xs text-slate-300 relative z-10">
        
        {/* Left Side: Summary & Page Size Selector */}
        <div className="flex items-center space-x-4 flex-wrap gap-y-2">
          <div className="text-slate-400 font-medium">
            Showing <span className="font-extrabold text-slate-100">{totalEmployees > 0 ? (activePage - 1) * pageSize + 1 : 0}</span> to <span className="font-extrabold text-slate-100">{Math.min(activePage * pageSize, totalEmployees)}</span> of <span className="font-extrabold text-slate-100">{totalEmployees.toLocaleString()}</span> employees{statusFilter ? <span className="ml-1 text-indigo-300 font-semibold">(filtered by today: {STATUS_CONFIG[statusFilter]?.label || statusFilter})</span> : null}
          </div>

          <div className="flex items-center space-x-2 border-l border-white/10 pl-4">
            <span className="text-slate-400 font-medium text-[11px]">Rows per page:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="bg-black/40 border border-white/12 text-slate-200 font-bold rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-400/40 cursor-pointer"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={250}>250</option>
            </select>
          </div>
        </div>

        {/* Right Side: Page Navigation & Direct Jump */}
        <div className="flex items-center space-x-2 flex-wrap gap-y-2">
          {/* Direct jump to page */}
          {totalPages > 1 && (
            <div className="flex items-center space-x-1.5 mr-2 pr-3 border-r border-white/10">
              <span className="text-[11px] text-slate-400 font-medium">Go to:</span>
              <input
                type="number"
                min={1}
                max={totalPages}
                placeholder={String(activePage)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const pageVal = parseInt(e.target.value, 10);
                    if (!isNaN(pageVal) && pageVal >= 1 && pageVal <= totalPages) {
                      setCurrentPage(pageVal);
                      e.target.value = '';
                    }
                  }
                }}
                className="w-12 px-1.5 py-0.5 text-xs text-center border border-white/12 rounded-lg bg-black/40 text-slate-100 font-bold focus:outline-none focus:ring-1 focus:ring-indigo-400/40"
              />
              <span className="text-[11px] text-slate-400">/ {totalPages}</span>
            </div>
          )}

          {/* Navigation Buttons */}
          <div className="flex items-center space-x-1">
            <button
              type="button"
              onClick={() => setCurrentPage(1)}
              disabled={activePage === 1}
              className={`p-1.5 rounded-lg border transition-colors ${
                activePage === 1 
                  ? 'border-white/10 text-slate-600 cursor-not-allowed bg-white/[0.03]' 
                  : 'border-white/12 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-slate-100 cursor-pointer'
              }`}
              title="First page"
            >
              <ChevronsLeft className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={activePage === 1}
              className={`p-1.5 rounded-lg border transition-colors ${
                activePage === 1 
                  ? 'border-white/10 text-slate-600 cursor-not-allowed bg-white/[0.03]' 
                  : 'border-white/12 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-slate-100 cursor-pointer'
              }`}
              title="Previous page"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            {/* Page number pills */}
            <div className="flex items-center space-x-1 px-1">
              {getPageNumbers().map((p, idx) => {
                if (p === '...') {
                  return (
                    <span key={`ellipsis-${idx}`} className="px-1 text-slate-500 font-bold select-none">
                      ...
                    </span>
                  );
                }
                const isSelected = p === activePage;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setCurrentPage(p)}
                    className={`min-w-[28px] h-7 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-500 text-white border border-indigo-400/50'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10 border border-white/12'
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={activePage === totalPages}
              className={`p-1.5 rounded-lg border transition-colors ${
                activePage === totalPages 
                  ? 'border-white/10 text-slate-600 cursor-not-allowed bg-white/[0.03]' 
                  : 'border-white/12 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-slate-100 cursor-pointer'
              }`}
              title="Next page"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setCurrentPage(totalPages)}
              disabled={activePage === totalPages}
              className={`p-1.5 rounded-lg border transition-colors ${
                activePage === totalPages 
                  ? 'border-white/10 text-slate-600 cursor-not-allowed bg-white/[0.03]' 
                  : 'border-white/12 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-slate-100 cursor-pointer'
              }`}
              title="Last page"
            >
              <ChevronsRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

      </div>

      {/* Drill-Down Popover / Modal on Cell Click - Portaled to document.body for true center alignment without blur */}
      {selectedCell && createPortal(
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40"
          onClick={() => setSelectedCell(null)}
        >
          <WavesCard
            className="rounded-2xl max-w-md w-full max-h-[90vh] shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            
            {/* CleanMax Modal Header */}
            <div className="bg-slate-900 text-white p-4 flex items-center justify-between border-b-2 border-indigo-500 shrink-0">
              <div>
                <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider">
                  Intune Telemetry Record
                </span>
                <h3 className="text-base font-extrabold">{selectedCell.employee.name}</h3>
                <p className="text-[11px] text-slate-300">{selectedCell.employee.email}</p>
              </div>
              <button 
                onClick={() => setSelectedCell(null)}
                className="w-7 h-7 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition-colors"
                title="Close (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body with internal scrolling */}
            <div className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
              {(() => {
                const todayStr = new Date().toLocaleDateString('en-CA');
                const isToday = selectedCell.dateStr === todayStr || Boolean(selectedCell.cell?.is_ongoing);
                const hasPunchIn = Boolean(selectedCell.cell?.punch_in && selectedCell.cell?.punch_in !== '—' && selectedCell.cell?.punch_in !== 'No Sign-In');
                const latestPulseTime = selectedCell.cell?.latest_pulse || (isToday ? selectedCell.cell?.punch_out : null) || selectedCell.cell?.punch_in;

                // Determine Main Status: strictly one of A, P, HL, WFH, WO (or Upcoming/Awaiting)
                const rawStatus = (selectedCell.cell?.status || '').toUpperCase();
                const isLate = Boolean(selectedCell.cell?.is_late || rawStatus === 'L' || rawStatus === 'LATE');
                
                let mainStatus = 'A';
                if (rawStatus === 'WO' || rawStatus === 'WEEKEND') {
                  mainStatus = 'WO';
                } else if (rawStatus === 'WFH') {
                  mainStatus = 'WFH';
                } else if (rawStatus === 'HD' || rawStatus === 'HL' || rawStatus === 'HALF DAY') {
                  mainStatus = 'HL';
                } else if (rawStatus === 'P' || rawStatus === 'PRESENT' || isLate) {
                  // If late, the employee is present at work: main presence status is P (or WFH if remote)
                  mainStatus = (selectedCell.cell?.work_mode === 'WFH') ? 'WFH' : 'P';
                } else if (isToday && !hasPunchIn) {
                  mainStatus = 'Awaiting Sign-In';
                } else if (rawStatus === '—' || rawStatus === '-' || rawStatus === 'UPCOMING') {
                  mainStatus = isToday ? 'Awaiting Sign-In' : 'Upcoming';
                } else {
                  mainStatus = 'A';
                }

                const mainStatusStyles = {
                  P: 'bg-emerald-100 text-emerald-800 border-emerald-300 font-extrabold',
                  WFH: 'bg-blue-100 text-blue-800 border-blue-300 font-extrabold',
                  HL: 'bg-orange-100 text-orange-800 border-orange-300 font-extrabold',
                  A: 'bg-rose-100 text-rose-800 border-rose-300 font-extrabold',
                  WO: 'bg-slate-100 text-slate-600 border-slate-300 font-bold',
                  'Awaiting Sign-In': 'bg-slate-100 text-slate-600 border-slate-300 font-semibold',
                  'Upcoming': 'bg-slate-50 text-slate-400 border-slate-200 font-normal'
                };

                const mainStatusDisplay = {
                  P: isToday && hasPunchIn ? 'P • Present (Active)' : 'P • Present',
                  WFH: isToday && hasPunchIn ? 'WFH • Remote (Active)' : 'WFH',
                  HL: 'HL • Half Day',
                  A: 'A • Absent',
                  WO: 'WO • Weekend Off',
                  'Awaiting Sign-In': 'Awaiting Sign-In',
                  'Upcoming': 'Upcoming'
                };

                return (
                  <>
                    {/* Header: Date + Main Status */}
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                      <div className="flex items-center space-x-1.5 text-xs text-slate-600 font-semibold">
                        <Calendar className="w-4 h-4 text-indigo-600" />
                        <span>{formatDateDisplay(selectedCell.dateStr)}</span>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded-full text-xs border ${mainStatusStyles[mainStatus] || 'bg-slate-100 text-slate-700'}`}>
                        {mainStatusDisplay[mainStatus] || mainStatus}
                      </span>
                    </div>

                    {/* Timing Grid: First In & Last Out */}
                    <div className="grid grid-cols-2 gap-3">
                      {/* First In Box */}
                      <div className="bg-indigo-50/50 rounded-xl p-3 border border-indigo-100">
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider block">
                            First In
                          </span>
                          {isLate && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                              Late
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-black text-slate-900 mt-1 flex items-center space-x-1.5">
                          <Clock className="w-4 h-4 text-indigo-600" />
                          <span>{selectedCell.cell?.punch_in || 'No Sign-In'}</span>
                        </div>
                        <span className="text-[10px] text-slate-400">Earliest authentication pulse</span>
                      </div>

                      {/* Last Out Box */}
                      <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                          Last Out
                        </span>
                        <div className="text-sm font-black text-slate-900 mt-1 flex items-center space-x-1.5">
                          <Clock className="w-4 h-4 text-slate-600" />
                          {isToday ? (
                            <span className="text-slate-400 font-bold">—</span>
                          ) : (
                            <span>{selectedCell.cell?.punch_out || 'No Sign-In'}</span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400">
                          {isToday ? '(Blank till the Day Ends)' : 'Official day checkout pulse'}
                        </span>
                      </div>
                    </div>

                    {/* Late Notice Indicator (Shown inside card if the person is late) */}
                    {isLate && (
                      <div className="p-2.5 px-3 rounded-xl bg-amber-50 border border-amber-200/90 flex items-center justify-between text-xs text-amber-900">
                        <div className="flex items-center space-x-2">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                          <span className="font-bold">Arrival: Marked Late</span>
                          <span className="text-amber-700 text-[11px] font-medium hidden sm:inline">(First sign-in after shift grace window)</span>
                        </div>
                        <span className="font-extrabold px-2 py-0.5 rounded bg-amber-200/80 text-amber-950 text-[10px]">
                          Late
                        </span>
                      </div>
                    )}

                    {/* Latest Activity Pulse (Live Telemetry for ongoing day) */}
                    {isToday && hasPunchIn && (
                      <div className="bg-emerald-50/40 rounded-xl p-2.5 px-3 border border-emerald-100 flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                          </span>
                          <span className="text-[11px] font-bold text-slate-700">Latest Activity Pulse:</span>
                        </div>
                        <div className="flex items-center space-x-1.5">
                          <span className="text-xs font-black text-emerald-950 bg-white px-2.5 py-0.5 rounded-md border border-emerald-200 shadow-xs">
                            {latestPulseTime || '—'}
                          </span>
                          <span className="text-[10px] text-slate-400 font-medium">
                            (Live M365 Telemetry)
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Hours: total + office/remote split */}
                    <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/80 space-y-2">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="text-xs font-semibold text-slate-600 block">
                            {isToday ? 'Session so far' : 'Calculated Hours'}
                          </span>
                          <div className="text-xl font-black text-emerald-700">
                            {Number(selectedCell.cell?.total_hours || 0).toFixed(1)}h
                          </div>
                        </div>
                        <div className="text-right text-[10px] text-slate-400 font-medium max-w-[140px]">
                          {isToday
                            ? 'Live day — first sign-in; office/remote settle at day-end'
                            : 'Settled — Verified work session with office/remote split'}
                        </div>
                      </div>
                      {!isToday && (Number(selectedCell.cell?.office_hours) > 0 || Number(selectedCell.cell?.remote_hours) > 0) && (
                        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200/80">
                          <div>
                            <span className="text-[9px] uppercase font-bold text-emerald-700/80 block">Office</span>
                            <span className="text-sm font-black text-emerald-800">
                              {Number(selectedCell.cell?.office_hours || 0).toFixed(1)}h
                            </span>
                          </div>
                          <div>
                            <span className="text-[9px] uppercase font-bold text-blue-700/80 block">Remote</span>
                            <span className="text-sm font-black text-blue-800">
                              {Number(selectedCell.cell?.remote_hours || 0).toFixed(1)}h
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}

              {/* Location & Device Telemetry (Workplace Mode completely removed as requested) */}
              <div className="space-y-2 text-xs">
                {(() => {
                  let geo = selectedCell.cell?.location;
                  const isToday = selectedCell.dateStr === new Date().toLocaleDateString('en-CA') || Boolean(selectedCell.cell?.is_ongoing);
                  const isWfh = selectedCell.cell?.status === 'WFH' || selectedCell.cell?.work_mode === 'WFH' || (typeof geo === 'string' && (geo.toLowerCase().includes('remote') || geo.toLowerCase().includes('wfh')));
                  
                  let cleanGeo = 'Remote';
                  if (isWfh) {
                    cleanGeo = 'Remote';
                  } else if (geo && geo !== 'Absent' && geo !== 'Upcoming' && geo !== 'N/A') {
                    cleanGeo = geo;
                  } else {
                    cleanGeo = isToday ? (selectedCell.employee.office_location || 'Pending Sign-In') : (selectedCell.cell?.status === '—' ? 'Upcoming' : 'Absent');
                  }

                  return (
                    <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                      <span className="text-slate-500 flex items-center space-x-1.5 font-medium">
                        <MapPin className="w-3.5 h-3.5" />
                        <span>Geo Location</span>
                      </span>
                      <span className="font-bold text-slate-800">{cleanGeo}</span>
                    </div>
                  );
                })()}

                <div className="flex items-center justify-between py-1.5 gap-3">
                  <span className="text-slate-500 flex items-center space-x-1.5 font-medium shrink-0">
                    <Laptop className="w-3.5 h-3.5" />
                    <span>Device Trust</span>
                  </span>
                  {(() => {
                    const ts = selectedCell.cell?.device_trust_status || 'unverified';
                    if (ts === 'flagged_unmanaged') {
                      return (
                        <div className="text-right">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-800 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                            {selectedCell.cell?.buddy_punch_flag?.type || 'Compliance alert'}
                          </span>
                          <div className="text-[10px] text-slate-600 font-medium mt-0.5">
                            {selectedCell.cell?.punch_device_name || selectedCell.cell?.device_os || '—'}
                          </div>
                        </div>
                      );
                    }
                    if (ts === 'trusted') {
                      return (
                        <div className="text-right">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                            Compliant managed device
                          </span>
                          <div className="text-[10px] text-slate-600 font-medium mt-0.5">
                            {selectedCell.cell?.punch_device_name || selectedCell.cell?.device_os || 'Enrolled device'}
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div className="text-right">
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                          Unverified telemetry
                        </span>
                        <div className="text-[10px] text-slate-600 font-medium mt-0.5">
                          {selectedCell.cell?.punch_device_name || selectedCell.cell?.device_os || 'Awaiting Graph deviceDetail'}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Primary IP anchor (office-priority) */}
              {selectedCell.cell?.primary_ip && (
                <div className="flex items-center justify-between py-1.5 border-b border-slate-100 text-xs">
                  <span className="text-slate-500 flex items-center space-x-1.5 font-medium">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Primary IP Anchor</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    {selectedCell.cell?.office_ip_anchored && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-emerald-50 text-emerald-800 border border-emerald-200">
                        Office
                      </span>
                    )}
                    <code className="font-mono font-bold text-slate-800 text-[11px] bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                      {selectedCell.cell.primary_ip}
                    </code>
                  </div>
                </div>
              )}

              {cellDetailLoading && (
                <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500 py-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                  Loading sign-in stream…
                </div>
              )}

              {/* Authentication Swipes — each pulse keeps its authentic Intune IP */}
              {(() => {
                const rawSwipes = Array.isArray(selectedCell.cell?.swipes) ? selectedCell.cell.swipes : [];
                const normalizeSwipe = (s) => {
                  if (s && typeof s === 'object') {
                    return {
                      time: s.time || s.time_24 || '—',
                      ip: s.ip || null,
                      app: s.app || 'Microsoft 365',
                      is_office: Boolean(s.is_office),
                      location: s.location || (s.is_office ? 'Office' : 'Remote'),
                    };
                  }
                  return { time: String(s), ip: selectedCell.cell?.primary_ip || null, app: 'Microsoft 365', is_office: Boolean(selectedCell.cell?.office_ip_anchored), location: selectedCell.cell?.office_ip_anchored ? 'Office' : 'Remote' };
                };
                let swipesList = rawSwipes.map(normalizeSwipe);
                const isToday = selectedCell.dateStr === new Date().toLocaleDateString('en-CA') || Boolean(selectedCell.cell?.is_ongoing);
                
                if (swipesList.length === 0 && selectedCell.cell?.punch_in && selectedCell.cell?.punch_in !== '—' && selectedCell.cell?.punch_in !== 'No Sign-In') {
                  swipesList.push(normalizeSwipe(selectedCell.cell.punch_in));
                  if (selectedCell.cell?.punch_out && !isToday && selectedCell.cell?.punch_out !== '—' && selectedCell.cell?.punch_out !== 'No Sign-In' && selectedCell.cell.punch_out !== selectedCell.cell.punch_in) {
                    swipesList.push(normalizeSwipe(selectedCell.cell.punch_out));
                  }
                }
                const swipeCount = selectedCell.cell?.sign_in_count || swipesList.length;

                return (
                  <div className="pt-2 border-t border-slate-200/80">
                    <button
                      type="button"
                      onClick={() => setShowSwipes(prev => !prev)}
                      className="w-full flex items-center justify-between p-2.5 px-3 rounded-xl bg-slate-50 hover:bg-slate-100/90 border border-slate-200 transition-colors text-xs font-bold text-slate-800 cursor-pointer shadow-2xs group"
                    >
                      <div className="flex items-center space-x-2">
                        <Clock className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Swipes</span>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200/70">
                          {swipeCount} {swipeCount === 1 ? 'pulse' : 'pulses'}
                        </span>
                      </div>
                      <div className="flex items-center space-x-1.5 text-slate-500 font-semibold text-[11px] group-hover:text-slate-800 transition-colors">
                        <span>{showSwipes ? 'Hide Swipes' : 'View Swipes'}</span>
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${showSwipes ? 'rotate-180 text-indigo-600' : ''}`} />
                      </div>
                    </button>

                    {showSwipes && (
                      <div className="mt-2 p-2 rounded-xl bg-slate-50/80 border border-slate-200 max-h-56 overflow-y-auto space-y-1.5 animate-in fade-in duration-200 shadow-inner">
                        {swipesList.length > 0 ? (
                          swipesList.map((swipe, idx) => {
                            const isFirst = idx === 0;
                            const isLast = idx === swipesList.length - 1 && !isToday && swipesList.length > 1;
                            return (
                              <div
                                key={idx}
                                className="flex flex-col gap-1 px-2.5 py-2 rounded-lg bg-white border border-slate-200/80 text-xs shadow-2xs hover:border-slate-300 transition-colors"
                              >
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center space-x-2 min-w-0">
                                    <span className={`w-5 h-5 shrink-0 rounded-full flex items-center justify-center font-black text-[10px] border ${
                                      isFirst 
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                                        : isLast 
                                          ? 'bg-blue-50 text-blue-700 border-blue-200' 
                                          : 'bg-slate-100 text-slate-600 border-slate-200'
                                    }`}>
                                      {idx + 1}
                                    </span>
                                    <span className="font-semibold text-slate-700 truncate">
                                      {isFirst ? 'First In' : isLast ? 'Last Out' : 'Pulse'}
                                      {swipe.app ? ` · ${swipe.app}` : ''}
                                    </span>
                                  </div>
                                  <span className="font-mono font-bold text-slate-900 bg-slate-50 px-2.5 py-0.5 rounded border border-slate-200 text-[11px] shrink-0">
                                    {swipe.time}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between pl-7">
                                  <code className="font-mono text-[10px] text-slate-500">
                                    {swipe.ip || 'IP unavailable'}
                                  </code>
                                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-black border ${
                                    swipe.is_office
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : 'bg-amber-50 text-amber-800 border-amber-200'
                                  }`}>
                                    {swipe.is_office ? (swipe.location || 'Office') : 'Remote'}
                                  </span>
                                </div>
                              </div>
                            );
                          })
                        ) : (
                          <div className="text-center py-3 text-xs text-slate-400 font-medium">
                            No swipe pulses recorded for this date.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

            </div>

            {/* Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end shrink-0">
              <button
                onClick={() => setSelectedCell(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer transition-colors"
              >
                Close
              </button>
            </div>

          </WavesCard>
        </div>,
        document.body
      )}

    </WavePanel>
  );
}
