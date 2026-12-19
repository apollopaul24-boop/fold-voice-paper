import React from 'react';
import { motion } from 'framer-motion';

interface DryBrushStrikeProps {
  active: boolean;
}

export const DryBrushStrike: React.FC<DryBrushStrikeProps> = ({ active }) => {
  return (
    <svg
      viewBox="0 0 220 18"
      preserveAspectRatio="none"
      className="pointer-events-none absolute -left-1 -right-1 top-1/2 -translate-y-1/2 w-[calc(100%+8px)] h-[14px] overflow-visible"
      aria-hidden="true"
    >
      <motion.path
        d="M2 10.5 C46 7.5, 108 12.2, 162 8.8 C184 7.8, 202 9.8, 218 8.4"
        fill="none"
        stroke="#1F1E1D"
        strokeWidth="3.2"
        strokeLinecap="round"
        initial={false}
        animate={{ pathLength: active ? 1 : 0, opacity: active ? 0.85 : 0 }}
        transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
      />
      <motion.path
        d="M5 12 C64 9.5, 134 13, 214 10"
        fill="none"
        stroke="#1F1E1D"
        strokeWidth="1.2"
        strokeLinecap="round"
        initial={false}
        animate={{ pathLength: active ? 1 : 0, opacity: active ? 0.42 : 0 }}
        transition={{ duration: 0.38, delay: 0.03, ease: [0.22, 1, 0.36, 1] }}
      />
    </svg>
  );
};
