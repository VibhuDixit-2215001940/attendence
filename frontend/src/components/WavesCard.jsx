import React from 'react';
import SoftCardWaves from './SoftCardWaves';

/**
 * Modal / pop-up shell — same SoftCardWaves treatment as PentestAI WavePanel.
 */
export default function WavesCard({ className = '', children, variant = 'glow', ...rest }) {
  return (
    <div
      className={`wave-panel relative overflow-hidden ${className}`}
      style={{ backgroundColor: '#ffffff' }}
      {...rest}
    >
      <SoftCardWaves variant={variant} />
      <div className="relative z-10 flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
