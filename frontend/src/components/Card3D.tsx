"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

type Card3DProps = {
  children: ReactNode;
  maxTilt?: number;
  className?: string;
  style?: React.CSSProperties;
};

export default function Card3D({ children, maxTilt = 5, className, style }: Card3DProps) {
  const ref = useRef<HTMLDivElement>(null);
  const target = useRef({ x: 0, y: 0 });
  const current = useRef({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);
  const [hovered, setHovered] = useState(false);

  const tick = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    current.current.x += (target.current.x - current.current.x) * 0.14;
    current.current.y += (target.current.y - current.current.y) * 0.14;
    const x = current.current.x;
    const y = current.current.y;
    el.style.transform = `perspective(1000px) rotateX(${x}deg) rotateY(${y}deg) translateZ(${Math.abs(x) + Math.abs(y) > 0.01 ? 12 : 0}px)`;
    if (Math.abs(target.current.x - current.current.x) > 0.001 || Math.abs(target.current.y - current.current.y) > 0.001) {
      rafRef.current = requestAnimationFrame(tick);
    } else {
      rafRef.current = null;
    }
  }, []);

  const start = useCallback(() => {
    if (rafRef.current === null) rafRef.current = requestAnimationFrame(tick);
  }, [tick]);

  const onMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    target.current = { x: Math.max(-maxTilt, Math.min(maxTilt, py * -maxTilt * 2)), y: Math.max(-maxTilt, Math.min(maxTilt, px * maxTilt * 2)) };
    el.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    el.style.setProperty("--my", `${e.clientY - rect.top}px`);
    start();
  }, [maxTilt, start]);

  const onLeave = useCallback(() => {
    target.current = { x: 0, y: 0 };
    setHovered(false);
    start();
  }, [start]);

  const onEnter = useCallback(() => setHovered(true), []);

  useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
  }, []);

  return (
    <div
      ref={ref}
      onPointerMove={onMove}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      className={`relative will-change-transform ${className ?? ""}`}
      style={{ transformStyle: "preserve-3d", ...style }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-200"
        style={{
          opacity: hovered ? 1 : 0,
          background:
            "radial-gradient(320px circle at var(--mx, 50%) var(--my, 30%), rgba(255,255,255,0.06), transparent 65%)",
        }}
      />
      <div style={{ transformStyle: "preserve-3d" }}>{children}</div>
    </div>
  );
}