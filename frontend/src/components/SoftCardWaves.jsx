import React, { useEffect, useRef, useState } from 'react';
import GradientWaves from './GradientWaves';

/** Low-cost wave settings (one canvas max on screen ideally) */
const waveProps = {
  horizonColor: '#5227FF',
  waveColor: '#FF9FFC',
  crestColor: '#FFFFFF',
  backgroundColor: 'transparent',
  speed: 0.22,
  amplitude: 1.4,
  relief: 0.65,
  lightAngle: 120,
  mouseInteraction: false,
  swellOnClick: false,
  lightMode: false,
  waveScale: 0.5,
  waveRatio: 0.85,
  swell: 24,
  turbulence: 10,
  tilt: 64,
  zoom: 1,
  height: 5.5,
  fogDepth: 18,
  sheen: 0,
  brightness: 0.8,
  opacity: 0.4,
  grain: 0.04,
  quality: 'low',
  intro: false,
  parallaxStrength: 0.2,
  mouseStrength: 0.3,
  dpr: 1,
};

/**
 * Soft masked GradientWaves — pauses when off-screen to cut GPU load.
 */
export default function SoftCardWaves({ variant = 'glow' }) {
  const rootRef = useRef(null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;

    const io = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting && entry.intersectionRatio > 0.05),
      { root: null, threshold: [0, 0.05, 0.2] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const radialMask =
    variant === 'end'
      ? 'radial-gradient(ellipse 70% 80% at 50% 12%, #000 0%, #000 22%, rgba(0,0,0,0.55) 48%, rgba(0,0,0,0.18) 68%, transparent 88%)'
      : variant === 'panel'
        ? 'radial-gradient(ellipse 100% 55% at 70% 10%, #000 0%, #000 18%, rgba(0,0,0,0.5) 45%, rgba(0,0,0,0.15) 68%, transparent 88%)'
        : 'radial-gradient(ellipse 68% 75% at 50% 42%, #000 0%, #000 22%, rgba(0,0,0,0.5) 48%, rgba(0,0,0,0.16) 68%, transparent 88%)';

  const sideFeather =
    'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.25) 12%, #000 28%, #000 72%, rgba(0,0,0,0.25) 88%, transparent 100%)';

  return (
    <div
      ref={rootRef}
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-[inherit]"
      aria-hidden="true"
    >
      <div
        className="absolute inset-0 opacity-50"
        style={{
          WebkitMaskImage: `${radialMask}, ${sideFeather}`,
          WebkitMaskComposite: 'source-in',
          maskImage: `${radialMask}, ${sideFeather}`,
          maskComposite: 'intersect',
          WebkitMaskRepeat: 'no-repeat',
          maskRepeat: 'no-repeat',
          WebkitMaskSize: '100% 100%',
          maskSize: '100% 100%',
        }}
      >
        <div style={{ width: '100%', height: '100%', position: 'relative' }}>
          <GradientWaves {...waveProps} paused={!visible} />
        </div>
      </div>

      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(255,255,255,0.9) 0%, rgba(255,255,255,0.82) 40%, rgba(255,255,255,0.9) 100%)',
        }}
      />
    </div>
  );
}

/**
 * White panel. Pass waves={false} on small/dense UI (KPIs, charts) to avoid lag.
 */
export function WavePanel({
  children,
  className = '',
  contentClassName = '',
  variant = 'glow',
  waves = true,
  style,
  as: Tag = 'div',
  ...rest
}) {
  return (
    <Tag
      className={`wave-panel relative overflow-hidden border border-slate-200/90 shadow-2xs bg-white text-slate-800 ${className}`}
      style={{ backgroundColor: '#ffffff', ...style }}
      {...rest}
    >
      {waves && <SoftCardWaves variant={variant} />}
      <div className={`relative z-10 h-full min-h-0 ${contentClassName}`}>{children}</div>
    </Tag>
  );
}
