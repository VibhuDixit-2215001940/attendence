import React from 'react';
import TechText from './TechText';

export function Logo() {
  return (
    <div
      className="flex items-center leading-none shrink-0 cursor-pointer text-slate-100"
      style={{ width: 168, height: 36, position: 'relative' }}
      title="Attendance"
    >
      <TechText
        text="Attendance"
        fontWeight={600}
        fontSize={28}
        reveal="letter"
        dashLength={4}
        dashGap={2}
        specks={15}
        intro="none"
        introDuration={2}
        clickKick={false}
        guides={false}
        fontFamily=""
        letterSpacing={-0.05}
        accentColor="currentColor"
        reach={200}
        softness={0.7}
        lineStyle="dashed"
        strokeWidth={1.5}
        speed={1}
        bounce={0.4}
        selection={false}
        labels={false}
        color="currentColor"
        align="left"
        draggable={false}
        sweep
      />
    </div>
  );
}

export default Logo;
