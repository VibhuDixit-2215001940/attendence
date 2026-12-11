import React, { useState } from 'react';
import { 
  X, 
  Upload, 
  FileText, 
  CheckCircle, 
  AlertCircle, 
  Download, 
  Shield 
} from 'lucide-react';
import { api } from '../services/api';
import WavesCard from './WavesCard';

export default function UploadModal({ isOpen, onClose, onSuccess }) {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  if (!isOpen) return null;

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      setMessage(null);
      setError(null);
    }
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const res = await api.uploadFile(file);
      setMessage(res.message);
      setTimeout(() => {
        onSuccess();
        onClose();
      }, 1200);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to parse sign-in logs CSV file.');
    } finally {
      setUploading(false);
    }
  };

  const downloadSampleCsv = () => {
    const csvContent = 
`Date,Request ID,User,Application,Status,Sign-in error code,IP address,Location
14/10/2026, 09:12:00 AM,req-101,Vivek Kumar,Windows Sign In,Success,0,122.161.45.10,"Gurgaon, India"
14/10/2026, 09:15:30 AM,req-102,Vivek Kumar,Microsoft Office 365,Success,0,122.161.45.10,"Gurgaon, India"
14/10/2026, 06:45:00 PM,req-103,Vivek Kumar,Microsoft Teams,Success,0,122.161.45.10,"Gurgaon, India"
14/10/2026, 09:50:00 AM,req-201,Priya Sharma,Office365 Shell WCS,Success,0,49.36.14.88,"Delhi, India"
14/10/2026, 06:10:00 PM,req-202,Priya Sharma,Microsoft Teams,Success,0,49.36.14.88,"Delhi, India"`;

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sample_intune_signin_logs.csv';
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <WavesCard
        className="bg-white/80 rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        
        {/* Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
              <Upload className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Import Intune Sign-In Logs</h3>
              <p className="text-xs text-slate-500">Ingest real CSV exported from Microsoft Intune admin center</p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
          
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-900 space-y-1">
            <p className="font-semibold flex items-center space-x-1">
              <Shield className="w-3.5 h-3.5 text-blue-600" />
              <span>How to export from your client's Intune portal:</span>
            </p>
            <ol className="list-decimal list-inside pl-1 space-y-0.5 text-blue-800">
              <li>Go to <strong>Home &gt; Users | Sign-in logs</strong></li>
              <li>Click <strong>Download &gt; Download CSV</strong> (as seen in your screenshot)</li>
              <li>Drop the downloaded file below to instantly generate the attendance matrix!</li>
            </ol>
          </div>

          {/* Drag & Drop Area */}
          <div className="border-2 border-dashed border-slate-300 rounded-2xl p-6 text-center hover:border-blue-500 transition-colors bg-slate-50/50">
            <Upload className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-xs font-semibold text-slate-700">
              Drag & Drop your Intune CSV export here
            </p>
            <p className="text-[11px] text-slate-400 mb-3">
              Supports standard Entra ID / Intune interactive sign-ins
            </p>

            <input 
              type="file" 
              accept=".csv,.txt"
              onChange={handleFileChange}
              id="file-upload" 
              className="hidden" 
            />
            <label 
              htmlFor="file-upload"
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer shadow-xs"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Browse File</span>
            </label>

            {file && (
              <div className="mt-3 text-xs font-medium text-slate-800 bg-white p-2 rounded-lg border border-slate-200">
                Selected: <strong>{file.name}</strong> ({(file.size / 1024).toFixed(1)} KB)
              </div>
            )}
          </div>

          {/* Feedback Alerts */}
          {message && (
            <div className="p-3 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs flex items-center space-x-2">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{message}</span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 text-rose-800 border border-rose-200 text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <button
              onClick={downloadSampleCsv}
              className="text-xs text-blue-600 hover:text-blue-800 font-medium inline-flex items-center space-x-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Test Sample CSV</span>
            </button>
          </div>

        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end space-x-2">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700"
          >
            Cancel
          </button>
          <button
            onClick={handleUpload}
            disabled={!file || uploading}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 flex items-center space-x-1.5 shadow-xs"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{uploading ? 'Processing Logs...' : 'Ingest & Compute'}</span>
          </button>
        </div>

      </WavesCard>
    </div>
  );
}
