import React, { useState } from 'react';
import {
  Users,
  UserCheck,
  Clock,
  Building2,
  CheckCircle2,
  MapPin,
} from 'lucide-react';
import { WavePanel } from './SoftCardWaves';

function PresentAbsentCard({ kpis }) {
  const [hovered, setHovered] = useState(null);

  const total = kpis.total_employees || 15;
  const present = kpis.present_today ?? 0;
  const absent = Math.max(0, total - present);
  const wfo = kpis.wfo_count ?? Math.min(present, 11);
  const wfh = kpis.wfh_count ?? Math.max(0, present - wfo);

  const presentPct = total > 0 ? Math.round((present / total) * 100) : 0;
  const absentPct = total > 0 ? Math.round((absent / total) * 100) : 0;
  const wfoPct = total > 0 ? Math.round((wfo / total) * 100) : 0;
  const wfhPct = total > 0 ? Math.round((wfh / total) * 100) : 0;

  let displayNumber = present;
  let displayLabel = 'PRESENT';
  let displaySub = `${presentPct}% Rate`;
  let numberColor = 'text-slate-900';
  let labelColor = 'text-slate-700';

  if (hovered === 'absent') {
    displayNumber = absent;
    displayLabel = 'ABSENT';
    displaySub = `${absentPct}% of Roster`;
    numberColor = 'text-rose-600';
    labelColor = 'text-rose-700';
  } else if (hovered === 'wfo') {
    displayNumber = wfo;
    displayLabel = 'OFFICE (WFO)';
    displaySub = `${wfoPct}% of Total`;
    numberColor = 'text-emerald-700';
    labelColor = 'text-emerald-800';
  } else if (hovered === 'wfh') {
    displayNumber = wfh;
    displayLabel = 'HOME (WFH)';
    displaySub = `${wfhPct}% of Total`;
    numberColor = 'text-blue-700';
    labelColor = 'text-blue-800';
  }

  const radius = 37;
  const circumference = 2 * Math.PI * radius;

  const segments = [];
  if (wfo > 0) segments.push({ id: 'wfo', count: wfo, color: '#059669', label: 'Office' });
  if (wfh > 0) segments.push({ id: 'wfh', count: wfh, color: '#2563eb', label: 'WFH' });
  if (absent > 0) segments.push({ id: 'absent', count: absent, color: '#f43f5e', label: 'Absent' });

  const gap = segments.length > 1 ? 3.5 : 0;
  const totalGaps = segments.length * gap;
  const usableCircumference = Math.max(0, circumference - totalGaps);

  let currentOffset = 0;
  const renderedSegments = segments.map((seg) => {
    const fraction = total > 0 ? seg.count / total : 0;
    const arcLen = fraction * usableCircumference;
    const dashArray = `${Math.max(0.1, arcLen)} ${circumference}`;
    const offset = currentOffset;
    const rotation = -90 + (offset / circumference) * 360;
    currentOffset += arcLen + gap;

    const isHovered = hovered === seg.id || (hovered === 'present' && (seg.id === 'wfo' || seg.id === 'wfh'));
    const isOtherHovered = hovered && !isHovered;
    const pct = total > 0 ? Math.round((seg.count / total) * 100) : 0;

    return {
      ...seg,
      dashArray,
      rotation,
      pct,
      strokeWidth: isHovered ? 13 : 11,
      opacity: isOtherHovered ? 0.35 : 1,
    };
  });

  return (
    <WavePanel className="rounded-2xl p-3 shadow-2xs hover:shadow-xs transition-all" waves={false}>
      <div className="flex flex-col justify-between h-full">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            PRESENT TODAY
          </span>
          <div
            className={`w-6 h-6 rounded-lg flex items-center justify-center border transition-colors ${
              hovered === 'absent'
                ? 'bg-rose-100 text-rose-800 border-rose-200'
                : 'bg-emerald-100 text-emerald-800 border-emerald-200'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
          </div>
        </div>

        <div className="relative my-1 flex items-center justify-center">
          <svg
            className="w-[104px] h-[104px] drop-shadow-2xs overflow-visible"
            viewBox="0 0 100 100"
            onMouseLeave={() => setHovered(null)}
          >
            <circle
              cx="50"
              cy="50"
              r={radius}
              className="stroke-slate-100"
              strokeWidth="11"
              fill="none"
            />
            {renderedSegments.map((seg) => (
              <circle
                key={seg.id}
                cx="50"
                cy="50"
                r={radius}
                stroke={seg.color}
                strokeWidth={seg.strokeWidth}
                strokeDasharray={seg.dashArray}
                strokeDashoffset="0"
                transform={`rotate(${seg.rotation} 50 50)`}
                fill="none"
                className="transition-all duration-200 cursor-pointer pointer-events-auto"
                style={{ opacity: seg.opacity }}
                onMouseEnter={() => setHovered(seg.id)}
                onMouseLeave={() => setHovered(null)}
              >
                <title>
                  {seg.label}: {seg.count} ({seg.pct}%)
                </title>
              </circle>
            ))}
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none select-none text-center px-1">
            <span className={`text-[21px] font-black tracking-tight leading-none transition-colors duration-150 ${numberColor}`}>
              {displayNumber}
            </span>
            <span className={`text-[9px] font-extrabold uppercase tracking-wider leading-tight mt-1 transition-colors duration-150 ${labelColor}`}>
              {displayLabel}
            </span>
            <span className="text-[8px] font-semibold text-slate-400 leading-tight mt-0.5 max-w-[62px] truncate">
              {displaySub}
            </span>
          </div>
        </div>
      </div>
    </WavePanel>
  );
}

export default function KpiCards({ kpis, selectedDate }) {
  if (!kpis) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mb-5 animate-pulse">
        {Array.from({ length: 4 }).map((_, i) => (
          <WavePanel key={i} className="rounded-2xl p-4 h-[104px]" waves={false}>
            <div className="h-3 w-20 bg-slate-200 rounded mb-3" />
            <div className="h-7 w-16 bg-slate-100 rounded" />
          </WavePanel>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mb-5">
      <WavePanel className="rounded-2xl p-4 shadow-2xs hover:shadow-xs transition-all" waves={false}>
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Workforce
          </span>
          <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-100">
            <Users className="w-4 h-4" />
          </div>
        </div>
        <div className="mt-2.5 flex items-baseline space-x-2">
          <span className="text-2xl font-black text-slate-900 tracking-tight">{kpis.total_employees}</span>
          <span className="text-xs text-slate-400 font-medium">Headcount</span>
        </div>
        <div className="mt-2 text-[11px] text-emerald-700 font-bold flex items-center space-x-1">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          <span>Active Roster</span>
        </div>
      </WavePanel>

      <PresentAbsentCard kpis={kpis} selectedDate={selectedDate} />

      <WavePanel className="rounded-2xl p-4 shadow-2xs hover:shadow-xs transition-all" waves={false}>
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Punctuality
          </span>
          <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center border border-amber-100">
            <Clock className="w-4 h-4" />
          </div>
        </div>
        <div className="mt-2.5 flex items-baseline space-x-1.5">
          <span className="text-2xl font-black text-slate-900 tracking-tight">{kpis.on_time_count}</span>
          <span className="text-xs text-slate-400 font-medium">on-time</span>
        </div>
        <div className="mt-2 flex items-center space-x-2 text-[11px]">
          <span className="px-2 py-0.5 rounded-full font-bold bg-amber-50 text-amber-800 border border-amber-200">
            {kpis.late_count} Late Check-in{kpis.late_count !== 1 ? 's' : ''}
          </span>
        </div>
        {kpis.wfo_on_time !== undefined && kpis.wfo_on_time !== null && (
          <div className="mt-1.5 text-[10px] text-slate-400 font-medium truncate">
            Office: {kpis.wfo_on_time} on-time ({kpis.wfo_late || 0} late)
          </div>
        )}
      </WavePanel>

      <WavePanel className="rounded-2xl p-4 shadow-2xs hover:shadow-xs transition-all" waves={false}>
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Work Mode
          </span>
          <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center border border-blue-100">
            <Building2 className="w-4 h-4" />
          </div>
        </div>
        <div className="mt-2.5 flex items-baseline justify-between">
          <div>
            <span className="text-xl font-black text-slate-900">{kpis.wfo_count}</span>
            <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">WFO</span>
          </div>
          <div className="text-right">
            <span className="text-xl font-black text-blue-600">{kpis.wfh_count}</span>
            <span className="text-[10px] text-blue-600/80 font-bold block uppercase tracking-wider">WFH</span>
          </div>
        </div>
        <div className="mt-2 text-[10px] text-slate-400 flex items-center space-x-1">
          <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
          <span className="truncate">Subnet verified</span>
        </div>
      </WavePanel>
    </div>
  );
}
