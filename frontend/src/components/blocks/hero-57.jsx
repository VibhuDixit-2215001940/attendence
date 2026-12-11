import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

const POINT_COUNT = 180;
const VIEW_W = 1200;
const VIEW_H = 420;
const PAD_X = 0;
const PAD_TOP = 48;
const PAD_BOTTOM = 36;

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/** Pure gaussian hill — same silk as the Hero 57 / solar reference */
function gaussian(t, peak = 0.48, width = 0.22) {
  const z = (t - peak) / width;
  return Math.exp(-(z * z));
}

/**
 * Outer present curve = clean bell (no wobble).
 * Away / on-site stay soft secondary lines underneath.
 */
function buildSeries() {
  const present = [];
  const away = [];
  const onsite = [];

  for (let i = 0; i < POINT_COUNT; i++) {
    const t = i / (POINT_COUNT - 1);
    const bell = gaussian(t, 0.48, 0.235);

    // Floor near dawn/dusk, peak mid-day — continuous C∞ curve
    present.push(lerp(3, 152, bell));

    // Soft secondary home/away-style undulation (much lower amplitude)
    const awayWave =
      0.35 +
      0.45 * Math.sin(t * Math.PI * 2.1) +
      0.2 * Math.sin(t * Math.PI * 4.2 + 0.6);
    away.push(clamp(lerp(4, 22, awayWave * (0.35 + bell * 0.65)), 2, 36));

    onsite.push(clamp(lerp(38, 94, bell) + Math.sin(t * Math.PI * 1.8) * 1.5, 28, 98));
  }

  return { present, away, onsite };
}

