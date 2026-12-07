import React, { useState, useEffect, useRef } from 'react';
import { Calendar, ChevronDown, Check } from 'lucide-react';
import { formatDateDisplay } from '../utils/dateFormat';

/**
 * Smooth custom day picker. Values stay YYYY-MM-DD for API;
 * labels render as DD-MM-YYYY. Menu width always matches the trigger.
 */
export default function DateDayPicker({
  selectedDate = '',
  availableDates = [],
  onDateChange,
  title = 'Select day',
  className = '',
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const dates = [...(availableDates || [])].reverse();

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!dates.length || !onDateChange) return null;

  return (
    <div ref={rootRef} className={`relative inline-flex ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={title}
        className="flex items-center gap-1.5 bg-white border border-emerald-200/90 rounded-xl px-2.5 py-1 shadow-2xs text-xs hover:border-emerald-300 hover:bg-emerald-50/40 transition-colors cursor-pointer"
      >
        <Calendar className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span className="text-slate-800 font-bold whitespace-nowrap font-mono">
          {formatDateDisplay(selectedDate) || 'Select date'}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
            open ? 'rotate-180 text-emerald-600' : ''
          }`}
        />
      </button>

      {open && (
        <div
          className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-xl shadow-xl border border-slate-200/90 z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-2 py-1.5 text-[9px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 bg-slate-50/80 truncate">
            Available days
          </div>
          <div className="max-h-56 overflow-y-auto overscroll-contain py-0.5">
            {dates.map((d) => {
              const selected = d === selectedDate;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    onDateChange(d);
                    setOpen(false);
                  }}
                  className={`relative w-full text-left px-2 py-1.5 text-[11px] flex items-center transition-colors cursor-pointer font-mono ${
                    selected
                      ? 'bg-emerald-50 text-emerald-800 font-bold'
                      : 'text-slate-700 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <span className="truncate pr-4">{formatDateDisplay(d)}</span>
                  {selected && (
                    <Check className="w-3 h-3 text-emerald-600 absolute right-1.5 top-1/2 -translate-y-1/2" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
