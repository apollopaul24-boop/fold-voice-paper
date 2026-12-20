import React from 'react';

interface DryBrushStrokeProps {
  color: string;
  className?: string;
}

/**
 * U03 同款双笔触手绘干笔弧线（与首页「口述 | 落纸」完全一致的灵魂笔锋）
 */
export const DryBrushStroke: React.FC<DryBrushStrokeProps> = ({ color, className = 'w-full h-[6px]' }) => (
  <svg
    viewBox="0 0 48 9"
    preserveAspectRatio="none"
    aria-hidden="true"
    className={`block overflow-visible ${className}`}
  >
    <path
      d="M 2 6.0 Q 22 2.4 46 5.4"
      stroke={color}
      strokeWidth="3.2"
      strokeLinecap="round"
      fill="none"
      opacity="0.95"
      style={{ transition: 'stroke 200ms ease' }}
    />
    <path
      d="M 4 6.8 Q 25 4.2 44 6.1"
      stroke={color}
      strokeWidth="1.6"
      strokeLinecap="round"
      fill="none"
      opacity="0.52"
      style={{ transition: 'stroke 200ms ease' }}
    />
  </svg>
);
