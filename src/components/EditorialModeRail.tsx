import React from 'react';
import { motion } from 'framer-motion';
import type { CatchInputMode } from '../types/fold';

interface EditorialModeRailProps {
  mode: CatchInputMode;
  inkColor: string;
  mutedColor: string;
  isDark?: boolean;
  /** Real-time gesture progress (0..1) while user is dragging vertically toward the opposite mode */
  swipeProgress?: number;
  onSelect: (next: CatchInputMode) => void;
  rightSlot?: React.ReactNode;
}

/**
 * U03「干笔墨划文字轨」— 零外框杂志双栏眉
 * 位于顶部阅读区左对齐，激活项下方铺一道手绘粗干笔短划（口述 = 陶土红 / 落纸 = 松烟绿），
 * 切换或全屏上下抽纸时通过弹簧物理丝滑滑移。
 */
export const EditorialModeRail: React.FC<EditorialModeRailProps> = ({
  mode,
  inkColor,
  mutedColor,
  isDark = false,
  swipeProgress = 0,
  onSelect,
  rightSlot,
}) => {
  const voiceActive = mode === 'voice';
  const strokeColor = voiceActive
    ? isDark
      ? '#E3886A'
      : '#D97757'
    : isDark
      ? '#8BB592'
      : '#5E7C63';

  // Subtle horizontal nudge preview when user drags up/down on the canvas
  const previewShiftX = voiceActive ? swipeProgress * 10 : -swipeProgress * 10;

  return (
    <div className="flex items-center justify-between gap-2 shrink-0 min-h-[28px]">
      <div
        role="tablist"
        aria-label="输入模式切换"
        className="inline-flex items-center gap-5 select-none"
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
              className="relative pb-[6px] pt-[1px] font-editorial text-[14.5px] tracking-[0.02em] leading-none cursor-pointer transition-opacity focus:outline-none"
              style={{
                color: active ? inkColor : mutedColor,
                fontWeight: active ? 600 : 400,
                opacity: active ? 1 : 0.62,
              }}
            >
              <span>{item.label}</span>
              {active && (
                <motion.span
                  layoutId="u03-dry-brush-underline"
                  animate={{ x: previewShiftX }}
                  transition={{ type: 'spring', stiffness: 360, damping: 28, mass: 0.7 }}
                  className="pointer-events-none absolute left-[-3px] right-[-3px] bottom-0 h-[6px] block"
                >
                  <svg
                    viewBox="0 0 48 9"
                    preserveAspectRatio="none"
                    className="w-full h-full overflow-visible"
                    aria-hidden="true"
                  >
                    {/* Organic two-pass dry-brush charcoal/mineral stroke */}
                    <path
                      d="M 2 6.0 Q 22 2.4 46 5.4"
                      stroke={strokeColor}
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      fill="none"
                      opacity="0.95"
                    />
                    <path
                      d="M 4 6.8 Q 25 4.2 44 6.1"
                      stroke={strokeColor}
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      fill="none"
                      opacity="0.52"
                    />
                  </svg>
                </motion.span>
              )}
            </button>
          );
        })}
      </div>

      {rightSlot && <div className="flex items-center gap-2.5">{rightSlot}</div>}
    </div>
  );
};
