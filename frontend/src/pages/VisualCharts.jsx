import React from 'react';
import { 
  ResponsiveContainer, 
  AreaChart, 
  Area, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip, 
  CartesianGrid, 
  PieChart, 
  Pie, 
  Cell 
} from 'recharts';
import { formatDateDisplay } from '../utils/dateFormat';
import { 
  Clock, 
  BarChart3, 
  TrendingUp, 
  Building2, 
  Zap
} from 'lucide-react';
import { WavePanel } from '../components/SoftCardWaves';

const CM_COLORS = ['#4f46e5', '#2563eb', '#7c3aed', '#d97706', '#0891b2', '#e11d48', '#475569'];
const DONUT_COLORS = ['#16a34a', '#2563eb'];

const cleanTooltipStyle = {
  backgroundColor: '#ffffff',
  borderColor: '#e2e8f0',
  borderRadius: '12px',
  color: '#0f172a',
  fontSize: '11px',
  boxShadow: '0 10px 20px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.05)',
  padding: '8px 12px'
};

const cleanItemStyle = {
  color: '#0f172a',
  fontWeight: 'bold',
  fontSize: '11px'
};

const cleanLabelStyle = {
  color: '#64748b',
  fontWeight: 'bold',
  fontSize: '11px',
  marginBottom: '3px'
};

