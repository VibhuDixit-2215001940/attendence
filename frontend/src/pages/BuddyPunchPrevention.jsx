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

      {/* CleanMax DPR Forensic Review Modal */}
      {inspectingRecord && createPortal(
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40"
          onClick={() => setInspectingRecord(null)}
        >
          <div 
            className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            
            {/* Modal Header — close via X only */}
            <div className="bg-[#192b1e] text-white px-5 py-4 flex items-center justify-between border-b-2 border-emerald-500 shrink-0">
              <div>
                <div className="flex items-center gap-1.5">
                  <ShieldAlert size={13} className="text-emerald-400" />
                  <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">
                    {inspectingRecord.category === 'buddy_punch' ? 'Buddy Punch Detail' : 'Device Compliance Detail'}
                  </span>
                </div>
                <h3 className="text-base font-bold text-white tracking-tight leading-tight mt-0.5">
                  {inspectingRecord.name}
                </h3>
                <p className="text-[11px] text-slate-300 font-medium">
                  {inspectingRecord.department}
                </p>
              </div>
              <button 
                onClick={() => setInspectingRecord(null)}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition-colors"
                title="Close (Esc)"
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4.5 space-y-3.5 overflow-y-auto no-scrollbar">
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
                    <div className={`p-3 rounded-xl border flex items-start gap-3 ${
                      isBuddy ? 'bg-rose-50/80 border-rose-200/90' : 'bg-amber-50/80 border-amber-200/90'
                    }`}>
                      <div className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 shadow-2xs ${
                        isBuddy
                          ? 'bg-rose-100/90 border-rose-200 text-rose-700'
                          : 'bg-amber-100/90 border-amber-200 text-amber-700'
                      }`}>
                        {isBuddy ? <ShieldAlert size={14} /> : <AlertTriangle size={14} />}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-xs font-bold ${isBuddy ? 'text-rose-900' : 'text-amber-900'}`}>
                            {issueTitle}
                          </span>
                          <span className={`text-[10px] uppercase font-semibold px-1.5 py-0.2 rounded font-mono ${
                            isBuddy
                              ? 'bg-rose-200/60 text-rose-900'
                              : 'bg-amber-200/60 text-amber-900'
                          }`}>
                            {isBuddy ? 'Buddy Punch' : 'Compliance'}
                          </span>
                        </div>
                        {issueDetail && (
                          <p className={`text-[11px] leading-snug mt-0.5 ${isBuddy ? 'text-rose-800' : 'text-amber-800'}`}>
                            {issueDetail}
                          </p>
                        )}
                        {isBuddy && (inspectingRecord.signer_upn || inspectingRecord.device_owner_upn) && (
                          <p className="text-[10px] text-rose-900/80 font-mono mt-1.5 leading-snug">
                            {inspectingRecord.signer_upn || 'signer?'}
                            {' → used device of → '}
                            {inspectingRecord.device_owner_upn || 'owner?'}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 text-xs flex flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                              <Laptop size={13} className="text-emerald-700" />
                              <span>Authorized Device</span>
                            </div>
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 bg-emerald-100/70 px-2 py-0.5 rounded-full border border-emerald-200">
                              <CheckCircle2 size={10} className="text-emerald-600" /> Assigned
                            </span>
                          </div>

                          <div className="mt-2.5">
                            <div className="font-bold text-slate-900 text-xs whitespace-normal break-words">
                              {inspectingRecord.assigned_primary}
                            </div>
                            {inspectingRecord.assigned_secondary && (
                              <div className="mt-1.5 flex items-start gap-1.5 px-2 py-1 bg-white rounded-lg border border-slate-200 text-[10px] font-mono text-slate-700 shadow-2xs">
                                <Cpu size={11} className="text-slate-400 shrink-0 mt-0.5" />
                                <span className="whitespace-normal break-all">{inspectingRecord.assigned_secondary}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="pt-2.5 mt-2.5 border-t border-slate-200/80 flex items-center gap-1 text-[10px] text-emerald-800 font-semibold">
                          <ShieldCheck size={12} className="text-emerald-600 shrink-0" />
                          <span>Intune-registered asset</span>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-amber-50/40 border border-amber-200 text-xs flex flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between pb-2 border-b border-amber-200/80">
                            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-800">
                              {isMobile ? (
                                <Smartphone size={13} className="text-amber-700" />
                              ) : (
                                <Laptop size={13} className="text-amber-700" />
                              )}
                              <span>Detected Issue</span>
                            </div>
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-800 bg-rose-100/70 px-2 py-0.5 rounded-full border border-rose-200">
                              <AlertCircle size={10} className="text-rose-600" /> Flagged
                            </span>
                          </div>

                          <div className="mt-2.5">
                            <div className="font-bold text-slate-900 text-xs whitespace-normal break-words">
                              {inspectingRecord.detected_primary}
                            </div>
                            {inspectingRecord.detected_secondary && (
                              <div className="mt-1.5 flex items-start gap-1.5 px-2 py-1 bg-white rounded-lg border border-amber-200/80 text-[10px] text-amber-950 shadow-2xs">
                                <AlertTriangle size={11} className="text-amber-600 shrink-0 mt-0.5" />
                                <span className="whitespace-normal break-words leading-snug">{inspectingRecord.detected_secondary}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="pt-2.5 mt-2.5 border-t border-amber-200/80 flex items-start gap-1 text-[10px] text-amber-900 font-medium">
                          <ShieldAlert size={12} className="text-amber-600 shrink-0 mt-0.5" />
                          <span className="whitespace-normal break-words leading-snug">
                            {inspectingRecord.anomaly_type || 'Device compliance alert'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="bg-slate-50/80 rounded-xl p-3 border border-slate-200/90 text-xs divide-y divide-slate-200/70">
                      <div className="flex items-center justify-between py-1.5 first:pt-0">
                        <span className="flex items-center gap-1.5 text-slate-500 text-[11px] font-medium">
                          <Clock size={13} className="text-slate-400" />
                          Punch Timestamp
                        </span>
                        <span className="font-bold text-slate-800 text-[11px] font-mono">
                          {inspectingRecord.punch_time}
                        </span>
                      </div>

                      <div className="flex items-center justify-between py-1.5 last:pb-0">
                        <span className="flex items-center gap-1.5 text-slate-500 text-[11px] font-medium">
                          <Globe size={13} className="text-slate-400" />
                          Network IP
                        </span>
                        <span className="font-bold text-slate-800 text-[11px] font-mono">
                          {inspectingRecord.ip_address}
                        </span>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>,
        document.body
      )}

    </div>
  );
}
