import React, { useId, useState } from 'react';
import { CheckCircle2, ChevronDown, Globe2, Mail } from 'lucide-react';
import { cn } from '@/lib/utils';

const FOOTER_COLUMNS = [
  {
    title: 'Product',
    links: [
      { label: 'Attendance matrix', href: '#product' },
      { label: 'Intune presence', href: '#product' },
      { label: 'Buddy-punch checks', href: '#product' },
      { label: 'Exports & reports', href: '#product' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'About', href: '#company' },
      { label: 'Careers', href: '#company' },
      { label: 'Security', href: '#company' },
      { label: 'Contact', href: '#company' },
    ],
  },
  {
    title: 'Resources',
    links: [
      { label: 'Docs', href: '#resources' },
      { label: 'Changelog', href: '#resources' },
      { label: 'Status', href: '#status' },
      { label: 'Support', href: '#resources' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { label: 'Privacy', href: '#legal' },
      { label: 'Terms', href: '#legal' },
      { label: 'Cookies', href: '#legal' },
      { label: 'DPA', href: '#legal' },
    ],
  },
];

const LOCALES = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'hi-IN', label: 'हिन्दी (IN)' },
];

/**
 * Footer 13 — full sitemap footer with newsletter, status, and locale
 * (React Bits Pro style, adapted for Attendance).
 */
export function Footer13({
  className,
  brand = 'Attendance',
  tagline = 'Workforce presence, Intune signals, and live attendance in one place.',
  onSignIn,
}) {
  const formId = useId();
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState('idle'); // idle | loading | success | error
  const [locale, setLocale] = useState(LOCALES[0].code);
  const [localeOpen, setLocaleOpen] = useState(false);

  const handleSubscribe = (e) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setStatus('error');
      return;
    }
    setStatus('loading');
    window.setTimeout(() => {
      setStatus('success');
      setEmail('');
    }, 650);
  };

  const localeLabel = LOCALES.find((l) => l.code === locale)?.label ?? locale;

  return (
    <footer
      className={cn(
        'relative w-full border-t border-white/10 bg-black text-white',
        className,
      )}
    >
      <div className="mx-auto w-full max-w-6xl px-6 py-14 sm:px-8 lg:py-16">
        {/* Newsletter + brand */}
        <div className="flex flex-col gap-8 border-b border-white/10 pb-12 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
          <div className="max-w-md">
            <p className="m-0 text-sm font-semibold tracking-wide text-orange-400">
              Stay in the loop
            </p>
            <h2 className="mt-2 m-0 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Attendance updates in your inbox
            </h2>
            <p className="mt-3 m-0 text-sm leading-relaxed text-zinc-400">
              Product notes, presence tips, and release highlights — no spam.
            </p>
          </div>

          <form
            onSubmit={handleSubscribe}
            className="w-full max-w-md"
            noValidate
            aria-describedby={`${formId}-hint`}
          >
            <label htmlFor={formId} className="sr-only">
              Work email
            </label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
              <div className="relative flex-1">
                <Mail
                  size={15}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500"
                />
                <input
                  id={formId}
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (status === 'error' || status === 'success') setStatus('idle');
                  }}
                  placeholder="you@company.com"
                  autoComplete="email"
                  aria-invalid={status === 'error'}
                  className={cn(
                    'h-11 w-full rounded-full border bg-zinc-950/80 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 outline-none transition',
                    status === 'error'
                      ? 'border-rose-500/60 focus:border-rose-400'
                      : 'border-white/15 focus:border-orange-400/70',
                  )}
                />
              </div>
              <button
                type="submit"
                disabled={status === 'loading'}
                className="inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-white px-5 text-sm font-semibold text-black transition hover:bg-zinc-100 disabled:opacity-70"
              >
                {status === 'loading' ? 'Joining…' : 'Subscribe'}
              </button>
            </div>
            <p
              id={`${formId}-hint`}
              role="status"
              aria-live="polite"
              className={cn(
                'mt-2 m-0 text-xs',
                status === 'error' && 'text-rose-400',
                status === 'success' && 'text-emerald-400',
                (status === 'idle' || status === 'loading') && 'text-zinc-500',
              )}
            >
              {status === 'error' && 'Enter a valid work email.'}
              {status === 'success' && 'You’re on the list — thanks for joining.'}
              {(status === 'idle' || status === 'loading') &&
                'Unsubscribe anytime. We respect your inbox.'}
            </p>
          </form>
        </div>

        {/* Sitemap */}
        <div className="grid grid-cols-2 gap-8 py-12 sm:grid-cols-4">
          {FOOTER_COLUMNS.map((col) => (
            <div key={col.title}>
              <p className="m-0 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500">
                {col.title}
              </p>
              <ul className="mt-4 m-0 list-none space-y-2.5 p-0">
                {col.links.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      className="text-sm text-zinc-300 transition hover:text-white"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Brand + CTA strip */}
        <div className="flex flex-col gap-4 border-t border-white/10 pt-8 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="m-0 text-lg font-semibold tracking-tight text-white">{brand}</p>
            <p className="mt-1 m-0 max-w-sm text-sm text-zinc-500">{tagline}</p>
          </div>
          {onSignIn && (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex h-10 items-center justify-center self-start rounded-full border border-white/15 bg-white/5 px-4 text-sm font-semibold text-white transition hover:bg-white/10 sm:self-auto"
            >
              Sign in to portal
            </button>
          )}
        </div>

        {/* Status + locale + copyright */}
        <div className="mt-8 flex flex-col gap-4 border-t border-white/10 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-zinc-500">
            <a
              href="#status"
              className="inline-flex items-center gap-1.5 text-emerald-400/90 transition hover:text-emerald-300"
            >
              <CheckCircle2 size={14} className="shrink-0" />
              <span className="font-medium">All systems operational</span>
            </a>
            <span className="hidden text-zinc-700 sm:inline" aria-hidden>
              ·
            </span>
            <p className="m-0">
              © {new Date().getFullYear()} {brand}. All rights reserved.
            </p>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setLocaleOpen((o) => !o)}
              aria-haspopup="listbox"
              aria-expanded={localeOpen}
              className="inline-flex h-9 items-center gap-2 rounded-full border border-white/12 bg-zinc-950/60 px-3 text-xs font-medium text-zinc-300 transition hover:border-white/20 hover:text-white"
            >
              <Globe2 size={14} className="text-zinc-500" />
              <span>{localeLabel}</span>
              <ChevronDown
                size={14}
                className={cn('text-zinc-500 transition', localeOpen && 'rotate-180')}
              />
            </button>

            {localeOpen && (
              <ul
                role="listbox"
                aria-label="Locale"
                className="absolute bottom-full right-0 z-20 mb-2 min-w-[11rem] overflow-hidden rounded-xl border border-white/12 bg-zinc-950 py-1 shadow-xl"
              >
                {LOCALES.map((item) => (
                  <li key={item.code} role="option" aria-selected={item.code === locale}>
                    <button
                      type="button"
                      onClick={() => {
                        setLocale(item.code);
                        setLocaleOpen(false);
                      }}
                      className={cn(
                        'flex w-full px-3 py-2 text-left text-xs transition hover:bg-white/5',
                        item.code === locale ? 'font-semibold text-white' : 'text-zinc-400',
                      )}
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
}

export default Footer13;
