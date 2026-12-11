import React from 'react';
import SoftCardWaves from './SoftCardWaves';

/**
 * Modal / pop-up shell — frosted glass + optional SoftCardWaves.
 */
export default function WavesCard({ className = '', children, variant = 'glow', waves = true, ...rest }) {
  return (
    <div
      className={`wave-panel cm-glass-strong relative overflow-hidden ${className}`}
      {...rest}
    >
      {waves && <SoftCardWaves variant={variant} />}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
