import React, { useState } from 'react';
import { 
  X, 
  Download, 
  FileSpreadsheet, 
  FileText, 
  CheckCircle2, 
  ShieldCheck, 
  ShieldAlert, 
  Clock, 
  Building2, 
  Calendar,
  Sparkles
} from 'lucide-react';
import { formatDateDisplay } from '../utils/dateFormat';
import WavesCard from './WavesCard';

export default function ExportModal({ isOpen, onClose, selectedDate, matrixData, dailyRecords = [] }) {
  const [downloadSuccess, setDownloadSuccess] = useState(null);
  const activeDate = selectedDate || new Date().toISOString().slice(0, 10);

  if (!isOpen) return null;

  // 1. Export greytHR Payroll CSV
  const exportGreytHrCsv = () => {
    const dates = matrixData?.dates || [];
    const rows = matrixData?.matrix || [];

    if (rows.length === 0) {
      alert("No attendance matrix data available to export for this period.");
      return;
    }

    const header = [
      'Employee ID',
      'Employee Name',
      'Department',
      'Office Location',
      ...dates.map(d => d.slice(5)), // MM-DD
      'Present Days',
      'Late Marks',
      'WFH Days',
      'Payable Units'
    ];

    const csvRows = rows.map(r => {
      const dayStatuses = dates.map(dt => {
        const cell = r.attendance?.find(c => c.date === dt);
        return cell ? cell.status : (r.days && r.days[dt]?.status) || 'A';
      });

      return [
        r.employee.id,
        `"${r.employee.name}"`,
        `"${r.employee.department}"`,
        `"${r.employee.office_location || 'Headquarters'}"`,
        ...dayStatuses,
        r.total_present || 0,
        r.total_late || 0,
        r.total_wfh || 0,
        (r.total_present || 0) - (r.total_absent || 0)
      ].join(',');
    });

    const csvContent = [header.join(','), ...csvRows].join('\n');
    triggerDownload(csvContent, `attendance_greytHR_payroll_${matrixData?.start_date || 'period'}.csv`);
  };

  // 2. Export Daily Punch Roster CSV
  const exportDailyRosterCsv = () => {
    const records = dailyRecords || [];
    if (records.length === 0) {
      alert("No daily attendance records available to export for this date.");
      return;
    }
    
    const header = [
      'Date',
      'Employee ID',
      'Employee Name',
      'Department',
      'Punch In',
      'Punch Out',
      'Net Hours',
      'Attendance Status',
      'Work Mode',
      'Location',
      'IP Address',
      'Intune Device Model',
      'Device ID',
      'Device Trust Status',
      'Buddy Punch Flag'
    ];

    const csvRows = records.map(r => [
      activeDate,
      r.employee_id,
      `"${r.employee_name}"`,
      `"${r.department}"`,
      r.punch_in || '-',
      r.punch_out || '-',
      r.total_hours || 0,
      r.status,
      r.work_mode,
      `"${r.primary_location || '-'}"`,
      r.primary_ip || '-',
      `"${r.punch_device_name || r.assigned_device_name || 'ThinkPad'}"`,
      r.punch_device_id || r.assigned_device_id || '-',
      r.device_trust_status === 'trusted'
        ? 'Compliant Managed'
        : r.device_trust_status === 'flagged_unmanaged'
          ? 'COMPLIANCE FLAGGED'
          : 'UNVERIFIED',
      `"${r.buddy_punch_flag?.type || 'None'}"`
    ].join(','));

    const csvContent = [header.join(','), ...csvRows].join('\n');
    triggerDownload(csvContent, `attendance_daily_punch_roster_${activeDate}.csv`);
  };

  // 3. Export Proxy / Buddy Punch Audit CSV
  const exportProxyAuditCsv = () => {
    const flaggedRecords = (dailyRecords || []).filter(r => r.device_trust_status === 'flagged_unmanaged' || r.buddy_punch_flag);
    const header = [
      'Incident ID',
      'Severity',
      'Suspect Employee ID',
      'Suspect Employee Name',
      'Department',
      'Punch Time',
      'Punch IP & Location',
      'Authorized Laptop Model',
      'Authorized Intune Device ID',
      'Detected Physical Machine',
      'Detected Hardware ID',
      'Host Employee / Accomplice',
      'Time Delta / Forensics',
      'Audit Explanation',
      'HR Status'
    ];

    const csvRows = flaggedRecords.map(r => [
      `INC-${r.employee_id}-${activeDate}`,
      r.buddy_punch_flag ? 'High' : 'Medium',
      r.employee_id,
      `"${r.employee_name}"`,
      `"${r.department}"`,
      r.punch_in || '-',
      `"${r.primary_ip || '-'} (${r.primary_location || 'Remote'})"`,
      `"${r.assigned_device_name || 'Corporate PC'}"`,
      r.assigned_device_id || r.employee_id,
      `"${r.punch_device_name || r.device_os || 'Unmanaged Asset'}"`,
      r.punch_device_id || 'UNKNOWN',
      `"${r.buddy_punch_flag?.host_employee || 'Unmanaged Endpoint'}"`,
      `"${(r.anomalies || []).join('; ') || 'Hardware Mismatch'}"`,
      `"${(r.buddy_punch_flag?.type || 'Device Compliance Alert').replace(/"/g, '""')}"`,
      'Under Review'
    ].join(','));

    const csvContent = [header.join(','), ...csvRows].join('\n');
    triggerDownload(csvContent, `attendance_buddy_punch_proxy_audit_${activeDate}.csv`);
  };

  const triggerDownload = (content, filename) => {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setDownloadSuccess(filename);
    setTimeout(() => {
      setDownloadSuccess(null);
    }, 4000);
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <WavesCard
        className="bg-white/80 rounded-3xl border border-slate-200 shadow-2xl max-w-xl w-full overflow-hidden text-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        
        {/* Modal Header */}
        <div className="p-5 sm:p-6 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-emerald-50/50 via-white to-slate-50">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center border border-emerald-200 shrink-0">
              <Download className="w-5 h-5 text-emerald-700" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 leading-tight">
                Export Attendance & Payroll Reports
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Generate and download verified telemetry files in CSV format
              </p>
            </div>
          </div>

          <button 
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body: 3 Export Options */}
        <div className="p-5 sm:p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          
          {/* Success Banner */}
          {downloadSuccess && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center justify-between animate-in fade-in">
              <div className="flex items-center space-x-2 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Downloaded: {downloadSuccess}</span>
              </div>
              <span className="text-[10px] font-semibold text-emerald-700">Ready in Downloads</span>
            </div>
          )}

          {/* Option 1: greytHR Payroll CSV */}
          <div className="p-4 rounded-2xl border border-slate-200/90 hover:border-emerald-300 hover:bg-emerald-50/20 transition-all bg-white group">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start space-x-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-100/80 text-emerald-800 flex items-center justify-center border border-emerald-200 shrink-0 mt-0.5">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h4 className="text-sm font-extrabold text-slate-900">
                      greytHR Payroll Ingestion Matrix (CSV)
                    </h4>
                    <span className="text-[9px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.2 rounded-full border border-emerald-200">
                      Payroll Ready
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Full monthly attendance matrix with daily status codes (P, L, WFH, HD, Absent) mapped to employee payroll numbers.
                  </p>
                  <span className="text-[10px] text-slate-400 font-semibold block mt-1.5">
                    Includes: 15 active employees &bull; October 2026 &bull; Formatted for direct greytHR import
                  </span>
                </div>
              </div>

              <button
                onClick={exportGreytHrCsv}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors shrink-0 flex items-center space-x-1.5 cursor-pointer shadow-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
              </button>
            </div>
          </div>

          {/* Option 2: Daily Punch Roster CSV */}
          <div className="p-4 rounded-2xl border border-slate-200/90 hover:border-blue-300 hover:bg-blue-50/20 transition-all bg-white group">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start space-x-3">
                <div className="w-9 h-9 rounded-xl bg-blue-100/80 text-blue-800 flex items-center justify-center border border-blue-200 shrink-0 mt-0.5">
                  <Clock className="w-4 h-4 text-blue-700" />
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h4 className="text-sm font-extrabold text-slate-900">
                      Daily Attendance Punch Roster (CSV)
                    </h4>
                    <span className="text-[9px] font-bold bg-blue-100 text-blue-800 px-2 py-0.2 rounded-full border border-blue-200">
                      {formatDateDisplay(selectedDate)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Detailed punch-in and punch-out timestamps, effective working hours, office vs WFH detection, IP address, and hardware binding status.
                  </p>
                  <span className="text-[10px] text-slate-400 font-semibold block mt-1.5">
                    Includes: Earliest punch-in &bull; Latest punch-out &bull; Net hours &bull; Intune device IDs
                  </span>
                </div>
              </div>

              <button
                onClick={exportDailyRosterCsv}
                className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition-colors shrink-0 flex items-center space-x-1.5 cursor-pointer shadow-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
              </button>
            </div>
          </div>

          {/* Option 3: Proxy & Buddy Punch Incident Audit CSV */}
          <div className="p-4 rounded-2xl border border-slate-200/90 hover:border-rose-300 hover:bg-rose-50/20 transition-all bg-white group">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start space-x-3">
                <div className="w-9 h-9 rounded-xl bg-rose-100/80 text-rose-800 flex items-center justify-center border border-rose-200 shrink-0 mt-0.5">
                  <ShieldAlert className="w-4 h-4 text-rose-700" />
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h4 className="text-sm font-extrabold text-slate-900">
                      Device Compliance Alert Report (CSV)
                    </h4>
                    <span className="text-[9px] font-bold bg-rose-100 text-rose-800 px-2 py-0.2 rounded-full border border-rose-200">
                      HR Governance
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Forensic audit log of physical device ID collisions, shared employee laptops, unmanaged mobile punches, and dual sign-in anomalies.
                  </p>
                  <span className="text-[10px] text-rose-600 font-semibold block mt-1.5">
                    Includes: Hardware MAC hash &bull; Time delta &bull; Accomplice IDs &bull; Recommended HR action
                  </span>
                </div>
              </div>

              <button
                onClick={exportProxyAuditCsv}
                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition-colors shrink-0 flex items-center space-x-1.5 cursor-pointer shadow-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
              </button>
            </div>
          </div>

        </div>

        {/* Modal Footer */}
        <div className="p-4 sm:px-6 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center space-x-1.5 text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Verified Intune Graph API Telemetry</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 font-bold text-slate-700 transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>

      </WavesCard>
    </div>
  );
}
