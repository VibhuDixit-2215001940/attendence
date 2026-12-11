import React from 'react';
import { 
  Grid, 
  BarChart3, 
  ListChecks, 
  Database, 
  Sliders, 
  UserCheck,
  ShieldCheck,
  ShieldAlert,
  Laptop
} from 'lucide-react';
export default function Sidebar({ 
  activeTab, 
  onSelectTab, 
  onOpenSettings, 
  onOpenExport,
  onOpenUpload,
  currentUser
}) {
  const role = currentUser?.role || 'superadmin';
  const isSuperAdmin = role === 'superadmin';
  const isHR = role === 'hr';
  const isEmployee = role === 'employee';

  let navItems = [];

  if (isSuperAdmin) {
    navItems = [
      {
        id: 'matrix',
        label: 'Attendance Chart',
        icon: Grid
      },
      {
        id: 'analytics',
        label: 'Matrix Visuals',
        icon: BarChart3
      },
      {
        id: 'daily',
        label: 'Punch In/Out',
        icon: ListChecks
      },
      {
        id: 'buddy_punch',
        label: 'Device Compliance',
        icon: ShieldAlert,
        hasAlert: true
      },
      {
        id: 'employee_view',
        label: 'Self Profile',
        icon: UserCheck
      },
      {
        id: 'logs',
        label: 'Intune Raw Logs',
        icon: Database
      }
    ];
  } else if (isHR) {
    navItems = [
      {
        id: 'matrix',
        label: 'Attendance Chart',
        icon: Grid
      },
      {
        id: 'analytics',
        label: 'Matrix Visuals',
        icon: BarChart3
      },
      {
        id: 'daily',
        label: 'Punch In/Out',
        icon: ListChecks
      },
      {
        id: 'buddy_punch',
        label: 'Device Compliance',
        icon: ShieldAlert,
        hasAlert: true
      },
      {
        id: 'employee_view',
        label: 'Self Profile',
        icon: UserCheck
      }
    ];
  } else {
    // Normal Employee — Self Profile + personal Sign-In Stream only
    navItems = [
      {
        id: 'employee_view',
        label: 'Self Profile',
        icon: UserCheck
      },
      {
        id: 'employee_logs',
        label: 'My Sign-In Stream',
        icon: Laptop
      }
    ];
  }

  return (
    <aside className="side-rail relative hidden md:flex w-[205px] shrink-0 m-2 mr-0 rounded-2xl border border-white/25 bg-white/95 backdrop-blur-sm shadow-sm p-2.5 flex-col z-20 overflow-hidden h-[calc(100%-1rem)]">
      <div className="side-rail__glow" aria-hidden="true" />
      <div className="side-rail__line" aria-hidden="true" />

      {/* Scrollable Container with internal scrolling for Enterprise Ops & Administration */}
      <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-0.5 space-y-3 flex flex-col justify-between sidebar-scroll">
        
        {/* Top Navigation: Enterprise Ops */}
        <div className="flex flex-col gap-1 shrink-0">
          <div className="px-2 py-1.5 mb-1 flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-indigo-800">
              {isEmployee ? 'Self Service' : isHR ? 'HR Operations' : 'Enterprise Ops'}
            </span>
            <span className={`text-[8px] font-bold px-1.5 py-0.5 rounded uppercase ${
              isSuperAdmin ? 'bg-purple-100 text-purple-800' : isHR ? 'bg-blue-100 text-blue-800' : 'bg-indigo-100 text-indigo-800'
            }`}>
              {isSuperAdmin ? 'Admin' : isHR ? 'HR' : 'Staff'}
            </span>
          </div>

          <div className="flex flex-col gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onSelectTab(item.id)}
                  className={`side-link relative w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer ${
                    isActive
                      ? "side-link--active bg-indigo-50 text-indigo-900 border border-indigo-200 font-bold"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent font-medium"
                  }`}
                >
                  <span className="side-link__dot" />
                  <Icon size={17} className={isActive ? "text-indigo-600 shrink-0" : "text-slate-400 shrink-0"} />
                  <div className="flex flex-col leading-tight overflow-hidden flex-1">
                    <span className="text-xs truncate">{item.label}</span>
                    {item.sublabel && (
                      <span className="text-[9px] text-slate-400 font-normal truncate">{item.sublabel}</span>
                    )}
                  </div>
                  {item.hasAlert && (
                    <span 
                      className="absolute top-1.5 right-2 w-3.5 h-3.5 rounded-full bg-rose-500 text-white flex items-center justify-center text-[9px] font-black shadow-xs ring-1 ring-white"
                      title="Device compliance alerts"
                    >
                      !
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom: Shift Rules for Admin + HR */}
        {(isSuperAdmin || isHR) && (
          <div className="pt-2 border-t border-slate-100 flex flex-col gap-1 mt-auto shrink-0">
            <div className="px-2 py-1">
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                Administration
              </div>
            </div>

            <button
              onClick={onOpenSettings}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:text-indigo-800 hover:bg-indigo-50/60 border border-transparent transition-colors cursor-pointer"
            >
              <Sliders size={15} className="text-slate-400" />
              <span>Shift Rules</span>
            </button>
          </div>
        )}

      </div>

    </aside>
  );
}
