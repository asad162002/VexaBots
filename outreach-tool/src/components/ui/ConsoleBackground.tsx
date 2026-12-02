'use client';

import { useEffect, useRef } from 'react';

/**
 * The console ambient layer: diagonal beams, a pulsing dot grid, scanlines and a
 * cursor glow. Purely decorative, fixed behind all content, and removed entirely
 * under prefers-reduced-motion (see globals.css).
 */
export default function ConsoleBackground() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('.cursor');
    if (!el) return;
    const onMove = (e: MouseEvent) => {
      el.style.left = `${e.clientX}px`;
      el.style.top = `${e.clientY}px`;
    };
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  return (
    <div className="console-bg" aria-hidden="true" ref={ref}>
      <div className="horizon" />
      <div className="beams" />
      <div className="dots" />
      <div className="scan" />
      <div className="grain" />
      <div className="cursor" />
    </div>
  );
}
