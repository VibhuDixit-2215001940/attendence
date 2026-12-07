import React, { useState, useRef, useEffect } from 'react';
import { 
  Eye, 
  EyeOff, 
  ChevronDown, 
  ChevronUp, 
  Check, 
  ArrowRight, 
  UserCheck, 
  ShieldCheck, 
  Sparkles,
  AlertCircle
} from 'lucide-react';
import GridBackdrop from '../components/GridBackdrop';
import { Logo } from '../components/Logo';
import { api } from '../services/api';

const DEMO_PERSONAS = [
  {
    role: 'superadmin',
    title: 'Super Admin',
    name: 'Vibhu Dixit',
    email: 'admin@cleanmax.com',
    password: 'admin123',
    badge: 'SA',
    category: 'Leadership & IT',
    color: 'border-purple-200 bg-purple-50 text-purple-700',
    dot: 'bg-purple-600',
    description: 'Full tenant control, shift rules config & Intune logs'
  },
  {
    role: 'hr',
    title: 'HR Manager',
    name: 'Amit Verma',
    email: 'hr@cleanmax.com',
    password: 'hr123',
    badge: 'HR',
    category: 'Human Resources',
    color: 'border-blue-200 bg-blue-50 text-blue-700',
    dot: 'bg-blue-600',
    description: 'Attendance matrix, daily roster & late trends'
  },
  {
    role: 'employee',
    title: 'Normal Employee',
    name: 'Avinash Peruri',
    email: 'avinash.peruri@cleanmax.com',
    password: 'emp123',
    badge: 'AP',
    category: 'Information Technology',
    color: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    dot: 'bg-emerald-600',
    description: 'greytHR self-service: personal punches & calendar'
  }
];

