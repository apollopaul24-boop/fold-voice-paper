import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Download, Loader2 } from 'lucide-react';
import type { EditorPalette } from '../engine/noteStyling';
import type { FoldNote } from '../types/fold';
import { downloadDataUrl, renderNotePostcardPng } from '../utils/postcardExport';

interface PostcardPreviewModalProps {
  note: FoldNote;
  palette: EditorPalette;
  onClose: () => void;
}

/**
 * F11 终审定稿：棉纸明信片成品预览与一键保存 PNG
 */
export const PostcardPreviewModal: React.FC<PostcardPreviewModalProps> = ({
  note,
  palette,
  onClose,
}) => {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    let alive = true;
    renderNotePostcardPng(note)
      .then((url) => {
        if (alive) setDataUrl(url);
      })
      .catch(() => {
        if (alive) setDataUrl(null);
      });
    return () => {
      alive = false;
    };
  }, [note]);

  const handleSave = async () => {
    if (!dataUrl) return;
    const filename = `fold-postcard-${note.id.slice(-6)}.png`;

    // Prefer native mobile Share Sheet when available (smooth "Save Image" to iOS Photos)
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        const file = new File([blob], filename, { type: 'image/png' });
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: note.title || '折声 · 棉纸明信片' });
          setSavedToast(true);
          window.setTimeout(() => setSavedToast(false), 1800);
          return;
        }
      } catch {
        // User cancelled or share unsupported -> fallback to direct download
      }
    }

    downloadDataUrl(dataUrl, filename);
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 1800);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      data-testid="postcard-preview-modal"
      className="absolute inset-0 z-40 flex flex-col rounded-t-[26px] overflow-hidden"
      style={{ backgroundColor: palette.paperBg, color: palette.ink }}
    >
      {/* Header */}
      <div className="px-5 pt-4 pb-3 flex items-center justify-between border-b" style={{ borderColor: palette.divider }}>
        <span className="text-[14px] font-semibold tracking-[0.01em]">棉纸明信片成品</span>
        <button
          type="button"
          onClick={onClose}
          className="text-[12px] cursor-pointer transition-opacity hover:opacity-100 opacity-75"
          style={{ color: palette.muted }}
        >
          返回编辑
        </button>
      </div>

      {/* Rendered Museum Cotton Postcard */}
      <div className="flex-1 overflow-y-auto px-5 py-6 flex flex-col items-center justify-center">
        {dataUrl ? (
          <img
            src={dataUrl}
            alt="棉纸明信片成品预览"
            className="w-full max-w-[332px] rounded-[18px] shadow-[0_18px_42px_-16px_rgba(20,20,19,0.28)] border"
            style={{ borderColor: palette.cardBorder }}
          />
        ) : (
          <div className="flex flex-col items-center gap-2.5 py-16" style={{ color: palette.muted }}>
            <Loader2 className="w-5 h-5 animate-spin" />
            <span className="text-[12px]">正在压印棉纸明信片…</span>
          </div>
        )}
      </div>

      {/* Save CTA Footer */}
      <div className="px-5 pt-2 pb-[max(18px,env(safe-area-inset-bottom))] space-y-2.5">
        <button
          type="button"
          disabled={!dataUrl}
          onClick={handleSave}
          className="w-full py-3 rounded-full text-[13.5px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-opacity disabled:opacity-40"
          style={{
            backgroundColor: palette.primaryBtnBg,
            color: palette.primaryBtnText,
          }}
        >
          {savedToast ? (
            <>
              <Check className="w-4 h-4" />
              <span>已保存明信片 PNG</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              <span>保存高清 PNG 到相册</span>
            </>
          )}
        </button>
        <p className="text-center text-[10.5px]" style={{ color: palette.muted }}>
          另：在编辑页轻点任意插图可全屏无损看大图
        </p>
      </div>
    </motion.div>
  );
};
