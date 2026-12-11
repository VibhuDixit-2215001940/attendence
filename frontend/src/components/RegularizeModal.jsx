import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Clock, Calendar, CheckCircle, AlertTriangle, FileText } from 'lucide-react';
import { api } from '../services/api';
import WavesCard from './WavesCard';

export default function RegularizeModal({ isOpen, onClose, employee, selectedDate, onSuccess }) {
  const [date, setDate] = useState(selectedDate || '2026-10-14');
  const [reason, setReason] = useState('Intune Token Delay / Late Telemetry Sync');
  const [punchType, setPunchType] = useState('Missed Punch');
  const [reqIn, setReqIn] = useState('09:30 AM');
  const [reqOut, setReqOut] = useState('06:30 PM');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedStatus, setSubmittedStatus] = useState(null);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.regularizeAttendance({
        employee_id: employee?.employee_id || employee?.id || 'EMP001',
        date,
        reason,
        punch_type: punchType,
        requested_in: reqIn,
        requested_out: reqOut,
        remarks
      });
      setSubmittedStatus(res);
      if (onSuccess) onSuccess();
      setTimeout(() => {
        setSubmittedStatus(null);
        onClose();
      }, 1800);
    } catch (err) {
      alert('Error submitting regularization request: ' + (err.message || 'Unknown error'));
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 overflow-y-auto animate-in fade-in duration-150"
      onClick={onClose}
    >
      <WavesCard
        className="bg-white/80 rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] my-auto animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80 shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <Clock size={18} />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800 m-0 leading-tight">
                Attendance Regularization (greytHR)
              </h3>
              <p className="text-xs text-slate-500 m-0 mt-0.5">
                Request punch adjustment for Intune sync delays or on-duty visits
              </p>
            </div>
          </div>
          <button 
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-200/60 cursor-pointer transition-colors"
            title="Close (Esc)"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        {submittedStatus ? (
          <div className="p-8 text-center flex flex-col items-center justify-center gap-3">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center animate-bounce">
              <CheckCircle size={32} />
            </div>
            <h4 className="text-lg font-bold text-slate-800 m-0">Request Submitted!</h4>
            <p className="text-xs text-slate-600 max-w-xs m-0">
              {submittedStatus.message}
            </p>
            <span className="text-[11px] font-mono font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
              Ref: {submittedStatus.request_id}
            </span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
            
            {/* Employee info pill */}
            <div className="p-3 bg-emerald-50/60 rounded-xl border border-emerald-200/70 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">
                Employee: {employee?.name}
              </span>
              <span className="font-semibold text-emerald-800 bg-white px-2 py-0.5 rounded-md border border-emerald-200">
                {employee?.department}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Attendance Date
                </label>
                <div className="relative">
                  <input 
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full py-2 px-3 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-500 focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Adjustment Type
                </label>
                <select
                  value={punchType}
                  onChange={(e) => setPunchType(e.target.value)}
                  className="w-full py-2 px-3 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-500 focus:outline-none"
                >
                  <option value="Missed Punch">Missed In/Out Punch</option>
                  <option value="Late Check-in Grace">Late Check-in Grace</option>
                  <option value="On-Duty (Client Site)">On-Duty (Client Site / OD)</option>
                  <option value="Work From Home (WFH)">WFH Telemetry Adjustment</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Reason for Adjustment
              </label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full py-2 px-3 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="Intune Token Delay / Late Telemetry Sync">Intune Token Delay / Late Telemetry Sync</option>
                <option value="Client Office Meeting / Offsite Visit">Client Office Meeting / Offsite Visit</option>
                <option value="Hardware / Laptop MFA Challenge Issue">Hardware / Laptop MFA Challenge Issue</option>
                <option value="Network Firewall IP Outage">Network Firewall IP Outage</option>
                <option value="Forgot to Login on Intune Device">Forgot to Login on Intune Device</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Requested Punch In
                </label>
                <input 
                  type="text"
                  value={reqIn}
                  onChange={(e) => setReqIn(e.target.value)}
                  placeholder="09:30 AM"
                  className="w-full py-2 px-3 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Requested Punch Out
                </label>
                <input 
                  type="text"
                  value={reqOut}
                  onChange={(e) => setReqOut(e.target.value)}
                  placeholder="06:30 PM"
                  className="w-full py-2 px-3 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Remarks / Additional Details
              </label>
              <textarea
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                rows={2}
                placeholder="e.g. Worked from Client HQ in Gurugram, connected via mobile hotspot."
                className="w-full py-2 px-3 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-500 focus:outline-none resize-none"
              />
            </div>

            {/* Footer Buttons */}
            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="py-2 px-4 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="py-2 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer flex items-center gap-1.5 transition-colors disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : 'Submit to HR Manager'}
              </button>
            </div>

          </form>
        )}
      </WavesCard>
    </div>,
    document.body
  );
}
