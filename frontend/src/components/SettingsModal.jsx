import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { 
  X, 
  Sliders, 
  Clock, 
  Building2, 
  Check, 
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  MapPin,
  ChevronDown,
  Plus,
} from 'lucide-react';
import { api } from '../services/api';
import WavesCard from './WavesCard';

const EMPTY_RULES = {
  shift_start: '09:30:00',
  shift_end: '18:30:00',
  late_grace_minutes: 15,
  full_day_hours: 8.0,
  half_day_hours: 4.0,
  office_ips: [],
};

function applyLocationToForm(rules, setters) {
  const {
    setShiftStart,
    setShiftEnd,
    setLateGrace,
    setFullDayHours,
    setHalfDayHours,
    setOfficeIps,
  } = setters;
  setShiftStart(rules?.shift_start || '09:30:00');
  setShiftEnd(rules?.shift_end || '18:30:00');
  setLateGrace(rules?.late_grace_minutes !== undefined && rules?.late_grace_minutes !== null ? rules.late_grace_minutes : 15);
  setFullDayHours(rules?.full_day_hours !== undefined && rules?.full_day_hours !== null ? rules.full_day_hours : 8.0);
  setHalfDayHours(rules?.half_day_hours !== undefined && rules?.half_day_hours !== null ? rules.half_day_hours : 4.0);
  if (Array.isArray(rules?.office_ips)) {
    setOfficeIps(rules.office_ips.join(', '));
  } else if (rules?.corporate_office_ips) {
    setOfficeIps(rules.corporate_office_ips);
  } else if (rules?.office_ips) {
    setOfficeIps(String(rules.office_ips));
  } else {
    setOfficeIps('');
  }
}

