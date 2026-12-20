import React, { useEffect, useRef } from 'react';
import { drawEmblem } from '../engine/emblemArt';
import type { EmblemId } from '../types/fold';

interface EmblemIconProps {
  id: EmblemId;
  size?: number;
  darkSurface?: boolean;
  className?: string;
}

export const EmblemIcon: React.FC<EmblemIconProps> = ({
  id,
  size = 18,
  darkSurface = false,
  className = '',
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const dim = Math.max(48, Math.round(size * 3));
    if (c.width !== dim || c.height !== dim) {
      c.width = dim;
      c.height = dim;
    }
    drawEmblem(ctx, c.width, c.height, id, darkSurface);
  }, [id, size, darkSurface]);

  return (
    <canvas
      ref={ref}
      style={{ width: size, height: size }}
      className={`block shrink-0 pointer-events-none ${className}`}
    />
  );
};

/**
 * 随记专属极简暖炭墨微笔迹印记（零额外彩色、无任务压迫感）
 */
export const MemoMarkIcon: React.FC<{ size?: number; darkSurface?: boolean; className?: string }> = ({
  size = 16,
  darkSurface = false,
  className = '',
}) => {
  const ink = darkSurface ? '#E6E2D9' : '#3E3A34';
  const soft = darkSurface ? 'rgba(230,226,217,0.42)' : 'rgba(62,58,52,0.34)';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`block shrink-0 pointer-events-none ${className}`}
    >
      {/* 极简干笔斜墨划 + 暖墨小点：像随手在棉纸边角落一笔 */}
      <path
        d="M5.5 16.8 C9.2 12.2, 13.6 7.8, 17.8 5.2"
        stroke={ink}
        strokeWidth="2.35"
        strokeLinecap="round"
      />
      <path
        d="M6.2 18.8 C10.4 18.1, 14.5 18.3, 18.4 17.6"
        stroke={soft}
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <circle cx="18.6" cy="5.1" r="1.4" fill={ink} />
    </svg>
  );
};
