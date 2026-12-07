import React, { useState, useEffect } from 'react';
// Layout & Shared Components
import Header from './components/Header';
import Sidebar from './components/Sidebar';
import GridBackdrop from './components/GridBackdrop';
import KpiCards from './components/KpiCards';
import UploadModal from './components/UploadModal';
import ExportModal from './components/ExportModal';
import SettingsModal from './components/SettingsModal';

// Pages & Main Views
import LoginPage from './pages/LoginPage';
import AttendanceMatrix from './pages/AttendanceMatrix';
import VisualCharts from './pages/VisualCharts';
import DailyAttendanceTable from './pages/DailyAttendanceTable';
import IntuneLogTable from './pages/IntuneLogTable';
import EmployeePortal from './pages/EmployeePortal';
import BuddyPunchPrevention from './pages/BuddyPunchPrevention';
import { api } from './services/api';
import {
  invalidateMatrixCache,
  matrixCacheKey,
  setMatrixCached,
  prefetchMatrixPages,
} from './utils/matrixCache';

const PRESET_USERS = {
  superadmin: {
    id: "USR-SUPERADMIN-01",
    email: "admin@cleanmax.com",
    name: "Vibhu Dixit",
    role: "superadmin",
    department: "Administration & Governance",
    designation: "Executive IT Lead & Super Admin",
    employee_id: "EMP000",
    avatar: "VD"
  },
  hr: {
    id: "USR-HR-05",
    email: "amit.verma@company.com",
    name: "Amit Verma",
    role: "hr",
    department: "Human Resources",
    designation: "HR Operations Specialist",
    employee_id: "EMP005",
    avatar: "AV"
  },
  employee: {
    id: "CM-1329",
    email: "avinash.peruri@cleanmax.com",
    name: "Avinash Peruri",
    role: "employee",
    department: "Information Technology",
    designation: "Deputy Manager",
    employee_id: "CM-1329",
    avatar: "AP"
  }
};

