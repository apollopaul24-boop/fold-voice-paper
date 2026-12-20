import React, { useRef } from 'react';
import { motion, useMotionValue, useTransform, type MotionValue } from 'framer-motion';
import type { CatchInputMode } from '../types/fold';

interface EditorialModeRailProps {
  mode: CatchInputMode;
  inkColor: string;
  mutedColor: string;
  isDark?: boolean;
  /** Live GPU motion value while user is dragging vertically (zero React re-renders!) */
  dragY?: MotionValue<number>;
  onSelect: (next: CatchInputMode) => void;
  rightSlot?: React.ReactNode;
}

const TAB_WIDTH = 34;
const TAB_GAP = 22;
const SLIDE_OFFSET = TAB_WIDTH + TAB_GAP;

/**
 * U03「干笔墨划文字轨」— 零外框常驻杂志双栏眉（120fps 纯 GPU 合成层）
 * - 永不跨组件销毁重建；底部粗干笔短划完全通过 GPU transform translateX 丝滑滑移
 * - 拖动期间直接由 MotionValue 驱动微倾呼应，0 次 React 重渲染
 */
export const EditorialModeRail: React.FC<EditorialModeRailProps> = ({
  mode,
  inkColor,
  mutedColor,
  isDark = false,
  dragY,
  onSelect,
  rightSlot,
}) => {
  const voiceActive = mode === 'voice';
  const voiceActiveRef = useRef(voiceActive);
  voiceActiveRef.current = voiceActive;

  const strokeColor = voiceActive
    ? isDark
      ? '#E3886A'
      : '#D97757'
    : isDark
      ? '#8BB592'
      : '#5E7C63';

  const zeroDrag = useMotionValue(0);
  const nudgeX = useTransform(dragY ?? zeroDrag, (v) => {
    const mag = Math.min(1, Math.abs(v) / 68);
    return voiceActiveRef.current ? mag * 8 : -mag * 8;
  });

  return (
    <div className="flex items-center justify-between gap-2 shrink-0 min-h-[28px]">
      <div
        role="tablist"
        aria-label="输入模式切换"
        className="relative inline-flex items-center select-none"
        style={{ gap: `${TAB_GAP}px` }}
      >
        {(
          [
            { id: 'voice', label: '口述' },
            { id: 'write', label: '落纸' },
          ] as const
        ).map((item) => {
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                if (!active) onSelect(item.id);
              }}
              style={{
                width: `${TAB_WIDTH}px`,
                color: active ? inkColor : mutedColor,
                fontWeight: active ? 600 : 400,
                opacity: active ? 1 : 0.58,
              }}
              className="relative pb-[7px] pt-[1px] text-left font-editorial text-[14.5px] tracking-[0.02em] leading-none cursor-pointer transition-opacity duration-200 focus:outline-none whitespace-nowrap"
            >
              {item.label}
            </button>
          );
        })}

        {/* Pure GPU translateX dry-brush underline — zero layout thrashing */}
        <motion.span
          aria-hidden="true"
          animate={{ x: voiceActive ? 0 : SLIDE_OFFSET }}
          transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.72 }}
          className="pointer-events-none absolute left-[-3px] bottom-0 h-[6px] will-change-transform"
          style={{ width: `${TAB_WIDTH + 6}px` }}
        >
          <motion.span
            className="block w-full h-full will-change-transform"
            style={dragY ? { x: nudgeX } : undefined}
          >
            <svg
              viewBox="0 0 48 9"
              preserveAspectRatio="none"
              className="w-full h-full overflow-visible"
            >
              <path
                d="M 2 6.0 Q 22 2.4 46 5.4"
                stroke={strokeColor}
                strokeWidth="3.2"
                strokeLinecap="round"
                fill="none"
                opacity="0.95"
                style={{ transition: 'stroke 200ms ease' }}
              />
              <path
                d="M 4 6.8 Q 25 4.2 44 6.1"
                stroke={strokeColor}
                strokeWidth="1.6"
                strokeLinecap="round"
                fill="none"
                opacity="0.52"
                style={{ transition: 'stroke 200ms ease' }}
              />
            </svg>
          </motion.span>
        </motion.span>
      </div>

      {rightSlot && <div className="flex items-center gap-2.5">{rightSlot}</div>}
    </div>
  );
};