function minutesToLabel(totalMinutes) {
  const h = Math.floor(totalMinutes / 60) % 24;
  const m = Math.floor(totalMinutes % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Centripetal Catmull–Rom → cubic Bezier.
 * Passes through every sample; with a pure gaussian series this is glass-smooth.
 */
function seriesToSmoothPath(values, yFor, xFor) {
  if (values.length < 2) {
    if (!values.length) return '';
    return `M ${xFor(0)} ${yFor(values[0])}`;
  }

  const pts = values.map((v, i) => ({ x: xFor(i), y: yFor(v) }));
  let d = `M ${pts[0].x} ${pts[0].y}`;

  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;

    // Standard Catmull–Rom (alpha≈0) with gentle handles
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }

  return d;
}

function seriesToSmoothArea(values, yFor, xFor, baselineY) {
  const line = seriesToSmoothPath(values, yFor, xFor);
  const lastX = xFor(values.length - 1);
  const firstX = xFor(0);
  return `${line} L ${lastX} ${baselineY} L ${firstX} ${baselineY} Z`;
}

/**
 * Hero 57 — centered hero over a full-width attendance area chart
 * with a hover / drag time crosshair.
 */
export function Hero57({
  className,
  title = (
    <>
      Your team,
      <br />
      clocked with clarity.
    </>
  ),
  description = "See who's in, who's away, and how the day is tracking.",
  primaryCta = { label: 'Sign in', href: '#' },
  secondaryCta = { label: 'See how it works', href: '#' },
  onPrimaryClick,
  onSecondaryClick,
}) {
  const series = useMemo(() => buildSeries(), []);
  const chartRef = useRef(null);
  const dragging = useRef(false);
  const rafRef = useRef(0);
  const pendingIndex = useRef(null);

  const defaultIndex = Math.round((POINT_COUNT - 1) * 0.56);
  const [index, setIndex] = useState(defaultIndex);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
  }, []);

  const xFor = useCallback((i) => {
    const t = i / (POINT_COUNT - 1);
    return PAD_X + t * (VIEW_W - PAD_X * 2);
  }, []);

  const presentY = useCallback((count) => {
    const max = 170;
    const norm = clamp(count / max, 0, 1);
    return VIEW_H - PAD_BOTTOM - norm * (VIEW_H - PAD_TOP - PAD_BOTTOM);
  }, []);

  const awayY = useCallback((count) => {
    const max = 45;
    const norm = clamp(count / max, 0, 1);
    const band = (VIEW_H - PAD_TOP - PAD_BOTTOM) * 0.28;
    return VIEW_H - PAD_BOTTOM - norm * band - 8;
  }, []);

  const onsiteY = useCallback((pct) => {
    const norm = clamp(pct / 100, 0, 1);
    const band = (VIEW_H - PAD_TOP - PAD_BOTTOM) * 0.22;
    return VIEW_H - PAD_BOTTOM - norm * band;
  }, []);

  const pointerToIndex = useCallback((clientX) => {
    const el = chartRef.current;
    if (!el) return defaultIndex;
    const rect = el.getBoundingClientRect();
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    return Math.round(ratio * (POINT_COUNT - 1));
  }, [defaultIndex]);

  const commitIndex = useCallback((next) => {
    pendingIndex.current = next;
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      if (pendingIndex.current == null) return;
      setIndex(pendingIndex.current);
      pendingIndex.current = null;
    });
  }, []);

  const onPointerMove = (e) => {
    commitIndex(pointerToIndex(e.clientX));
  };

  const onPointerDown = (e) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    commitIndex(pointerToIndex(e.clientX));
  };

  const onPointerUp = () => {
    dragging.current = false;
  };

  const onPointerLeave = () => {
    if (!dragging.current) {
      // Ease back toward "now" when leaving — optional soft return
      // Keep last hover position for continuity
    }
  };

  const presentNow = series.present[index];
  const awayNow = series.away[index];
  const onsiteNow = series.onsite[index];

  const dayStart = 6 * 60;
  const daySpan = 14 * 60;
  const timeLabel = minutesToLabel(dayStart + (index / (POINT_COUNT - 1)) * daySpan);
  const isNow = Math.abs(index - defaultIndex) <= 2;

  const crossX = xFor(index);
  const presentCrossY = presentY(presentNow);
  const awayCrossY = awayY(awayNow);

  const baselineY = VIEW_H - PAD_BOTTOM;
  const fullPresentPath = seriesToSmoothPath(series.present, presentY, xFor);
  const fullPresentArea = seriesToSmoothArea(series.present, presentY, xFor, baselineY);

  const bars = [];
  for (let i = index; i < POINT_COUNT; i += 2) {
    const t = (i - index) / Math.max(1, POINT_COUNT - index);
    const h =
      (1 - smoothstep(t)) * (baselineY - presentY(series.present[i])) * 0.28 +
      Math.sin(i * 0.35) * 6 +
      8;
    bars.push({
      x: xFor(i),
      y: baselineY - Math.max(4, h),
      h: Math.max(4, h),
      opacity: 0.07 + (1 - t) * 0.14,
    });
  }

  const tooltipLeftPct = (index / (POINT_COUNT - 1)) * 100;

  return (
    <section
      className={cn(
        'relative flex min-h-[100dvh] w-full flex-col items-center justify-between bg-black text-white',
        className,
      )}
    >
      <div
        className={cn(
          'relative z-20 mx-auto flex w-full max-w-3xl flex-col items-center px-6 pt-16 text-center sm:pt-20 md:pt-24',
          'transition-all duration-700 ease-out',
          entered ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0',
        )}
      >
        <h1 className="m-0 text-[clamp(2.25rem,6vw,3.75rem)] font-semibold leading-[1.08] tracking-tight text-white">
          {title}
        </h1>
        <p className="mt-4 max-w-xl text-balance text-[15px] leading-relaxed text-zinc-400 sm:text-base">
          {description}
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-5">
          {onPrimaryClick ? (
            <button
              type="button"
              onClick={onPrimaryClick}
              className="inline-flex h-11 items-center justify-center rounded-full bg-white px-6 text-sm font-semibold text-black transition hover:bg-zinc-100 active:scale-[0.98]"
            >
              {primaryCta.label}
            </button>
          ) : (
            <a
              href={primaryCta.href}
              className="inline-flex h-11 items-center justify-center rounded-full bg-white px-6 text-sm font-semibold text-black transition hover:bg-zinc-100 active:scale-[0.98]"
            >
              {primaryCta.label}
            </a>
          )}

          {onSecondaryClick ? (
            <button
              type="button"
              onClick={onSecondaryClick}
              className="group inline-flex items-center gap-1.5 text-sm font-medium text-white/90 transition hover:text-white"
            >
              {secondaryCta.label}
              <span className="transition-transform group-hover:translate-x-0.5" aria-hidden>
                →
              </span>
            </button>
          ) : (
            <a
              href={secondaryCta.href}
              className="group inline-flex items-center gap-1.5 text-sm font-medium text-white/90 transition hover:text-white"
            >
              {secondaryCta.label}
              <span className="transition-transform group-hover:translate-x-0.5" aria-hidden>
                →
              </span>
            </a>
          )}
        </div>
      </div>

      <div
        className={cn(
          'relative z-10 mt-8 w-full flex-1 pb-10 transition-all duration-1000 ease-out delay-150',
          entered ? 'translate-y-0 opacity-100' : 'translate-y-8 opacity-0',
        )}
      >
        <div
          className="pointer-events-none absolute z-30 -translate-x-1/2 transition-[left] duration-75 ease-out"
          style={{
            left: `clamp(9rem, ${tooltipLeftPct}%, calc(100% - 9rem))`,
            top: '0%',
          }}
        >
          <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-zinc-900/90 px-4 py-2.5 shadow-[0_8px_32px_rgba(0,0,0,0.45)] backdrop-blur-md">
            <div className="flex flex-col leading-tight">
              <span className="text-sm font-semibold tabular-nums text-white">{timeLabel}</span>
              <span className={cn('text-[11px] font-medium', isNow ? 'text-orange-400' : 'text-zinc-500')}>
                {isNow ? 'Now' : 'Live'}
              </span>
            </div>
            <div className="h-8 w-px bg-white/10" />
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-orange-400 shadow-[0_0_8px_rgba(251,146,60,0.8)]" />
              <div className="flex flex-col leading-tight">
                <span className="text-[10px] text-zinc-500">Present</span>
                <span className="text-sm font-semibold tabular-nums text-white">
                  {Math.round(presentNow)}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-zinc-400" />
              <div className="flex flex-col leading-tight">
                <span className="text-[10px] text-zinc-500">Away</span>
                <span className="text-sm font-semibold tabular-nums text-white">
                  {Math.round(awayNow)}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-zinc-600" />
              <div className="flex flex-col leading-tight">
                <span className="text-[10px] text-zinc-500">On-site</span>
                <span className="text-sm font-semibold tabular-nums text-white">
                  {Math.round(onsiteNow)}%
                </span>
              </div>
            </div>
          </div>
        </div>

        <div
          ref={chartRef}
          className="relative mt-14 h-[min(52vh,460px)] w-full cursor-crosshair touch-none select-none"
          onPointerMove={onPointerMove}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={onPointerLeave}
          role="slider"
          aria-label="Scrub attendance chart through the workday"
          aria-valuemin={0}
          aria-valuemax={POINT_COUNT - 1}
          aria-valuenow={index}
          aria-valuetext={`${timeLabel}, ${Math.round(presentNow)} present, ${Math.round(awayNow)} away, ${Math.round(onsiteNow)} percent on-site`}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              setIndex((i) => clamp(i - 1, 0, POINT_COUNT - 1));
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              setIndex((i) => clamp(i + 1, 0, POINT_COUNT - 1));
            }
          }}
        >
          <svg
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full"
          >
            <defs>
              <linearGradient id="hero57-present-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fb923c" stopOpacity="0.45" />
                <stop offset="55%" stopColor="#fb923c" stopOpacity="0.12" />
                <stop offset="100%" stopColor="#fb923c" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="hero57-glow" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#fb923c" stopOpacity="0" />
                <stop offset="50%" stopColor="#fb923c" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#fb923c" stopOpacity="0" />
              </linearGradient>
              <filter id="hero57-soft-glow" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="4" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              {/* One continuous curve; clip solid past / dashed future */}
              <clipPath id="hero57-clip-past">
                <rect x="0" y="0" width={Math.max(0, crossX)} height={VIEW_H} />
              </clipPath>
              <clipPath id="hero57-clip-future">
                <rect x={crossX} y="0" width={Math.max(0, VIEW_W - crossX)} height={VIEW_H} />
              </clipPath>
            </defs>

            <ellipse
              cx={xFor(Math.round((POINT_COUNT - 1) * 0.48))}
              cy={presentY(145) + 40}
              rx={280}
              ry={90}
              fill="url(#hero57-glow)"
            />

            {bars.map((b, i) => (
              <rect
                key={`bar-${i}`}
                x={b.x - 1.5}
                y={b.y}
                width={3}
                height={b.h}
                rx={1}
                fill="#fb923c"
                opacity={b.opacity}
              />
            ))}

            <path
              d={fullPresentArea}
              fill="url(#hero57-present-fill)"
              clipPath="url(#hero57-clip-past)"
            />

            {/* Solid past — same continuous B-spline */}
            <path
              d={fullPresentPath}
              fill="none"
              stroke="#fb923c"
              strokeWidth="2.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              filter="url(#hero57-soft-glow)"
              clipPath="url(#hero57-clip-past)"
            />

            {/* Dashed future — identical path, no join kink */}
            <path
              d={fullPresentPath}
              fill="none"
              stroke="#fb923c"
              strokeWidth="2.25"
              strokeDasharray="7 8"
              strokeOpacity="0.55"
              strokeLinecap="round"
              clipPath="url(#hero57-clip-future)"
            />

            <path
              d={seriesToSmoothPath(series.onsite, onsiteY, xFor)}
              fill="none"
              stroke="#52525b"
              strokeWidth="1.5"
              strokeOpacity="0.7"
            />

            <path
              d={seriesToSmoothPath(series.away, awayY, xFor)}
              fill="none"
              stroke="#a1a1aa"
              strokeWidth="1.75"
              strokeOpacity="0.85"
            />

            <line
              x1={crossX}
              y1={PAD_TOP * 0.35}
              x2={crossX}
              y2={baselineY}
              stroke="#71717a"
              strokeWidth="1.25"
              strokeOpacity="0.85"
              className="transition-[x1,x2] duration-75"
            />

            <circle cx={crossX} cy={awayCrossY} r="4.5" fill="#d4d4d8" />

            <circle
              cx={crossX}
              cy={presentCrossY}
              r="14"
              fill="#fb923c"
              opacity="0.2"
              filter="url(#hero57-soft-glow)"
            />
            <circle
              cx={crossX}
              cy={presentCrossY}
              r="7"
              fill="#fb923c"
              stroke="#fff7ed"
              strokeWidth="2"
            />
          </svg>

          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black to-transparent" />
        </div>
      </div>
    </section>
  );
}

export default Hero57;