export default function App() {
  const urlParams = new URLSearchParams(window.location.search);
  const paramRole = urlParams.get('role');
  const paramTab = urlParams.get('tab');
  const paramModal = urlParams.get('modal');

  const [currentUser, setCurrentUser] = useState(() => {
    if (paramRole && PRESET_USERS[paramRole]) {
      return PRESET_USERS[paramRole];
    }
    try {
      const saved = localStorage.getItem('intune_portal_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [selectedDate, setSelectedDate] = useState(() => {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  });
  const [availableMonths, setAvailableMonths] = useState([]);
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  });
  const [activeTab, setActiveTab] = useState(() => {
    if (paramTab) return paramTab;
    return (paramRole === 'employee' || currentUser?.role === 'employee') ? 'employee_view' : 'matrix';
  });
  
  // Data states
  const [kpis, setKpis] = useState(null);
  const [matrixData, setMatrixData] = useState(null);
  const [analyticsData, setAnalyticsData] = useState(null);
  const [dailyRecords, setDailyRecords] = useState([]);
  
  // Modals & UI states
  const [isExportOpen, setIsExportOpen] = useState(paramModal === 'export' || paramModal === 'upload');
  const [isSettingsOpen, setIsSettingsOpen] = useState(paramModal === 'settings');
  const [isRefreshing, setIsRefreshing] = useState(false);


  const loadAllData = async () => {
    if (!currentUser || currentUser.role === 'employee') return;
    setIsRefreshing(true);
    setAnalyticsData(null);
    invalidateMatrixCache();
    try {
      // Dynamic month date range based on selectedDate
      let startDate = '2026-11-01';
      let endDate = '2026-11-30';
      try {
        const parts = selectedDate.split('-');
        if (parts.length === 3) {
          const y = parseInt(parts[0], 10);
          const m = parseInt(parts[1], 10);
          const lastDay = new Date(y, m, 0).getDate();
          startDate = `${y}-${String(m).padStart(2, '0')}-01`;
          endDate = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
        }
      } catch (e) {
        // fallback
      }

      // 1. Priority: matrix page 1 only — unblocks Attendance Chart first paint
      const matrixRes = await api.getMatrix(startDate, endDate, 1, 25);
      setMatrixData(matrixRes);
      const p1Key = matrixCacheKey({
        startDate,
        endDate,
        page: 1,
        pageSize: 25,
        search: '',
        department: 'All',
        status: '',
      });
      setMatrixCached(p1Key, matrixRes);
      setIsRefreshing(false);

      // 2. Background: KPIs + matrix pages 2–3 + analytics charts (do not block grid)
      api.getKpis(selectedDate).then(setKpis).catch(err => console.error('Error loading KPIs', err));
      api.getAnalytics(selectedDate).then(setAnalyticsData).catch(err => console.error('Error loading analytics', err));
      prefetchMatrixPages(api.getMatrix, {
        startDate,
        endDate,
        pageSize: 25,
        search: '',
        department: 'All',
        status: '',
      }, [2, 3]).catch(() => {});
    } catch (err) {
      console.error('Error loading attendance telemetry', err);
      setIsRefreshing(false);
    }
  };


  useEffect(() => {
    if (!currentUser) return;
    api.getAvailableMonths().then(res => {
      const months = res?.months || [];
      setAvailableMonths(months);
      if (months.length > 0) {
        const current = months.find(m => m.month === selectedMonth) || months[months.length - 1];
        setSelectedMonth(current.month);
        if (!current.available_dates?.includes(selectedDate)) {
          setSelectedDate(current.max_date);
        }
      }
    });
  }, [currentUser]);

  const handleMonthChange = (monthObj) => {
    if (!monthObj) return;
    setSelectedMonth(monthObj.month);
    if (monthObj.max_date) {
      setSelectedDate(monthObj.max_date);
    }
  };

  useEffect(() => {
    if (currentUser) {
      loadAllData();
    }
  }, [selectedDate, currentUser]);

  // Employees only have Self Profile + Sign-In Stream
  useEffect(() => {
    if (currentUser?.role === 'employee' && !['employee_view', 'employee_logs'].includes(activeTab)) {
      setActiveTab('employee_view');
    }
  }, [currentUser, activeTab]);

  const activeMonthObj = availableMonths.find(m => m.month === selectedMonth);
  const availableDates = activeMonthObj?.available_dates || [];

  const handleLoginSuccess = (user, token) => {
    setCurrentUser(user);
    try {
      localStorage.setItem('intune_portal_user', JSON.stringify(user));
      if (token) localStorage.setItem('intune_portal_token', token);
    } catch (e) {
      console.warn('Storage error', e);
    }

    if (user.role === 'employee') {
      setActiveTab('employee_view');
    } else {
      setActiveTab('matrix');
    }
  };

  const handleSignOut = () => {
    setCurrentUser(null);
    try {
      localStorage.removeItem('intune_portal_user');
      localStorage.removeItem('intune_portal_token');
    } catch (e) {
      console.warn('Storage error', e);
    }
  };

  const handleSwitchPersona = (roleKey) => {
    const targetUser = PRESET_USERS[roleKey];
    if (targetUser) {
      handleLoginSuccess(targetUser);
    }
  };

  // If user is not logged in, render LoginPage
  if (!currentUser) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  const isEmployee = currentUser.role === 'employee';

  return (
    <div className="h-[100dvh] flex flex-col overflow-hidden bg-[#f0f4f1] relative font-sans text-slate-800">
      
      {/* CleanMax DPR Grid Backdrop */}
      <GridBackdrop />

      {/* CleanMax Header */}
      <Header 
        selectedDate={selectedDate}
        onDateChange={setSelectedDate}
        availableMonths={availableMonths}
        selectedMonth={selectedMonth}
        onMonthChange={handleMonthChange}
        onOpenExport={() => setIsExportOpen(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        currentUser={currentUser}
        onSignOut={handleSignOut}
        onSwitchPersona={handleSwitchPersona}
      />

      {/* Main Container with CleanMax Side Rail & Content */}
      <div className="relative z-10 flex flex-1 min-w-0 min-h-0 overflow-hidden">
        
        {/* CleanMax Side Rail with Role-specific items */}
        <Sidebar 
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onOpenExport={() => setIsExportOpen(true)}
          currentUser={currentUser}
        />

        {/* Scrollable Main Content Area */}
        <main className="main-content">
          
          {/* KPI Stat Ribbon: displayed only on "Matrix Grid" and "Matrix Visuals" */}
          {(activeTab === 'matrix' || activeTab === 'analytics') && (
            <KpiCards kpis={kpis} selectedDate={selectedDate} />
          )}

          {/* Active Tab View */}
          <div className="animate-in fade-in duration-200">
            {/* greytHR Employee Self Service View */}
            {activeTab === 'employee_view' && (
              <EmployeePortal 
                currentUser={currentUser} 
                selectedDate={selectedDate} 
              />
            )}

            {/* Employee's personal Intune Sign-In Stream (locked to own account) */}
            {activeTab === 'employee_logs' && (
              <IntuneLogTable 
                lockedUser={currentUser.email}
                selectedDate={selectedDate}
                availableDates={availableDates}
                onDateChange={setSelectedDate}
              />
            )}

            {/* Company Attendance Matrix */}
            {activeTab === 'matrix' && (
              <AttendanceMatrix 
                matrixData={matrixData}
                selectedDate={selectedDate}
                selectedMonth={selectedMonth}
                onMatrixLoaded={setMatrixData}
              />
            )}

            {/* Attendance Analytics & Visual Trends — fetch on tab open only */}
            {activeTab === 'analytics' && (
              <VisualCharts
                analyticsData={analyticsData}
                selectedDate={selectedDate}
                onNeedAnalytics={(date) => {
                  api.getAnalytics(date).then(setAnalyticsData).catch(() => setAnalyticsData(null));
                }}
              />
            )}


            {/* Daily Roster Punches */}
            {activeTab === 'daily' && (
              <DailyAttendanceTable 
                dailyRecords={dailyRecords} 
                selectedDate={selectedDate} 
                availableDates={availableDates}
                onDateChange={setSelectedDate}
                onSelectTab={setActiveTab}
              />
            )}

            {/* Trusted Device vs Proxy / Buddy Punching Prevention (HR & SuperAdmin) */}
            {activeTab === 'buddy_punch' && (
              <BuddyPunchPrevention 
                dailyRecords={dailyRecords} 
                selectedDate={selectedDate}
                availableDates={availableDates}
                onDateChange={setSelectedDate}
                currentUser={currentUser}
              />
            )}

            {/* Raw Intune Diagnostics & Telemetry (Super Admin) */}
            {activeTab === 'logs' && (
              <IntuneLogTable 
                selectedDate={selectedDate}
                availableDates={availableDates}
                onDateChange={setSelectedDate}
              />
            )}
          </div>

        </main>

      </div>

      {/* Export Reports and Settings Modals */}
      <ExportModal 
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        selectedDate={selectedDate}
        matrixData={matrixData}
        dailyRecords={dailyRecords}
      />

      <SettingsModal 
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onUpdated={loadAllData}
      />

    </div>
  );
}