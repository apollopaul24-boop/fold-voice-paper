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