export default function LoginPage({ onLoginSuccess }) {
  const [email, setEmail] = useState('admin@cleanmax.com');
  const [password, setPassword] = useState('admin123');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  
  // Floating bottom-right role switcher state
  const [isRolePickerOpen, setIsRolePickerOpen] = useState(() => {
    return new URLSearchParams(window.location.search).get('picker') === 'open';
  });
  const rolePickerRef = useRef(null);


  const activePersona = DEMO_PERSONAS.find(p => p.email.toLowerCase() === email.toLowerCase()) || DEMO_PERSONAS[0];

  useEffect(() => {
    function handleClickOutside(event) {
      if (rolePickerRef.current && !rolePickerRef.current.contains(event.target)) {
        setIsRolePickerOpen(false);
      }
    }
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  const handleSignIn = async (e) => {
    if (e) e.preventDefault();
    if (!email || !password) {
      setErrorMsg('Please enter both your email/username and password.');
      return;
    }

    setIsLoading(true);
    setErrorMsg('');

    try {
      const data = await api.login(email, password);
      if (data && data.user) {
        onLoginSuccess(data.user, data.token);
      } else {
        setErrorMsg('Authentication failed. Please verify credentials.');
      }
    } catch (err) {
      const detail = err.response?.data?.detail || err.message || 'Login failed. Please check your credentials.';
      setErrorMsg(detail);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectRole = async (persona, autoSubmit = false) => {
    setEmail(persona.email);
    setPassword(persona.password);
    setErrorMsg('');
    setIsRolePickerOpen(false);

    if (autoSubmit) {
      setIsLoading(true);
      try {
        const data = await api.login(persona.email, persona.password);
        if (data && data.user) {
          onLoginSuccess(data.user, data.token);
        }
      } catch (err) {
        setErrorMsg(err.response?.data?.detail || 'Quick login failed.');
      } finally {
        setIsLoading(false);
      }
    }
  };

  const handleMicrosoftLogin = async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const data = await api.login(email || 'admin@cleanmax.com', password || 'admin123');
      onLoginSuccess(data.user, data.token);
    } catch (err) {
      setErrorMsg('Microsoft Single Sign-On simulation failed.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center p-4 relative overflow-y-auto bg-[#f1f5f9] font-sans text-slate-800">
      
      {/* Grid Backdrop */}
      <GridBackdrop />

      {/* Main Container */}
      <div className="w-full max-w-[420px] mx-auto flex flex-col items-center relative z-10 my-auto">
        
        {/* Main Login Card */}
        <div className="w-full bg-white rounded-3xl border border-slate-200/90 shadow-[0_20px_50px_-20px_rgba(15,23,42,0.18)] p-6 sm:p-8 flex flex-col items-center">
          
          {/* Attendance Logo */}
          <div className="mb-4">
            <Logo />
          </div>

          {/* Heading */}
          <div className="text-center mb-6">
            <h1 className="text-2xl font-extrabold text-[#111827] tracking-tight m-0">
              Attendance
            </h1>
            <p className="text-xs text-slate-500 font-medium mt-1 mb-0">
              Sign in to continue
            </p>
          </div>

          {/* Error Message */}
          {errorMsg && (
            <div className="w-full mb-4 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0 text-rose-500" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Sign In Form */}
          <form onSubmit={handleSignIn} className="w-full flex flex-col gap-3.5">
            
            {/* Username or Email */}
            <div>
              <label 
                htmlFor="username" 
                className="block text-xs font-bold text-slate-700 mb-1.5"
              >
                Username or Email
              </label>
              <div className="relative">
                <input
                  id="username"
                  type="text"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@cleanmax.com"
                  required
                  className="w-full py-2.5 px-3.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#4f46e5]/25 focus:border-[#4f46e5] transition-all text-slate-800 placeholder-slate-400 font-medium"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label 
                htmlFor="password" 
                className="block text-xs font-bold text-slate-700 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full py-2.5 pl-3.5 pr-10 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#4f46e5]/25 focus:border-[#4f46e5] transition-all text-slate-800 placeholder-slate-400 font-medium"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 w-10 flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
                  title={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {/* Sign In Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full mt-2 py-3 px-4 rounded-xl bg-[#4f46e5] hover:bg-[#4338ca] text-white text-sm font-bold shadow-sm transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-[0.99] disabled:opacity-70 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Signing In...</span>
                </>
              ) : (
                <span>Sign In</span>
              )}
            </button>

            {/* OR Divider */}
            <div className="relative flex py-1 items-center my-1">
              <div className="flex-grow border-t border-slate-200"></div>
              <span className="flex-shrink mx-3 text-xs font-bold text-slate-400 uppercase tracking-wider">
                OR
              </span>
              <div className="flex-grow border-t border-slate-200"></div>
            </div>

            {/* Sign in with Microsoft Button */}
            <button
              type="button"
              onClick={handleMicrosoftLogin}
              disabled={isLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-sm font-semibold transition-all shadow-2xs flex items-center justify-center gap-2.5 cursor-pointer active:scale-[0.99]"
            >
              {/* Microsoft 4-color square logo */}
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 21 21">
                <rect x="1" y="1" width="9" height="9" fill="#f25022"/>
                <rect x="11" y="1" width="9" height="9" fill="#7fba00"/>
                <rect x="1" y="11" width="9" height="9" fill="#00a4ef"/>
                <rect x="11" y="11" width="9" height="9" fill="#ffb900"/>
              </svg>
              <span>Sign in with Microsoft</span>
            </button>

          </form>

        </div>

      </div>

      {/* Floating Separate Role Switcher Icon / Button at Bottom-Right Corner */}
      <div ref={rolePickerRef} className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50">
        
        {/* Floating Trigger Pill */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsRolePickerOpen(prev => !prev);
          }}
          className={`flex items-center gap-2.5 p-1.5 sm:py-2 sm:px-3 rounded-full border transition-all cursor-pointer shadow-lg select-none ${
            isRolePickerOpen
              ? "bg-white border-[#4f46e5] ring-3 ring-[#4f46e5]/20 shadow-xl"
              : "bg-white hover:bg-slate-50 border-slate-300"
          }`}
          aria-expanded={isRolePickerOpen}
          title="Switch Demo Role"
        >
          {/* Avatar icon */}
          <div
            className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0 border ${activePersona.color}`}
          >
            {activePersona.badge}
          </div>

          <div className="text-left hidden sm:block">
            <div className="flex items-center gap-1.5 leading-none mb-0.5">
              <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Role:</span>
              <span className="text-xs font-bold text-slate-800 truncate max-w-[120px]">
                {activePersona.name}
              </span>
            </div>
            <div className="text-[10px] text-slate-400 leading-none">
              {activePersona.title} ({DEMO_PERSONAS.length} roles)
            </div>
          </div>

          {isRolePickerOpen ? (
            <ChevronDown size={16} className="text-[#4f46e5] mr-0.5" />
          ) : (
            <ChevronUp size={16} className="text-slate-400 mr-0.5" />
          )}
        </button>

        {/* Upward Floating Role Picker Menu */}
        {isRolePickerOpen && (
          <div
            className="absolute bottom-[calc(100%+10px)] right-0 w-[330px] max-w-[calc(100vw-32px)] bg-white border border-slate-200/90 rounded-2xl shadow-2xl p-3 flex flex-col gap-2 z-50 animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Menu Header */}
            <div className="border-b border-slate-100 pb-2 px-1 flex justify-between items-center">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <Sparkles size={13} className="text-amber-500" />
                Switch Demo Role
              </span>
              <span className="text-[10px] text-slate-400">1-Click Auto-Fill</span>
            </div>

            {/* Personas List */}
            <div className="space-y-1.5">
              {DEMO_PERSONAS.map((persona) => {
                const isSelected = email.toLowerCase() === persona.email.toLowerCase();
                return (
                  <div
                    key={persona.role}
                    onClick={() => handleSelectRole(persona, false)}
                    className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                      isSelected
                        ? "bg-indigo-50/70 border-indigo-300 ring-1 ring-indigo-400/20"
                        : "bg-white hover:bg-slate-50 border-slate-150"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 border ${persona.color}`}
                      >
                        {persona.badge}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 leading-tight">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {persona.name}
                          </span>
                          <span className={`text-[9px] px-1 py-0.2 rounded border font-bold ${persona.color}`}>
                            {persona.title}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 truncate mt-0.5">
                          {persona.email} &bull; <code>{persona.password}</code>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectRole(persona, true);
                        }}
                        className="p-1 px-2 text-[10px] font-bold bg-[#4f46e5] hover:bg-[#4338ca] text-white rounded-lg transition-colors flex items-center gap-1 shadow-2xs cursor-pointer"
                        title="Login directly with this role"
                      >
                        <span>Login</span>
                        <ArrowRight size={10} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-100 px-1 flex items-center justify-between text-[10px] text-slate-400">
              <span>Super Admin &bull; HR &bull; Staff</span>
              <span>Intune & Entra ID</span>
            </div>

          </div>
        )}

      </div>

    </div>
  );
}
