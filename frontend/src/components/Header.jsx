import React, { useState, useRef, useEffect } from 'react';
import { 
  Calendar, 
  Download, 
  Sliders, 
  ChevronDown, 
  ChevronLeft,
  ChevronRight,
  Check,
  LogOut,
  ShieldCheck,
  User,
  Users,
  Sparkles
} from 'lucide-react';
import { Logo } from './Logo';
import { formatDateDisplay } from '../utils/dateFormat';

export default function Header({ 
  selectedDate, 
  onDateChange, 
  availableMonths = [],
  selectedMonth,
  onMonthChange,
  onOpenExport,
  onOpenUpload, 
  onOpenSettings,
  currentUser,
  onSignOut,
  onSwitchPersona
}) {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [monthMenuOpen, setMonthMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const monthMenuRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setUserMenuOpen(false);
      }
      if (monthMenuRef.current && !monthMenuRef.current.contains(event.target)) {
        setMonthMenuOpen(false);
      }
    }
    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, []);

  const currentMonthKey = selectedMonth || (selectedDate ? selectedDate.slice(0, 7) : '');
  const currentMonthIdx = availableMonths.findIndex(m => m.month === currentMonthKey);
  const activeMonthObj = currentMonthIdx >= 0 ? availableMonths[currentMonthIdx] : null;

  let displayMonthLabel = activeMonthObj?.label;
  if (!displayMonthLabel && currentMonthKey) {
    try {
      const [y, m] = currentMonthKey.split('-');
      displayMonthLabel = new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    } catch {
      displayMonthLabel = currentMonthKey;
    }
  }

  const canGoPrev = currentMonthIdx > 0;
  const canGoNext = currentMonthIdx >= 0 && currentMonthIdx < availableMonths.length - 1;

  const handleSelectMonth = (monthObj) => {
    if (onMonthChange) {
      onMonthChange(monthObj);
    } else if (onDateChange && monthObj?.max_date) {
      onDateChange(monthObj.max_date);
    }
    setMonthMenuOpen(false);
  };

  const isSuperAdmin = currentUser?.role === 'superadmin';
  const isHR = currentUser?.role === 'hr';
  const isEmployee = currentUser?.role === 'employee';

  const roleBadgeStyle = isSuperAdmin
    ? 'bg-purple-100 text-purple-800 border-purple-200'
    : isHR
      ? 'bg-blue-100 text-blue-800 border-blue-200'
      : 'bg-emerald-100 text-emerald-800 border-emerald-200';

  const avatarBg = isSuperAdmin
    ? 'bg-purple-100 text-purple-800'
    : isHR
      ? 'bg-blue-100 text-blue-800'
      : 'bg-emerald-100 text-emerald-800';

  return (
    <header className="relative z-50 bg-white/85 backdrop-blur-md border-b border-slate-200/90 md:border-b-[3px] md:border-[#606060] px-3 sm:px-6 py-2 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-3 shrink-0 shadow-xs">
      
      {/* Left: Attendance Logo & Tagline */}
      <div className="flex items-center gap-3 sm:gap-4 relative z-10">
        <Logo />

        <div className="hidden sm:flex items-center border-l-2 border-slate-200 pl-3.5 ml-1 h-7 sm:h-8">
          <span className="text-xs text-slate-700 tracking-wider uppercase font-bold">
            Attendance
          </span>
        </div>
      </div>

      {/* Right Controls & User Profile */}
      <div className="relative z-10 flex items-center gap-2.5 sm:gap-3.5">
        
        {/* DB-Restricted Month & Year Selector Pill */}
        <div ref={monthMenuRef} className="relative flex items-center bg-white/95 border border-slate-200/90 rounded-full px-1 py-0.5 shadow-2xs text-xs">
          <button
            type="button"
            onClick={() => canGoPrev && handleSelectMonth(availableMonths[currentMonthIdx - 1])}
            disabled={!canGoPrev}
            className={`p-1 rounded-full transition-colors ${
              canGoPrev
                ? 'text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 cursor-pointer'
                : 'text-slate-300 cursor-not-allowed'
            }`}
            title={canGoPrev ? `Previous: ${availableMonths[currentMonthIdx - 1].label}` : 'No earlier data in DB'}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (availableMonths.length > 0) setMonthMenuOpen(prev => !prev);
            }}
            className="flex items-center space-x-1.5 px-2 py-0.5 rounded-full hover:bg-slate-50 transition-colors cursor-pointer select-none"
            title="Select Month & Year (DB available range)"
          >
            <Calendar className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span className="text-slate-800 font-bold whitespace-nowrap">{displayMonthLabel || 'Select Month'}</span>
            {availableMonths.length > 0 && (
              <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${monthMenuOpen ? 'rotate-180 text-indigo-600' : ''}`} />
            )}
          </button>

          <button
            type="button"
            onClick={() => canGoNext && handleSelectMonth(availableMonths[currentMonthIdx + 1])}
            disabled={!canGoNext}
            className={`p-1 rounded-full transition-colors ${
              canGoNext
                ? 'text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 cursor-pointer'
                : 'text-slate-300 cursor-not-allowed'
            }`}
            title={canGoNext ? `Next: ${availableMonths[currentMonthIdx + 1].label}` : 'Latest available month in DB'}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          {monthMenuOpen && availableMonths.length > 0 && (
            <div
              className="absolute right-0 top-full mt-2 w-56 bg-white rounded-2xl shadow-xl border border-slate-200/90 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 mb-1">
                Available DB Months
              </div>
              {[...availableMonths].reverse().map(m => {
                const isSelected = m.month === currentMonthKey;
                return (
                  <button
                    key={m.month}
                    type="button"
                    onClick={() => handleSelectMonth(m)}
                    className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-50 text-indigo-800 font-bold'
                        : 'text-slate-700 hover:bg-slate-50 font-medium'
                    }`}
                  >
                    <div>
                      <div>{m.label}</div>
                      <div className="text-[10px] text-slate-400 font-normal">
                        {formatDateDisplay(m.min_date)} to {formatDateDisplay(m.max_date)}
                      </div>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-indigo-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Action Buttons (Restricted for SuperAdmin and HR) */}
        {!isEmployee && (
          <button 
            onClick={onOpenExport || onOpenUpload}
            className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-300 text-slate-700 hover:text-indigo-800 text-xs font-semibold transition-all shadow-2xs cursor-pointer"
            title="Export Attendance and Payroll Reports"
          >
            <Download className="w-3.5 h-3.5 text-indigo-600" />
            <span className="hidden sm:inline">Export CSV</span>
          </button>
        )}

        {/* CleanMax User Dropdown Menu */}
        <div ref={menuRef} className="relative inline-block">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setUserMenuOpen(prev => !prev);
            }}
            className={`flex items-center gap-2 p-1 sm:py-1 sm:pr-2.5 sm:pl-1 rounded-full border transition-all cursor-pointer outline-none ${
              userMenuOpen
                ? "bg-indigo-50 border-indigo-300 shadow-xs"
                : "bg-white hover:bg-slate-50 border-slate-200"
            }`}
          >
            <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 font-bold text-xs ${avatarBg}`}>
              {currentUser?.avatar || 'VD'}
            </div>
            <div className="text-left hidden md:flex flex-col justify-center">
              <span className="text-xs font-bold text-slate-800 leading-tight max-w-[120px] truncate">
                {currentUser?.name || 'User'}
              </span>
              <span className="text-[10px] font-semibold text-indigo-700 leading-tight truncate max-w-[120px]">
                {currentUser?.department || 'Attendance'}
              </span>
            </div>
            <ChevronDown
              size={13}
              className={`text-slate-400 transition-transform duration-200 mr-0.5 ${userMenuOpen ? "rotate-180" : ""}`}
            />
          </button>

          {userMenuOpen && (
            <div
              className="absolute right-0 top-[calc(100%+6px)] w-60 bg-white border border-slate-200/90 rounded-2xl p-2 shadow-xl z-[200] animate-in fade-in duration-100"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Profile Card */}
              <div className="px-3 py-2.5 border-b border-slate-100 mb-1.5">
                <div className="text-xs font-bold text-slate-900">{currentUser?.name}</div>
                <div className="text-[10px] text-slate-500 truncate">{currentUser?.email}</div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${roleBadgeStyle}`}>
                    {currentUser?.role === 'superadmin' ? 'Super Admin' : currentUser?.role === 'hr' ? 'HR Manager' : 'Employee'}
                  </span>
                  <span className="text-[9px] text-slate-400 font-mono">
                    {currentUser?.employee_id || 'ID: 001'}
                  </span>
                </div>
              </div>

              {/* Fast Persona Switcher Pills */}
              <div className="px-2 py-1.5 bg-slate-50 rounded-xl mb-1.5 border border-slate-100">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1">
                  <Sparkles size={11} className="text-amber-500" />
                  <span>Switch Role Persona</span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => { onSwitchPersona && onSwitchPersona('superadmin'); setUserMenuOpen(false); }}
                    className={`py-1 text-[10px] font-bold rounded-lg border text-center transition-colors cursor-pointer ${
                      isSuperAdmin ? 'bg-purple-100 text-purple-900 border-purple-300' : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    Admin
                  </button>
                  <button
                    type="button"
                    onClick={() => { onSwitchPersona && onSwitchPersona('hr'); setUserMenuOpen(false); }}
                    className={`py-1 text-[10px] font-bold rounded-lg border text-center transition-colors cursor-pointer ${
                      isHR ? 'bg-blue-100 text-blue-900 border-blue-300' : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    HR
                  </button>
                  <button
                    type="button"
                    onClick={() => { onSwitchPersona && onSwitchPersona('employee'); setUserMenuOpen(false); }}
                    className={`py-1 text-[10px] font-bold rounded-lg border text-center transition-colors cursor-pointer ${
                      isEmployee ? 'bg-emerald-100 text-emerald-900 border-emerald-300' : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    Employee
                  </button>
                </div>
              </div>

              {/* Management items — Admin + HR can edit shift rules */}
              {(isSuperAdmin || isHR) && (
                <button
                  type="button"
                  onClick={() => { setUserMenuOpen(false); onOpenSettings(); }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 text-slate-700 hover:bg-slate-50 rounded-xl font-medium text-xs cursor-pointer transition-colors"
                >
                  <Sliders size={14} className="text-slate-500" />
                  <span>Shift Rules & Policy Engine</span>
                </button>
              )}

              {!isEmployee && (
                <button
                  type="button"
                  onClick={() => { setUserMenuOpen(false); (onOpenExport || onOpenUpload)(); }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 text-slate-700 hover:bg-slate-50 rounded-xl font-medium text-xs cursor-pointer transition-colors"
                >
                  <Download size={14} className="text-slate-500" />
                  <span>Export Reports & CSV</span>
                </button>
              )}

              {/* Sign Out */}
              <div className="pt-1 mt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => { setUserMenuOpen(false); onSignOut && onSignOut(); }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 text-rose-600 hover:bg-rose-50 rounded-xl font-bold text-xs cursor-pointer transition-colors"
                >
                  <LogOut size={14} />
                  <span>Sign Out</span>
                </button>
              </div>

            </div>
          )}
        </div>

      </div>

    </header>
  );
}
