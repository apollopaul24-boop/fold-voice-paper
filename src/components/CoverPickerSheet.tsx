import React, { useRef } from 'react';
import { motion } from 'framer-motion';
import { Check, ImagePlus, X } from 'lucide-react';
import { COVER_PRESETS, type EditorPalette } from '../engine/noteStyling';
import type { CoverPresetId, NoteCover } from '../types/fold';

interface CoverPickerSheetProps {
  cover?: NoteCover;
  palette: EditorPalette;
  onSelectPreset: (presetId: CoverPresetId) => void;
  onPickPhotoFile: (file: File) => void;
  onRemoveCover: () => void;
  onClose: () => void;
}

/**
 * F04 终审定稿：参考 Notion 的封面选择浮窗
 * - 5 款高级大地纯色预设（点击即换，自带纸点纹微质感）
 * - 从相册选封面（离线压缩存本机 IndexedDB）
 * - 移除封面（无封面时自动折叠为一行极轻「添加封面」）
 */
export const CoverPickerSheet: React.FC<CoverPickerSheetProps> = ({
  cover,
  palette,
  onSelectPreset,
  onPickPhotoFile,
  onRemoveCover,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 10, scale: 0.98 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      data-testid="cover-picker-sheet"
      className="mx-3.5 mb-2 rounded-[20px] p-3.5 border shadow-[0_14px_34px_-14px_rgba(20,20,19,0.22)]"
      style={{
        backgroundColor: palette.cardBg,
        borderColor: palette.cardBorder,
        color: palette.ink,
      }}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-[13px] font-semibold tracking-[0.01em]">修改杂志封面</span>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-0.5 text-[11px] cursor-pointer transition-opacity hover:opacity-100 opacity-70"
          style={{ color: palette.muted }}
        >
          <span>收起</span>
          <X className="w-3 h-3" />
        </button>
      </div>

      <p className="text-[10.5px] mb-3" style={{ color: palette.muted }}>
        5 款大地纯色预设（点击即换）
      </p>

      {/* 5 Matte Earth Preset Swatches */}
      <div className="grid grid-cols-5 gap-2 mb-3.5">
        {COVER_PRESETS.map((preset) => {
          const active = cover?.type === 'preset' && cover.presetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`cover-preset-${preset.id}`}
              onClick={() => onSelectPreset(preset.id)}
              className="flex flex-col items-center gap-1.5 cursor-pointer group"
            >
              <span
                className="relative w-full h-[38px] rounded-[11px] flex items-center justify-center transition-transform group-active:scale-95"
                style={{
                  backgroundColor: preset.hex,
                  backgroundImage: `radial-gradient(${preset.dotHex} 1px, transparent 1px)`,
                  backgroundSize: '10px 10px',
                  boxShadow: active
                    ? `0 0 0 2px ${palette.cardBg}, 0 0 0 3.6px ${palette.ink}`
                    : 'inset 0 0 0 1px rgba(0,0,0,0.06)',
                }}
              >
                {active && (
                  <span className="w-4 h-4 rounded-full bg-black/22 flex items-center justify-center text-[#FAF9F5]">
                    <Check className="w-2.5 h-2.5 stroke-[2.5]" />
                  </span>
                )}
              </span>
              <span
                className="text-[10px] leading-none"
                style={{
                  color: active ? palette.ink : palette.muted,
                  fontWeight: active ? 600 : 400,
                }}
              >
                {preset.name}
              </span>
            </button>
          );
        })}
      </div>

      {/* Bottom Row: Upload From Album + Remove Cover */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: palette.divider }}>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onPickPhotoFile(file);
            }
            e.target.value = '';
          }}
        />
        <button
          type="button"
          data-testid="cover-upload-btn"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11.5px] font-medium cursor-pointer transition-opacity hover:opacity-90"
          style={{
            backgroundColor: palette.primaryBtnBg,
            color: palette.primaryBtnText,
          }}
        >
          <ImagePlus className="w-3.5 h-3.5" />
          <span>从相册选封面</span>
        </button>

        {cover && (
          <button
            type="button"
            data-testid="cover-remove-btn"
            onClick={onRemoveCover}
            className="px-2 py-1 text-[11.5px] font-medium cursor-pointer transition-opacity hover:opacity-80"
            style={{ color: palette.dangerText }}
          >
            移除封面
          </button>
        )}
      </div>
    </motion.div>
  );
};
