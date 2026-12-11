import React, { useState } from 'react';
import { Eye, EyeOff, AlertCircle } from 'lucide-react';
import { api } from '../services/api';
import LightfallLayer from '../components/LightfallLayer';

const DEMO_EMPLOYEE = {
  email: 'noah.patel@attendance.local',
  password: 'DemoEmp1!',
};

const DEMO_ADMIN = {
  email: 'admin@attendance.local',
  password: 'DemoAdmin1!',
};

export default function LoginPage({ onLoginSuccess, onBack }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loginWith = async (loginEmail, loginPassword) => {
    setIsLoading(true);
    setErrorMsg('');

    try {
      const data = await api.login(loginEmail, loginPassword);
      if (data && data.user) {
        onLoginSuccess(data.user, data.token);
      } else {
        setErrorMsg('Authentication failed. Please verify credentials.');
      }
    } catch (err) {
      const detail =
        err.response?.data?.detail ||
        err.message ||
        'Login failed. Please check your credentials.';
      setErrorMsg(detail);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignIn = async (e) => {
    if (e) e.preventDefault();
    if (!email || !password) {
      setErrorMsg('Please enter both your email/username and password.');
      return;
    }
    await loginWith(email, password);
  };

  const useDemoEmployee = async () => {
    setEmail(DEMO_EMPLOYEE.email);
    setPassword(DEMO_EMPLOYEE.password);
    await loginWith(DEMO_EMPLOYEE.email, DEMO_EMPLOYEE.password);
  };

  const useDemoAdmin = async () => {
    setEmail(DEMO_ADMIN.email);
    setPassword(DEMO_ADMIN.password);
    await loginWith(DEMO_ADMIN.email, DEMO_ADMIN.password);
  };

  const handleMicrosoftLogin = async () => {
    setErrorMsg(
      'Microsoft Single Sign-On is not configured for this environment. Sign in with email and password.',
    );
  };

  return (
    <div className="relative min-h-[100dvh] w-full overflow-y-auto bg-black text-white">
      <LightfallLayer />

      <div className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-6 py-8 sm:px-8">
        <div className="flex items-center justify-between">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="text-[12px] font-medium text-zinc-500 transition hover:text-white"
            >
              ← Home
            </button>
          ) : (
            <span />
          )}
          <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-zinc-600">
            Portal
          </span>
        </div>

        <div className="flex flex-1 flex-col justify-center py-10">
          <h1 className="m-0 text-[2.5rem] font-semibold leading-none tracking-tight text-white sm:text-[2.75rem]">
            Attendance
          </h1>
          <p className="mt-3 mb-0 max-w-[28ch] text-[15px] leading-relaxed text-zinc-500">
            Sign in to see who&apos;s in, who&apos;s away, and how the day is tracking.
          </p>

          {errorMsg && (
            <div className="mt-6 flex items-start gap-2 border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-300">
              <AlertCircle size={14} className="mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSignIn} className="mt-10 flex flex-col gap-7">
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={useDemoEmployee}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600 transition hover:text-zinc-300 disabled:opacity-50"
              >
                <Eye size={12} />
                demo user
              </button>
              <button
                type="button"
                onClick={useDemoAdmin}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600 transition hover:text-zinc-300 disabled:opacity-50"
              >
                <Eye size={12} />
                demo admin
              </button>
            </div>

            <div>
              <label
                htmlFor="username"
                className="mb-2 block text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500"
              >
                Email
              </label>
              <input
                id="username"
                type="text"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                autoComplete="username"
                required
                className="w-full border-0 border-b border-zinc-700 bg-transparent px-0 py-2.5 text-[15px] text-white outline-none transition placeholder:text-zinc-600 focus:border-orange-400"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-2 block text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500"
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
                  autoComplete="current-password"
                  required
                  className="w-full border-0 border-b border-zinc-700 bg-transparent py-2.5 pr-10 text-[15px] text-white outline-none transition placeholder:text-zinc-600 focus:border-orange-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-zinc-500 transition hover:text-zinc-300"
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="mt-2 inline-flex h-12 w-full items-center justify-center bg-white text-sm font-semibold text-black transition hover:bg-zinc-200 disabled:opacity-60"
            >
              {isLoading ? (
                <span className="inline-flex items-center gap-2">
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-black/20 border-t-black" />
                  Signing in…
                </span>
              ) : (
                'Sign in'
              )}
            </button>

            <button
              type="button"
              onClick={handleMicrosoftLogin}
              disabled={isLoading}
              className="inline-flex h-11 w-full items-center justify-center gap-2.5 border border-zinc-800 bg-transparent text-sm font-medium text-zinc-300 transition hover:border-zinc-600 hover:text-white disabled:opacity-60"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 21 21" aria-hidden>
                <rect x="1" y="1" width="9" height="9" fill="#f25022" />
                <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
                <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
                <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
              </svg>
              Microsoft
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