export default function VisualCharts({ analyticsData, selectedDate, onNeedAnalytics }) {
  const [donutHover, setDonutHover] = React.useState(null);

  // Only fetch if background prefetch has not filled analytics yet
  React.useEffect(() => {
    if (!analyticsData && onNeedAnalytics && selectedDate) {
      onNeedAnalytics(selectedDate);
    }
  }, [analyticsData, selectedDate, onNeedAnalytics]);

  if (!analyticsData) {
    return (
      <WavePanel waves={false} className="rounded-2xl p-10 text-center text-slate-500 font-medium mb-6" variant="glow">
        Loading analytics charts…
      </WavePanel>
    );
  }

  const {
    hourly_trend,
    hours_distribution,
    daily_attendance_trend,
    work_mode_split
  } = analyticsData;

  const donutData = [
    { name: 'Office (WFO)', value: work_mode_split?.Office || 0 },
    { name: 'Remote (WFH)', value: work_mode_split?.WFH || 0 }
  ];
  const donutTotal = Math.max(1, (work_mode_split?.Office || 0) + (work_mode_split?.WFH || 0));
  const officePct = Math.round(((work_mode_split?.Office || 0) / donutTotal) * 100);

  return (
    <div className="space-y-5 mb-6">
      
      {/* Row 1: Hourly Peak Check-ins & Work Hours Histogram */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        
        {/* Chart 1: Hourly Check-in Volume (Rush Hour Peak) */}
        <WavePanel waves={false} className="rounded-2xl border border-slate-200/90 p-5 shadow-2xs hover:shadow-xs transition-all">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 flex items-center space-x-1.5">
                <Clock className="w-4 h-4 text-indigo-600" />
                <span>Peak Sign-In Hours Telemetry</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Entra / Intune sign-in pulses by hour (not Teams presence)
              </p>
            </div>
            <div className="flex items-center gap-2">
              {selectedDate && (
                <span className="text-[10px] font-mono font-bold bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-full border border-slate-200">
                  {formatDateDisplay(selectedDate)}
                </span>
              )}
              <span className="text-[10px] font-bold bg-indigo-50 text-indigo-800 px-2.5 py-0.5 rounded-full border border-indigo-200">
                Shift Start: 09:30 AM
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 mb-2 text-[10px] font-bold text-slate-600">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />
              Total Pulses (each sign-in event)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
              Active Staff (unique users)
            </span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={hourly_trend}>
                <defs>
                  <linearGradient id="cmGreenGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.35}/>
                    <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.0}/>
                  </linearGradient>
                  <linearGradient id="cmBlueGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.25}/>
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0.0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="hour" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const pulses = payload.find(p => p.dataKey === 'sign_in_count')?.value ?? 0;
                    const staff = payload.find(p => p.dataKey === 'unique_users')?.value ?? 0;
                    return (
                      <div className="bg-white rounded-xl shadow-xl border border-slate-200/90 py-2.5 px-3.5 text-xs min-w-[180px]">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 pb-1.5 mb-1.5 border-b border-slate-100">
                          {label}
                        </div>
                        <div className="flex items-center justify-between gap-4 text-indigo-700 font-bold">
                          <span>Total Pulses</span><span>{pulses}</span>
                        </div>
                        <div className="flex items-center justify-between gap-4 text-blue-700 font-bold mt-1">
                          <span>Active Staff</span><span>{staff}</span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Area type="monotone" dataKey="sign_in_count" name="Total Pulses" stroke="#4f46e5" strokeWidth={2} fillOpacity={1} fill="url(#cmGreenGrad)" />
                <Area type="monotone" dataKey="unique_users" name="Active Staff" stroke="#2563eb" strokeWidth={2} fillOpacity={1} fill="url(#cmBlueGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </WavePanel>

        {/* Chart 2: Working Hours Distribution Histogram */}
        <WavePanel waves={false} className="rounded-2xl border border-slate-200/90 p-5 shadow-2xs hover:shadow-xs transition-all" variant="end">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 flex items-center space-x-1.5">
                <BarChart3 className="w-4 h-4 text-indigo-600" />
                <span>Working Hours Distribution</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Headcount by active session duration (live elapsed for today)
              </p>
            </div>
            <span className="text-[10px] font-bold bg-blue-50 text-blue-800 px-2.5 py-0.5 rounded-full border border-blue-200">
              Standard: 8h - 9h
            </span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={(hours_distribution || []).map((d) => ({
                  ...d,
                  shortLabel: (d.bucket || '')
                    .replace(' hrs (Short)', 'h')
                    .replace(' hrs (Standard)', 'h')
                    .replace(' hrs (Extended)', 'h+')
                    .replace(' hrs', 'h')
                    .replace(' - ', '–'),
                }))}
                margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="shortLabel" tick={{ fontSize: 10, fill: '#64748b' }} interval={0} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(15, 23, 42, 0.04)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0]?.payload || {};
                    return (
                      <div className="bg-white rounded-xl shadow-xl border border-slate-200/90 py-2.5 px-3.5 text-xs min-w-[200px] z-50">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 pb-1.5 mb-1.5 border-b border-slate-100">
                          {row.bucket || row.shortLabel}
                        </div>
                        <div className="flex items-center justify-between gap-4 font-bold text-slate-800">
                          <span className="text-slate-600 font-semibold">Headcount</span>
                          <span className="text-base text-blue-700">{row.count ?? 0}</span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="count" name="Headcount" radius={[6, 6, 0, 0]} maxBarSize={48}>
                  {(hours_distribution || []).map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={index === 3 ? '#4f46e5' : index === 4 ? '#7c3aed' : '#2563eb'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </WavePanel>

      </div>

      {/* Row 2: 14-Day Attendance Trend & Workplace Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        
        {/* Chart 3: 14-Day Multi-Metric Attendance Trend */}
        <WavePanel waves={false} className="lg:col-span-2 rounded-2xl border border-slate-200/90 p-5 shadow-2xs hover:shadow-xs transition-all" variant="glow">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 flex items-center space-x-1.5">
                <TrendingUp className="w-4 h-4 text-indigo-600" />
                <span>14-Day Attendance & Punctuality Trend</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Present, Late check-ins, and Remote WFH telemetry over two weeks
              </p>
            </div>
            <div className="flex items-center space-x-3 text-[11px] font-bold">
              <span className="flex items-center space-x-1">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
                <span>Office (On-Time)</span>
              </span>
              <span className="flex items-center space-x-1">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                <span>Office (Late)</span>
              </span>
              <span className="flex items-center space-x-1">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600"></span>
                <span>Remote (WFH)</span>
              </span>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={daily_attendance_trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip 
                  content={({ active, payload, label }) => {
                    if (active && payload && payload.length) {
                      const d = payload[0].payload;
                      return (
                        <div className="bg-white rounded-xl shadow-xl border border-slate-200/90 py-2.5 px-3.5 text-xs pointer-events-none z-50 min-w-[200px]">
                          <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-100">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">{label}</span>
                            <span className="text-[10px] font-bold bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                              {d.total_active} Active Staff
                            </span>
                          </div>
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="flex items-center space-x-1.5 text-slate-600 font-medium">
                                <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                                <span>Office (On-Time):</span>
                              </span>
                              <span className="font-bold text-emerald-700">{d.present}</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="flex items-center space-x-1.5 text-slate-600 font-medium">
                                <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                                <span>Office (Late):</span>
                              </span>
                              <span className="font-bold text-amber-600">{d.late}</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="flex items-center space-x-1.5 text-slate-600 font-medium">
                                <span className="w-2 h-2 rounded-full bg-blue-600"></span>
                                <span>Remote (WFH):</span>
                              </span>
                              <span className="font-bold text-blue-600">{d.wfh}</span>
                            </div>
                            <div className="pt-1.5 mt-1 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400">
                              <span>Total On-Time (Inc. WFH):</span>
                              <span className="font-bold text-slate-600">{d.all_ontime}</span>
                            </div>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar dataKey="present" name="Office (On-Time)" fill="#16a34a" stackId="a" />
                <Bar dataKey="late" name="Office (Late)" fill="#d97706" stackId="a" />
                <Bar dataKey="wfh" name="Remote (WFH)" fill="#2563eb" stackId="a" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </WavePanel>

        {/* Chart 4: Workplace Mode Donut Chart */}
        <WavePanel waves={false} className="rounded-2xl border border-slate-200/90 p-5 shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between" variant="end">
          <div>
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 flex items-center space-x-1.5">
                <Building2 className="w-4 h-4 text-indigo-600" />
                <span>Workplace Distribution</span>
              </h3>
            </div>
            <p className="text-[11px] text-slate-500 mb-4">
              Corporate Office IP vs Remote Residential
            </p>

            <div className="h-44 w-full relative flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={74}
                    paddingAngle={4}
                    dataKey="value"
                    onMouseEnter={(_, index) => setDonutHover(donutData[index] || null)}
                    onMouseLeave={() => setDonutHover(null)}
                  >
                    {donutData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={DONUT_COLORS[index % DONUT_COLORS.length]}
                        stroke={donutHover?.name === entry.name ? '#0f172a' : 'transparent'}
                        strokeWidth={donutHover?.name === entry.name ? 1.5 : 0}
                        style={{ cursor: 'pointer', opacity: donutHover && donutHover.name !== entry.name ? 0.55 : 1 }}
                      />
                    ))}
                  </Pie>
                  {/* No floating Tooltip — center label updates on hover to avoid overlap */}
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute text-center pointer-events-none px-2 max-w-[120px]">
                {donutHover ? (
                  <>
                    <span className={`text-[9px] block font-bold uppercase tracking-wide ${donutHover.name.includes('Office') ? 'text-emerald-600' : 'text-blue-600'}`}>
                      {donutHover.name.includes('Office') ? 'Corporate Office' : 'Work From Home'}
                    </span>
                    <span className="text-xl font-black text-slate-900 leading-tight">
                      {donutHover.value}
                    </span>
                    <span className="text-[10px] text-slate-500 block font-bold">
                      {Math.round((donutHover.value / donutTotal) * 100)}% of present
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-[10px] text-slate-400 block font-bold uppercase">Office share</span>
                    <span className="text-xl font-black text-slate-900">{officePct}%</span>
                    <span className="text-[10px] text-emerald-600 block font-bold">WFO</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-around text-center">
            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Corporate Office</span>
              <span className="text-base font-black text-emerald-700">{work_mode_split?.Office || 0} Staff</span>
            </div>
            <div className="h-7 w-px bg-slate-200"></div>
            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Work From Home</span>
              <span className="text-base font-black text-blue-600">{work_mode_split?.WFH || 0} Staff</span>
            </div>
          </div>
        </WavePanel>

      </div>

    </div>
  );
}
