import React from 'react';
import Lightfall from './Lightfall';

/**
 * Puts Lightfall behind white glass panels so the animation
 * shows in the “white” surfaces while text stays readable on top.
 */
const lightfallProps = {
  colors: ['#ffffff'],
  backgroundColor: '#94a3b8',
  speed: 0.3,
  streakCount: 2,
  streakWidth: 0.8,
  twinkle: 0.3,
  backgroundGlow: 0.1,
  headGlow: 0.6,
  bloom: 0.35,
  mouseInteraction: false,
  holdToWarp: false,
  intro: false,
  streakLength: 1,
  density: 0.6,
  glow: 1,
  depth: 0.5,
  zoom: 3,
  mouseStrength: 0.4,
  mouseRadius: 0.45,
  lens: 0.5,
  fade: 0,
  lightMode: false,
};

export default function LightfallCard({
  className = '',
  children,
  frosted = true,
  ...rest
}) {
  return (
    <div className={`relative overflow-hidden ${className}`} {...rest}>
      <div className="absolute inset-0 z-0 pointer-events-none" aria-hidden>
        <div style={{ width: '100%', height: '100%', position: 'relative' }}>
          <Lightfall {...lightfallProps} />
        </div>

        {/* Keep copy readable over bright streaks */}
        {frosted && (
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(255,255,255,0.78) 0%, rgba(255,255,255,0.70) 45%, rgba(255,255,255,0.82) 100%)',
            }}
          />
        )}
      </div>

      <div className="relative z-10 h-full min-h-0">{children}</div>
    </div>
  );
}
