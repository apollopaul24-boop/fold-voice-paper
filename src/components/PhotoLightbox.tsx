import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

interface PhotoLightboxProps {
  urls: string[];
  activeIndex: number;
  onChangeIndex: (idx: number) => void;
  onClose: () => void;
}

/**
 * 轻点编辑页任意插图全屏无损看大图灯箱
 */
export const PhotoLightbox: React.FC<PhotoLightboxProps> = ({
  urls,
  activeIndex,
  onChangeIndex,
  onClose,
}) => {
  const safeIdx = Math.max(0, Math.min(activeIndex, urls.length - 1));
  const currentUrl = urls[safeIdx];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && urls.length > 1) {
        onChangeIndex((safeIdx - 1 + urls.length) % urls.length);
      }
      if (e.key === 'ArrowRight' && urls.length > 1) {
        onChangeIndex((safeIdx + 1) % urls.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onChangeIndex, safeIdx, urls.length]);

  if (!currentUrl) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      onClick={onClose}
      className="fixed inset-0 z-[80] bg-[#11100E]/92 backdrop-blur-sm flex flex-col items-center justify-center p-4"
    >
      <div className="absolute top-[max(16px,env(safe-area-inset-top))] inset-x-5 flex items-center justify-between text-[#FAF9F5]">
        <span className="text-[12px] tracking-[0.06em] opacity-75 tabular-nums">
          {urls.length > 1 ? `${safeIdx + 1} / ${urls.length}` : '原图预览'}
        </span>
        <button
          type="button"
          aria-label="关闭原图"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          className="w-8 h-8 rounded-full bg-white/12 flex items-center justify-center text-[#FAF9F5] cursor-pointer hover:bg-white/20"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <motion.img
        key={currentUrl}
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        src={currentUrl}
        alt="插图原图"
        onClick={(e) => e.stopPropagation()}
        className="max-w-full max-h-[80dvh] rounded-[16px] object-contain shadow-[0_24px_60px_rgba(0,0,0,0.45)]"
      />

      {urls.length > 1 && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-5 inline-flex items-center gap-4 px-4 py-1.5 rounded-full bg-white/10 text-[#FAF9F5]"
        >
          <button
            type="button"
            aria-label="上一张"
            onClick={() => onChangeIndex((safeIdx - 1 + urls.length) % urls.length)}
            className="p-1 cursor-pointer opacity-80 hover:opacity-100"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-[11px] opacity-80">左右切换</span>
          <button
            type="button"
            aria-label="下一张"
            onClick={() => onChangeIndex((safeIdx + 1) % urls.length)}
            className="p-1 cursor-pointer opacity-80 hover:opacity-100"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </motion.div>
  );
};
