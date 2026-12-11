import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  ShieldCheck, 
  ShieldAlert, 
  Laptop, 
  Smartphone,
  AlertTriangle, 
  AlertCircle,
  CheckCircle2, 
  Clock, 
  Search, 
  X, 
  Globe,
  Cpu,
} from 'lucide-react';
import { api } from '../services/api';
import { formatDateDisplay } from '../utils/dateFormat';
import DateDayPicker from '../components/DateDayPicker';
import Lightfall from '../components/Lightfall';

function unwrapCleanMaxLabel(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/^CleanMax Device\s*\((.+)\)$/i);
  return (m ? m[1] : s).trim();
}

function uniqueText(...parts) {
  const out = [];
  for (const p of parts) {
    const t = String(p || '').trim();
    if (!t) continue;
    const key = t.toLowerCase();
    const overlapIdx = out.findIndex((o) => {
      const ol = o.toLowerCase();
      return ol === key || ol.includes(key) || key.includes(ol);
    });
    if (overlapIdx === -1) {
      out.push(t);
      continue;
    }
    // Keep the more informative (longer) variant only
    if (t.length > out[overlapIdx].length) out[overlapIdx] = t;
  }
  return out;
}

export default function BuddyPunchPrevention({
  dailyRecords = [],
  selectedDate,
  availableDates = [],
  onDateChange,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all'); // all | compliance | buddy_punch
  const [inspectingRecord, setInspectingRecord] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(false);
  const activeDate = selectedDate || new Date().toISOString().slice(0, 10);

  // Load day-wide compliance alerts (not limited to Punch In/Out page)
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.getBuddyPunchIncidents(activeDate)
      .then((rows) => {
        if (!cancelled) setIncidents(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!cancelled) setIncidents([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [activeDate]);

  // Close modal on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setInspectingRecord(null);
    };
    if (inspectingRecord) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [inspectingRecord]);

  // Day-wide flagged-only incidents from /attendance/buddy-punch
  const compiledRecords = (incidents || []).map((inc) => {
    const name = inc.employee_name || 'Unknown';
    const detected = inc.detected_device || {};
    const assigned = inc.assigned_device || {};
    const assignedParts = uniqueText(
      unwrapCleanMaxLabel(assigned.model),
      unwrapCleanMaxLabel(assigned.id),
    );
    const assignedPrimary = assignedParts[0] || 'No assigned Intune serial';
    const assignedSecondary = assignedParts[1] || null;
    const reason = detected.reason || inc.delta_note || inc.audit_explanation || inc.type || 'Compliance alert';
    const osOrModel = (inc.device_os || detected.model || '').trim();
    // Prefer the human reason first; only add OS/model when it adds new info
    const detectedLines = uniqueText(
      reason,
      osOrModel && !String(reason).toLowerCase().includes(String(osOrModel).toLowerCase())
        ? osOrModel
        : null,
      inc.type && inc.type !== reason ? inc.type : null,
    );
    const category = (inc.category || (
      String(inc.type || '').toLowerCase().includes('buddy') ? 'buddy_punch' : 'compliance'
    )).toLowerCase();
    return {
      id: inc.employee_id || inc.id,
      name,
      department: inc.department || '—',
      punch_time: inc.punch_time || '—',
      ip_address: inc.ip_address || '—',
      assigned_primary: assignedPrimary,
      assigned_secondary: assignedSecondary,
      detected_primary: detectedLines[0] || 'Flagged device',
      detected_secondary: detectedLines[1] || null,
      anomaly_type: inc.type || 'Device Compliance Alert',
      anomaly_note: reason,
      severity: inc.severity || 'Medium',
      category,
      device_owner_upn: inc.device_owner_upn || detected.owner_upn || null,
      signer_upn: inc.signer_upn || null,
    };
  });

  // Fallback: if API empty, derive flagged rows from current Punch In/Out page payload
  const fallbackFlagged = (!compiledRecords.length && Array.isArray(dailyRecords) ? dailyRecords : [])
    .filter(r => r.device_trust_status === 'flagged_unmanaged' || r.buddy_punch_flag)
    .map(record => {
      const flagInfo = record.buddy_punch_flag || {};
      const assignedParts = uniqueText(
        unwrapCleanMaxLabel(record.assigned_device_name),
        unwrapCleanMaxLabel(record.assigned_device_id),
      );
      const reason = flagInfo.host_employee || (record.anomalies || [])[0] || flagInfo.type || 'Device compliance alert';
      const os = (record.device_os || '').trim();
      const lines = uniqueText(
        reason,
        os && !String(reason).toLowerCase().includes(os.toLowerCase()) ? os : null,
        flagInfo.type && flagInfo.type !== reason ? flagInfo.type : null,
      );
      const category = (flagInfo.category || (
        String(flagInfo.type || '').toLowerCase().includes('buddy') ? 'buddy_punch' : 'compliance'
      )).toLowerCase();
      return {
        id: record.employee_id,
        name: record.employee_name,
        department: record.department,
        punch_time: record.punch_in || '—',
        ip_address: record.primary_ip || '—',
        assigned_primary: assignedParts[0] || 'No assigned Intune serial',
        assigned_secondary: assignedParts[1] || null,
        detected_primary: lines[0] || 'Flagged device',
        detected_secondary: lines[1] || null,
        anomaly_type: flagInfo.type || 'Device Compliance Alert',
        anomaly_note: reason,
        category,
        device_owner_upn: flagInfo.device_owner_upn || null,
        signer_upn: flagInfo.signer_upn || null,
      };
    });

  const alertRecords = compiledRecords.length ? compiledRecords : fallbackFlagged;
  const complianceCount = alertRecords.filter((r) => r.category !== 'buddy_punch').length;
  const buddyCount = alertRecords.filter((r) => r.category === 'buddy_punch').length;
  const flaggedCount = alertRecords.length;

  const filteredRecords = alertRecords.filter(rec => {
    if (categoryFilter === 'compliance' && rec.category === 'buddy_punch') return false;
    if (categoryFilter === 'buddy_punch' && rec.category !== 'buddy_punch') return false;
    const q = searchQuery.toLowerCase();
    if (!q) return true;
    return (
      rec.name.toLowerCase().includes(q) ||
      String(rec.id).toLowerCase().includes(q) ||
      (rec.department || '').toLowerCase().includes(q) ||
      (rec.assigned_primary || '').toLowerCase().includes(q) ||
      (rec.detected_primary || '').toLowerCase().includes(q) ||
      (rec.detected_secondary || '').toLowerCase().includes(q) ||
      (rec.anomaly_type || '').toLowerCase().includes(q) ||
      (rec.device_owner_upn || '').toLowerCase().includes(q) ||
      (rec.signer_upn || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4 mb-6">
      
      {/* CleanMax DPR Unified Panel Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        
        {/* Top Search & Filter Toolbar matching CleanMax DPR ProjectListPage */}
        <div className="px-3.5 py-2.5 sm:px-4 border-b border-slate-200/80 bg-white/50 flex flex-col md:flex-row md:items-center justify-between gap-2.5 xl:gap-4 shrink-0">
          
          {/* 1. Left: Search Input in CleanMax DPR style */}
          <div className="relative flex-1 min-w-[180px] max-w-xs lg:max-w-sm">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by employee, device, or anomaly..."
              className="w-full pl-8.5 pr-8 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 bg-slate-50/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition-all font-medium"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 border-none bg-transparent cursor-pointer"
                title="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Category filters: Compliance vs Buddy Punch */}
          <div className="inline-flex items-center gap-1.5 shrink-0 flex-wrap">
            {[
              { key: 'all', label: 'All', count: flaggedCount, active: 'bg-slate-800 text-white border-slate-800', idle: 'bg-white text-slate-600 border-slate-200 hover:border-slate-300' },
              { key: 'compliance', label: 'Compliance', count: complianceCount, active: 'bg-amber-600 text-white border-amber-600', idle: 'bg-amber-50/80 text-amber-900 border-amber-200 hover:border-amber-300' },
              { key: 'buddy_punch', label: 'Buddy Punch', count: buddyCount, active: 'bg-rose-700 text-white border-rose-700', idle: 'bg-rose-50/80 text-rose-900 border-rose-200 hover:border-rose-300' },
            ].map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => setCategoryFilter(chip.key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  categoryFilter === chip.key ? chip.active : chip.idle
                }`}
              >
                {chip.label}
                <span className={`text-[0.65rem] px-1.5 py-0.2 rounded-full font-bold ${
                  categoryFilter === chip.key ? 'bg-white/20 text-inherit' : 'bg-white/90 text-slate-700 border border-slate-200/60'
                }`}>
                  {loading ? '…' : chip.count}
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 font-medium shrink-0">
            <DateDayPicker
              selectedDate={activeDate}
              availableDates={availableDates}
              onDateChange={onDateChange}
              title="Filter Device Compliance by day"
            />
          </div>

        </div>

        {/* CleanMax DPR Enterprise Data Table */}
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/90 text-slate-600 font-bold uppercase text-[0.68rem] tracking-wider border-b border-slate-200">
                <th className="py-2.5 px-3.5">Employee</th>
                <th className="py-2.5 px-3.5">Category</th>
                <th className="py-2.5 px-3.5">Punch Time</th>
                <th className="py-2.5 px-3.5">Authorized Device</th>
                <th className="py-2.5 px-3.5 min-w-[240px]">Detected Issue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100/90">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan="5" className="py-12 text-center text-slate-500 text-xs font-medium">
                    {loading ? (
                      <span className="text-slate-500">Loading device alerts…</span>
                    ) : flaggedCount === 0 ? (
                      <div className="flex flex-col items-center justify-center gap-1.5 py-4">
                        <ShieldCheck className="w-8 h-8 text-emerald-500 stroke-[1.5]" />
                        <span className="font-semibold text-slate-700 text-sm">No device alerts</span>
                        <span className="text-slate-400 text-xs">No compliance or buddy-punch flags on {formatDateDisplay(activeDate)}.</span>
                      </div>
                    ) : (
                      'No matching alerts for this filter / search.'
                    )}
                  </td>
                </tr>
              ) : (
                filteredRecords.map(rec => {
                  const issueTitle = [rec.detected_primary, rec.detected_secondary]
                    .filter(Boolean)
                    .join(' — ');
                  const isBuddy = rec.category === 'buddy_punch';

                  return (
                    <tr 
                      key={rec.id}
                      onClick={() => setInspectingRecord(rec)}
                      className={`transition-colors border-b border-slate-100/80 cursor-pointer ${
                        isBuddy ? 'hover:bg-rose-50/50' : 'hover:bg-emerald-50/40'
                      }`}
                      title="Click for full details"
                    >
                      <td className="py-3 px-3.5">
                        <div className="font-bold text-slate-900 text-xs leading-snug">
                          {rec.name}
                        </div>
                        <div className="text-[0.7rem] text-slate-400 font-medium mt-0.5">
                          {rec.department}
                        </div>
                      </td>

                      <td className="py-3 px-3.5 whitespace-nowrap">
                        {isBuddy ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-rose-800 bg-rose-50 border border-rose-200/90 px-2 py-0.5 rounded-md">
                            <ShieldAlert size={11} className="shrink-0" />
                            Buddy Punch
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-amber-900 bg-amber-50 border border-amber-200/90 px-2 py-0.5 rounded-md">
                            <AlertTriangle size={11} className="shrink-0" />
                            Compliance
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="font-semibold text-slate-800 text-xs flex items-center gap-1.5">
                          <Clock size={13} className="text-emerald-600/80 shrink-0" />
                          <span className="font-mono">{rec.punch_time}</span>
                        </div>
                      </td>

                      <td className="py-3 px-3.5">
                        <div className="flex items-start gap-1.5">
                          <Laptop size={13} className="text-slate-400 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800 text-xs whitespace-normal break-words">
                              {rec.assigned_primary}
                            </div>
                            {rec.assigned_secondary && (
                              <code className="text-[0.68rem] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200/60 inline-block mt-1">
                                {rec.assigned_secondary}
                              </code>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3.5 align-top max-w-sm">
                        <div
                          className="font-semibold text-slate-900 text-xs whitespace-normal break-words"
                          title={issueTitle}
                        >
                          {rec.detected_primary}
                        </div>
                        {rec.detected_secondary && (
                          <span
                            className="text-[0.7rem] block mt-1 whitespace-normal break-words leading-snug text-amber-800/90 font-medium"
                            title={rec.detected_secondary}
                          >
                            {rec.detected_secondary}
                          </span>
                        )}
                        {rec.anomaly_type
                          && rec.anomaly_type !== rec.detected_primary
                          && rec.anomaly_type !== rec.detected_secondary
                          && !String(rec.detected_primary || '').toLowerCase().includes(String(rec.anomaly_type).toLowerCase())
                          && (
                          <span className="inline-flex mt-1.5 text-[9px] font-bold uppercase tracking-wide text-rose-800 bg-rose-50 border border-rose-200/80 px-1.5 py-0.5 rounded-md">
                            {rec.anomaly_type}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

      </div>

      {/* Device compliance / buddy-punch detail modal */}
      {inspectingRecord && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 overflow-y-auto animate-in fade-in duration-150"
          onClick={() => setInspectingRecord(null)}
        >
          <div
            className="relative w-full max-w-lg my-auto overflow-hidden border border-white/10 bg-black text-white shadow-2xl animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pointer-events-none absolute inset-0 z-0" aria-hidden>
              <div style={{ width: '100%', height: '100%', position: 'relative' }}>
                <Lightfall
                  colors={['#ffffff']}
                  backgroundColor="#000000"
                  speed={0.18}
                  streakCount={1}
                  streakWidth={0.55}
                  twinkle={0.15}
                  backgroundGlow={0.06}
                  headGlow={0.45}
                  bloom={0.2}
                  mouseInteraction={false}
                  holdToWarp={false}
                  intro={false}
                  streakLength={1}
                  density={0.28}
                  glow={0.55}
                  depth={0.35}
                  zoom={3}
                  lens={0.25}
                  fade={0.15}
                  lightMode={false}
                  dpr={1}
                />
              </div>
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.72) 45%, rgba(0,0,0,0.82) 100%)',
                }}
              />
            </div>

            {(() => {
              const isBuddy = inspectingRecord.category === 'buddy_punch';
              const issueLines = uniqueText(
                inspectingRecord.detected_primary,
                inspectingRecord.detected_secondary,
                inspectingRecord.anomaly_note,
                inspectingRecord.anomaly_type,
              );
              const issueTitle = issueLines[0] || (isBuddy ? 'Buddy punch suspected' : 'Compliance alert');
              const issueDetail = issueLines.slice(1).join(' · ') || null;
              const detectedBlob = `${inspectingRecord.detected_primary || ''} ${inspectingRecord.detected_secondary || ''}`.toLowerCase();
              const isMobile = /iphone|android|mobile|safari|ios/.test(detectedBlob);

              return (
                <>
                  <div className="relative z-10 flex items-start justify-between gap-4 border-b border-white/10 px-5 py-4">
                    <div className="min-w-0">
                      <p className="m-0 text-[10px] font-medium uppercase tracking-[0.18em] text-zinc-400">
                        {isBuddy ? 'Buddy punch detail' : 'Device compliance detail'}
                      </p>
                      <h3 className="mt-1.5 mb-0 truncate text-xl font-semibold tracking-tight text-white drop-shadow-sm">
                        {inspectingRecord.name}
                      </h3>
                      <p className="mt-1 mb-0 text-[13px] text-zinc-400">
                        {inspectingRecord.department || '—'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInspectingRecord(null)}
                      className="flex h-8 w-8 shrink-0 items-center justify-center text-zinc-400 transition hover:text-white"
                      title="Close"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <div className="relative z-10 space-y-6 px-5 py-5 max-h-[70vh] overflow-y-auto no-scrollbar">
                    <div
                      className={`border-l-2 pl-3 ${
                        isBuddy ? 'border-rose-400/80' : 'border-amber-400/80'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13px] font-semibold text-white">{issueTitle}</span>
                        <span
                          className={`text-[10px] font-semibold uppercase tracking-wider ${
                            isBuddy ? 'text-rose-400' : 'text-amber-400'
                          }`}
                        >
                          {isBuddy ? 'Buddy punch' : 'Compliance'}
                        </span>
                      </div>
                      {issueDetail && (
                        <p className={`mt-1 mb-0 text-[12px] leading-relaxed ${isBuddy ? 'text-rose-200/90' : 'text-amber-200/90'}`}>
                          {issueDetail}
                        </p>
                      )}
                      {isBuddy && (inspectingRecord.signer_upn || inspectingRecord.device_owner_upn) && (
                        <p className="mt-2 mb-0 font-mono text-[11px] text-zinc-400">
                          {inspectingRecord.signer_upn || 'signer?'}
                          {' → used device of → '}
                          {inspectingRecord.device_owner_upn || 'owner?'}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                      <div>
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                            <Laptop size={12} className="text-emerald-400" />
                            Authorized device
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                            <CheckCircle2 size={11} /> Assigned
                          </span>
                        </div>
                        <p className="m-0 text-[14px] font-semibold break-words text-white">
                          {inspectingRecord.assigned_primary}
                        </p>
                        {inspectingRecord.assigned_secondary && (
                          <p className="mt-1.5 mb-0 flex items-start gap-1.5 font-mono text-[11px] text-zinc-500">
                            <Cpu size={11} className="mt-0.5 shrink-0" />
                            <span className="break-all">{inspectingRecord.assigned_secondary}</span>
                          </p>
                        )}
                        <p className="mt-3 mb-0 inline-flex items-center gap-1.5 text-[11px] text-emerald-400/90">
                          <ShieldCheck size={12} />
                          Intune-registered asset
                        </p>
                      </div>

                      <div>
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                            {isMobile ? (
                              <Smartphone size={12} className="text-amber-400" />
                            ) : (
                              <Laptop size={12} className="text-amber-400" />
                            )}
                            Detected issue
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-400">
                            <AlertCircle size={11} /> Flagged
                          </span>
                        </div>
                        <p className="m-0 text-[14px] font-semibold break-words text-white">
                          {inspectingRecord.detected_primary}
                        </p>
                        {inspectingRecord.detected_secondary && (
                          <p className="mt-1.5 mb-0 flex items-start gap-1.5 text-[11px] leading-snug text-amber-200/85">
                            <AlertTriangle size={11} className="mt-0.5 shrink-0" />
                            <span className="break-words">{inspectingRecord.detected_secondary}</span>
                          </p>
                        )}
                        <p className="mt-3 mb-0 inline-flex items-start gap-1.5 text-[11px] text-zinc-500">
                          <ShieldAlert size={12} className="mt-0.5 shrink-0 text-amber-400" />
                          <span className="break-words">
                            {inspectingRecord.anomaly_type || 'Device compliance alert'}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="space-y-0 border-t border-white/10 pt-1">
                      <div className="flex items-center justify-between gap-3 border-b border-white/5 py-2.5">
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500">
                          <Clock size={13} />
                          Punch timestamp
                        </span>
                        <span className="font-mono text-[12px] font-semibold tabular-nums text-white">
                          {inspectingRecord.punch_time}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 py-2.5">
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500">
                          <Globe size={13} />
                          Network IP
                        </span>
                        <span className="font-mono text-[12px] font-semibold text-white">
                          {inspectingRecord.ip_address}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="relative z-10 flex justify-end border-t border-white/10 px-5 py-3">
                    <button
                      type="button"
                      onClick={() => setInspectingRecord(null)}
                      className="inline-flex h-9 items-center bg-white px-4 text-xs font-semibold text-black transition hover:bg-zinc-200"
                    >
                      Close
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>,
        document.body
      )}

    </div>
  );
}
