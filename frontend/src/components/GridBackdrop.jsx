import React from 'react';

/** Minimal futuristic square-grid backdrop from CleanMax DPR UI. */
export function GridBackdrop({ className = "" }) {
  return (
    <div className={`grid-backdrop ${className}`} aria-hidden="true">
      <div className="grid-backdrop__base" />
      <div className="grid-backdrop__grid" />
      <div className="grid-backdrop__glow grid-backdrop__glow--a" />
      <div className="grid-backdrop__glow grid-backdrop__glow--b" />
      <div className="grid-backdrop__scan" />
      <div className="grid-backdrop__nodes">
        <span style={{ top: '22%', left: '15%' }} />
        <span style={{ top: '45%', left: '72%' }} />
        <span style={{ top: '78%', left: '34%' }} />
        <span style={{ top: '30%', left: '88%' }} />
        <span style={{ top: '65%', left: '60%' }} />
      </div>
    </div>
  );
}

export default GridBackdrop;