export default function SettingsModal({ isOpen, onClose, onUpdated }) {
  const [locations, setLocations] = useState([]);
  const [byLocation, setByLocation] = useState({});
  const [selectedLocation, setSelectedLocation] = useState('Mumbai');
  const [shiftStart, setShiftStart] = useState('09:30:00');
  const [shiftEnd, setShiftEnd] = useState('18:30:00');
  const [lateGrace, setLateGrace] = useState(15);
  const [fullDayHours, setFullDayHours] = useState(8.0);
  const [halfDayHours, setHalfDayHours] = useState(4.0);
  const [officeIps, setOfficeIps] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [locMenuOpen, setLocMenuOpen] = useState(false);
  const [creatingNew, setCreatingNew] = useState(false);
  const [newLocationName, setNewLocationName] = useState('');
  const locMenuRef = useRef(null);

  const visibleLocations = useMemo(
    () => (locations || []).filter((l) => l && l !== 'Default'),
    [locations],
  );

  const formSetters = {
    setShiftStart,
    setShiftEnd,
    setLateGrace,
    setFullDayHours,
    setHalfDayHours,
    setOfficeIps,
  };

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await api.getSettings();
      const rawLocs = Array.isArray(data?.locations) && data.locations.length
        ? data.locations
        : Object.keys(data?.by_location || {});
      const locs = rawLocs.filter((l) => l && l !== 'Default');
      const map = data?.by_location || {};
      // Strip Default from client cache if API still sent it
      if (map.Default) {
        const { Default: _drop, ...rest } = map;
        setByLocation(rest);
      } else {
        setByLocation(map);
      }
      setLocations(locs);
      const pick =
        (data?.selected_location && data.selected_location !== 'Default' && locs.includes(data.selected_location)
          ? data.selected_location
          : null) ||
        (data?.location && data.location !== 'Default' && locs.includes(data.location)
          ? data.location
          : null) ||
        locs[0] ||
        'Mumbai';
      setSelectedLocation(pick);
      applyLocationToForm(map[pick] || data, formSetters);
    } catch (err) {
      console.error('Failed to load SQL shift rules', err);
      setErrorMessage('Failed to load location shift mappings from the database.');
    } finally {
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (isOpen) {
      setSavedSuccess(false);
      setErrorMessage(null);
      setLocMenuOpen(false);
      setCreatingNew(false);
      setNewLocationName('');
      loadSettings();
    }
  }, [isOpen, loadSettings]);

  useEffect(() => {
    if (!locMenuOpen) return undefined;
    const onDoc = (e) => {
      if (locMenuRef.current && !locMenuRef.current.contains(e.target)) {
        setLocMenuOpen(false);
        setCreatingNew(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setLocMenuOpen(false);
        setCreatingNew(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      window.removeEventListener('keydown', onKey);
    };
  }, [locMenuOpen]);

  const handleLocationChange = (loc) => {
    if (!loc || loc === 'Default') return;
    setSelectedLocation(loc);
    setSavedSuccess(false);
    setErrorMessage(null);
    setLocMenuOpen(false);
    setCreatingNew(false);
    const rules = byLocation[loc];
    if (rules) {
      applyLocationToForm(rules, formSetters);
    } else {
      applyLocationToForm(EMPTY_RULES, formSetters);
      api.getSettings(loc).then((data) => {
        applyLocationToForm(data, formSetters);
      }).catch(() => {});
    }
  };

  const handleStartCreate = () => {
    setCreatingNew(true);
    setNewLocationName('');
  };

  const handleConfirmCreate = () => {
    const name = newLocationName.trim().replace(/\s+/g, ' ');
    if (!name) {
      setErrorMessage('Enter a location name to create a new mapping.');
      return;
    }
    if (name.toLowerCase() === 'default') {
      setErrorMessage('Default is reserved as a backend fallback.');
      return;
    }
    const exists = visibleLocations.some((l) => l.toLowerCase() === name.toLowerCase());
    if (exists) {
      setErrorMessage(`Location "${name}" already exists — select it from the list.`);
      return;
    }
    setErrorMessage(null);
    setLocations((prev) => [...prev.filter((l) => l !== 'Default'), name].sort((a, b) => a.localeCompare(b)));
    setByLocation((prev) => ({
      ...prev,
      [name]: { location: name, ...EMPTY_RULES },
    }));
    setSelectedLocation(name);
    applyLocationToForm(EMPTY_RULES, formSetters);
    setCreatingNew(false);
    setNewLocationName('');
    setLocMenuOpen(false);
    setSavedSuccess(false);
  };

  if (!isOpen) return null;

  const handleResetDefaults = () => {
    setShiftStart('09:30:00');
    setShiftEnd('18:30:00');
    setLateGrace(15);
    setFullDayHours(8.0);
    setHalfDayHours(4.0);
    setOfficeIps('');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrorMessage(null);
    try {
      const ipList = officeIps
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const payload = {
        location: selectedLocation,
        shift_start: shiftStart.trim(),
        shift_end: shiftEnd.trim(),
        late_grace_minutes: parseInt(lateGrace, 10),
        full_day_hours: parseFloat(fullDayHours),
        half_day_hours: parseFloat(halfDayHours),
        office_ips: ipList,
      };

      const res = await api.updateSettings(payload);
      setSavedSuccess(true);

      // Keep local cache in sync so switching locations reflects the save
      setByLocation((prev) => ({
        ...prev,
        [selectedLocation]: {
          ...(prev[selectedLocation] || {}),
          location: selectedLocation,
          shift_start: payload.shift_start,
          shift_end: payload.shift_end,
          late_grace_minutes: payload.late_grace_minutes,
          full_day_hours: payload.full_day_hours,
          half_day_hours: payload.half_day_hours,
          office_ips: ipList,
          corporate_office_ips: ipList.join(', '),
        },
      }));

      if (onUpdated) onUpdated();

      setTimeout(() => {
        setSavedSuccess(false);
        onClose();
      }, 900);
    } catch (err) {
      console.error('Failed to update SQL shift rules', err);
      setErrorMessage(err.response?.data?.detail || 'Failed to persist rules to database.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <WavesCard
        className="bg-white/80 rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150 max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        
        {/* Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-white/80 shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 leading-tight">
                Shift Rules &amp; Attendance Thresholds
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Per-office mappings for WFO / WFH IP classification
              </p>
            </div>
          </div>
          <button 
            type="button"
            onClick={onClose} 
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSave} className="p-5 space-y-4 bg-white/70 overflow-y-auto">

          {/* Office Location Selector — custom smooth dropdown */}
          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1.5 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-indigo-600" />
              Office Location
            </label>
            <div ref={locMenuRef} className="relative">
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setLocMenuOpen((v) => !v);
                  setCreatingNew(false);
                }}
                className="w-full flex items-center justify-between gap-2 text-xs font-bold text-slate-800 border border-indigo-200 rounded-xl p-2.5 bg-indigo-50/50 hover:bg-indigo-50 hover:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition-colors cursor-pointer disabled:opacity-50"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <Building2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span className="truncate">{selectedLocation || 'Select location'}</span>
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-indigo-500 shrink-0 transition-transform duration-150 ${
                    locMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {locMenuOpen && (
                <div
                  className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-xl shadow-xl border border-slate-200/90 z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="px-3 py-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 bg-slate-50/80">
                    Office mappings
                  </div>
                  <div className="max-h-48 overflow-y-auto py-1">
                    {visibleLocations.length === 0 ? (
                      <div className="px-3 py-3 text-[11px] text-slate-400 font-medium">
                        No office mappings yet — create one below.
                      </div>
                    ) : (
                      visibleLocations.map((loc) => {
                        const selected = loc === selectedLocation;
                        return (
                          <button
                            key={loc}
                            type="button"
                            onClick={() => handleLocationChange(loc)}
                            className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors cursor-pointer ${
                              selected
                                ? 'bg-indigo-50 text-indigo-900 font-bold'
                                : 'text-slate-700 hover:bg-slate-50 font-medium'
                            }`}
                          >
                            <span>{loc}</span>
                            {selected && <Check className="w-3.5 h-3.5 text-indigo-600 shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div className="border-t border-slate-100 bg-slate-50/60 p-2">
                    {!creatingNew ? (
                      <button
                        type="button"
                        onClick={handleStartCreate}
                        className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-bold text-indigo-700 bg-white border border-indigo-200 hover:bg-indigo-50 hover:border-indigo-300 transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Create new location mapping
                      </button>
                    ) : (
                      <div className="space-y-2">
                        <input
                          type="text"
                          autoFocus
                          value={newLocationName}
                          onChange={(e) => setNewLocationName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleConfirmCreate();
                            }
                          }}
                          placeholder="e.g. Hyderabad"
                          className="w-full text-xs font-semibold text-slate-800 border border-indigo-200 rounded-lg px-2.5 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                        />
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setCreatingNew(false);
                              setNewLocationName('');
                            }}
                            className="flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleConfirmCreate}
                            className="flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer flex items-center justify-center gap-1"
                          >
                            <Plus className="w-3 h-3" />
                            Add
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
            <span className="text-[10px] text-slate-400 block mt-1">
              Editing rules &amp; corporate IPs for <strong>{selectedLocation}</strong> only. Fill IPs then click Apply to save the new mapping.
            </span>
          </div>

          {/* Shift Start & Late Grace */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Shift Start Time
              </label>
              <div className="relative">
                <input 
                  type="text" 
                  value={shiftStart}
                  onChange={(e) => setShiftStart(e.target.value)}
                  placeholder="09:30:00"
                  className="w-full text-xs font-semibold text-slate-800 border border-slate-200 rounded-xl p-2.5 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 pr-8"
                />
                <Clock className="w-4 h-4 text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
              </div>
              <span className="text-[10px] text-slate-400 block mt-1">Default: 09:30 AM</span>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Late Grace Window (Mins)
              </label>
              <input 
                type="number" 
                value={lateGrace}
                onChange={(e) => setLateGrace(e.target.value)}
                className="w-full text-xs font-semibold text-slate-800 border border-slate-200 rounded-xl p-2.5 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
              <span className="text-[10px] text-slate-400 block mt-1">E.g. 15m (Late after 09:45 AM)</span>
            </div>
          </div>

          {/* Full-Day & Half-Day Min Hours */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Full-Day Min Hours
              </label>
              <input 
                type="number" 
                step="0.5"
                value={fullDayHours}
                onChange={(e) => setFullDayHours(e.target.value)}
                className="w-full text-xs font-semibold text-slate-800 border border-slate-200 rounded-xl p-2.5 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
              <span className="text-[10px] text-slate-400 block mt-1">Standard: 8.0 hours</span>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Half-Day Min Hours
              </label>
              <input 
                type="number" 
                step="0.5"
                value={halfDayHours}
                onChange={(e) => setHalfDayHours(e.target.value)}
                className="w-full text-xs font-semibold text-slate-800 border border-slate-200 rounded-xl p-2.5 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
              <span className="text-[10px] text-slate-400 block mt-1">Between 4.0h and 8.0h</span>
            </div>
          </div>

          {/* Office IP Prefixes — for THIS location */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-slate-500" />
                {selectedLocation} Office IP Prefixes
              </label>
              <span className="text-[10px] font-semibold text-indigo-600">
                Auto-classifies WFO vs WFH
              </span>
            </div>
            <textarea
              rows="3"
              value={officeIps}
              onChange={(e) => setOfficeIps(e.target.value)}
              placeholder="Comma-separated IPs / CIDRs for this office…"
              className="w-full text-xs font-mono text-slate-800 border border-slate-200 rounded-xl p-2.5 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 leading-relaxed"
            />
            <span className="text-[10px] text-slate-400 block mt-1">
              Sign-ins from these ranges are tagged as Office at <strong>{selectedLocation}</strong>. Other offices keep their own IP maps.
            </span>
          </div>

          {/* Feedback Messages */}
          {savedSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs flex items-center space-x-2 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-semibold">
                Saved for <strong>{selectedLocation}</strong> &bull; IP cache refreshed
              </span>
            </div>
          )}

          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span className="font-semibold">{errorMessage}</span>
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="text-xs text-slate-500 hover:text-slate-800 font-semibold flex items-center space-x-1 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
              <span>Reset Form</span>
            </button>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || loading || !selectedLocation}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white disabled:opacity-50 flex items-center space-x-1.5 shadow-sm cursor-pointer transition-all"
              >
                <Check className="w-4 h-4" />
                <span>{saving ? 'Applying...' : `Apply · ${selectedLocation}`}</span>
              </button>
            </div>
          </div>

        </form>

      </WavesCard>
    </div>
  );
}
