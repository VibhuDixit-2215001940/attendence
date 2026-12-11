import React, { useEffect, useState } from 'react';
import Lightfall from './Lightfall';

/**
 * Full-page Lightfall on black — lighter settings + pause when tab hidden.
 */
export default function LightfallLayer() {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const sync = () => setPaused(document.hidden);
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{ background: '#000000' }}
      aria-hidden="true"
    >
      <div style={{ width: '100%', height: '100%', position: 'relative' }}>
        <Lightfall
          colors={['#ffffff']}
          backgroundColor="#000000"
          speed={0.2}
          streakCount={1}
          streakWidth={0.65}
          twinkle={0.18}
          backgroundGlow={0.08}
          headGlow={0.55}
          bloom={0.25}
          mouseInteraction={false}
          holdToWarp={false}
          intro={false}
          streakLength={1}
          density={0.35}
          glow={0.7}
          depth={0.4}
          zoom={3}
          mouseStrength={0.3}
          mouseRadius={0.4}
          lens={0.3}
          fade={0.12}
          lightMode={false}
          paused={paused}
          dpr={1}
        />
      </div>
    </div>
  );
}
