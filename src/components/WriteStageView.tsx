import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowRight, ChevronDown } from 'lucide-react';
import { EditorialModeRail } from './EditorialModeRail';
import { drawWriteSkin, getWriteFoleyStyle, getWriteSkinMeta } from '../engine/writeSkins';
import { playKeystrokeFoley, playSkinTick } from '../engine/soundFoley';
import type { FoldSettings, WriteSkinId } from '../types/fold';

interface WriteArtCanvasProps {
  skinId: WriteSkinId;
  energyRef: React.MutableRefObject<number>;
  keyPulseRef: React.MutableRefObject<number>;
  charProgressRef: React.MutableRefObject<number>;
  sizePx: number;
  className?: string;
}

const WriteArtCanvas: React.FC<WriteArtCanvasProps> = ({
  skinId,
  energyRef,
  keyPulseRef,
  charProgressRef,
  sizePx,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const skinRef = useRef(skinId);
  skinRef.current = skinId;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const dim = Math.max(88, Math.round(sizePx * dpr));
    if (canvas.width !== dim || canvas.height !== dim) {
      canvas.width = dim;
      canvas.height = dim;
    }

    let raf = 0;
    const startTs = performance.now();

    const frame = (now: number) => {
      const t = (now - startTs) / 1000;
      energyRef.current *= 0.945;
      if (energyRef.current < 0.004) energyRef.current = 0;
      keyPulseRef.current *= 0.8;
      if (keyPulseRef.current < 0.004) keyPulseRef.current = 0;

      drawWriteSkin(ctx, canvas.width, canvas.height, {
        skinId: skinRef.current,
        time: t,
        energy: energyRef.current,
        charProgress: charProgressRef.current,
        keyPulse: keyPulseRef.current,
      });
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [sizePx, energyRef, keyPulseRef, charProgressRef]);

  return <canvas ref={canvasRef} className={`block pointer-events-none ${className}`} />;
};

interface WriteStageViewProps {
  settings: FoldSettings;
  draft: string;
  keyboardOpen: boolean;
  liveModePullY: number; // Real-time downward drag offset while returning to Voice
  isDraggingMode: boolean;
  dismissKeyboardRef: React.MutableRefObject<(() => boolean) | null>;
  onDraftChange: (text: string) => void;
  onSwitchToVoice: () => void;
  onSubmitWrite: (rawText: string) => void;
}

type RetreatMode = 'hero' | 'shrinking' | 'seal';

export const WriteStageView: React.FC<WriteStageViewProps> = ({
  settings,
  draft,
  keyboardOpen,
  liveModePullY,
  isDraggingMode,
  dismissKeyboardRef,
  onDraftChange,
  onSwitchToVoice,
  onSubmitWrite,
}) => {
  const skin = getWriteSkinMeta(settings.writeSkinId);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const mirrorRef = useRef<HTMLDivElement | null>(null);

  const energyRef = useRef(0);
  const keyPulseRef = useRef(0);
  const charProgressRef = useRef(0);

  const [stageHeight, setStageHeight] = useState(460);
  const [contentHeight, setContentHeight] = useState(46);
  const [inputFocused, setInputFocused] = useState(false);

  const isKeyboardActive = keyboardOpen || inputFocused;
  const isKeyboardActiveRef = useRef(isKeyboardActive);
  isKeyboardActiveRef.current = isKeyboardActive;

  charProgressRef.current = Math.min(1, draft.length / 44);

  // Two-stage swipe-down hook:
  // Stage 1: If keyboard / textarea is active, first swipe-down gracefully dismisses keyboard & bounces art back to center!
  // Stage 2: When keyboard is already closed, swipe-down returns smoothly to Voice stage!
  useEffect(() => {
    dismissKeyboardRef.current = () => {
      if (isKeyboardActiveRef.current) {
        playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
        textareaRef.current?.blur();
        setInputFocused(false);
        return true;
      }
      return false;
    };
    return () => {
      dismissKeyboardRef.current = null;
    };
  }, [dismissKeyboardRef, settings.soundEnabled, settings.hapticsEnabled]);

  useEffect(() => {
    energyRef.current = 0.72;
    keyPulseRef.current = 0.65;
  }, [settings.writeSkinId]);

  const measureLayout = useCallback(() => {
    if (stageRef.current) {
      setStageHeight(stageRef.current.clientHeight);
    }
    if (mirrorRef.current) {
      setContentHeight(Math.max(46, mirrorRef.current.scrollHeight));
    }
  }, []);

  useEffect(() => {
    measureLayout();
  }, [draft, keyboardOpen, measureLayout]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => measureLayout());
    ro.observe(el);
    return () => ro.disconnect();
  }, [measureLayout]);

  const approxLines = Math.max(1, Math.round(contentHeight / 36));
  const freeSpace = Math.max(0, stageHeight - contentHeight - 12);
  const compactViewport = keyboardOpen || stageHeight < 390;

  let retreatMode: RetreatMode = 'hero';
  let artBoxH = 220;
  let artScale = 1;
  let artOpacity = 1;

  if (freeSpace < 86) {
    retreatMode = 'seal';
    artBoxH = 0;
    artScale = 0.34;
    artOpacity = 0;
  } else if (compactViewport) {
    retreatMode = 'shrinking';
    const fitH = Math.min(152, Math.max(92, Math.round(freeSpace * 0.78)));
    const ratio = (fitH - 88) / 70;
    artBoxH = fitH;
    artScale = Number(Math.max(0.48, Math.min(0.76, 0.48 + ratio * 0.28)).toFixed(3));
    artOpacity = Number(Math.max(0.82, Math.min(0.98, 0.84 + ratio * 0.14)).toFixed(3));
  } else if (approxLines >= 3 || freeSpace < 290) {
    retreatMode = 'shrinking';
    const lineRatio = Math.max(0, Math.min(1, 1 - (approxLines - 2) * 0.135));
    const spaceRatio = Math.max(0, Math.min(1, (freeSpace - 108) / 210));
    const t = Math.min(lineRatio, spaceRatio);
    artScale = Number((0.48 + t * 0.52).toFixed(3));
    artBoxH = Math.round(98 + t * 122);
    artOpacity = Number((0.56 + t * 0.44).toFixed(3));
  }

  const heroBottomLift =
    retreatMode === 'hero'
      ? Math.round(Math.max(54, Math.min(148, (stageHeight - artBoxH - Math.max(82, contentHeight + 28)) * 0.48)))
      : compactViewport
        ? 8
        : 12;

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const next = e.target.value;
    onDraftChange(next);
    energyRef.current = Math.min(1, energyRef.current + 0.45);
    keyPulseRef.current = 1;
    playKeystrokeFoley(getWriteFoleyStyle(settings.writeSkinId), settings.soundEnabled, settings.hapticsEnabled);
  };

  const handleTapArt = () => {
    energyRef.current = 0.9;
    keyPulseRef.current = 1;
    playKeystrokeFoley(getWriteFoleyStyle(settings.writeSkinId), settings.soundEnabled, settings.hapticsEnabled);
    if (isKeyboardActive) {
      textareaRef.current?.blur();
    } else {
      textareaRef.current?.focus();
    }
  };

  const handleDismissKeyboard = () => {
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    textareaRef.current?.blur();
  };

  const handleSubmit = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    textareaRef.current?.blur();
    onSubmitWrite(trimmed);
  };

  const canSubmit = draft.trim().length > 0;
  const trimmedCount = draft.trim().length;
  const downProgress = !isKeyboardActive ? Math.max(0, Math.min(1, liveModePullY / 64)) : 0;

  return (
    <motion.div
      key="write-stage"
      initial={{ opacity: 0, y: 26 }}
      animate={{
        opacity: 1 - downProgress * 0.16,
        y: !isKeyboardActive ? liveModePullY * 0.42 : 0,
      }}
      exit={{ opacity: 0, y: 24 }}
      transition={
        isDraggingMode
          ? { type: 'tween', duration: 0.04, ease: 'linear' }
          : { type: 'spring', stiffness: 280, damping: 28, mass: 0.85 }
      }
      className="flex-1 flex flex-col justify-between min-h-0 px-6 pt-1.5 pb-3 relative overflow-hidden"
    >
      {/* Top Editorial U03 Dry-Brush Mode Rail + Quiet Char Count / Keyboard Dismiss */}
      <div className="pb-1.5 shrink-0">
        <EditorialModeRail
          mode="write"
          inkColor={skin.ink}
          mutedColor={skin.muted}
          isDark={skin.isDark}
          swipeProgress={downProgress}
          onSelect={(next) => {
            if (next === 'voice') {
              textareaRef.current?.blur();
              onSwitchToVoice();
            }
          }}
          rightSlot={
            <>
              {trimmedCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                    onDraftChange('');
                    textareaRef.current?.focus();
                  }}
                  className="text-[11px] opacity-60 hover:opacity-100 cursor-pointer transition-opacity"
                  style={{ color: skin.muted }}
                >
                  清空
                </button>
              )}
              <span
                className="text-[11px] tabular-nums transition-opacity"
                style={{ color: skin.muted, opacity: trimmedCount > 0 ? 0.78 : 0 }}
              >
                {trimmedCount} 字
              </span>
              {isKeyboardActive && (
                <button
                  type="button"
                  onClick={handleDismissKeyboard}
                  aria-label="收起键盘"
                  className="inline-flex items-center gap-0.5 text-[11px] px-2 py-0.5 rounded-full border cursor-pointer opacity-80 hover:opacity-100"
                  style={{ borderColor: skin.surfaceBorder, color: skin.muted }}
                >
                  <ChevronDown className="w-3 h-3" />
                  收起
                </button>
              )}
            </>
          }
        />
      </div>

      {/* Main Writing Canvas + Keyboard-Aware Springing Stationery */}
      <div ref={stageRef} className="flex-1 flex flex-col min-h-0 relative pt-2">
        {/* Exact typography height mirror */}
        <div
          ref={mirrorRef}
          aria-hidden="true"
          className="pointer-events-none invisible absolute left-0 right-0 top-0 font-editorial text-[20px] sm:text-[22px] leading-[1.66] whitespace-pre-wrap break-words"
        >
          {draft ? `${draft}\u200b` : '占'}
        </div>

        {/* Frameless Editorial Paper Textarea */}
        <div
          className="relative flex-1 min-h-0 flex flex-col"
          style={{
            maxHeight: retreatMode === 'seal' ? '100%' : `${Math.max(72, stageHeight - artBoxH - heroBottomLift - 6)}px`,
          }}
        >
          <textarea
            ref={textareaRef}
            value={draft}
            onFocus={() => setInputFocused(true)}
            onBlur={() => setInputFocused(false)}
            onChange={handleTextChange}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder="此刻脑子里，刚闪过什么念头？"
            style={{
              color: skin.ink,
              caretColor: skin.accent,
            }}
            className="w-full flex-1 bg-transparent border-0 outline-none resize-none font-editorial text-[20px] sm:text-[22px] leading-[1.66] tracking-[-0.01em] placeholder:opacity-38 overflow-y-auto pr-1"
          />
        </div>

        {/* Hand-Drawn Stationery: Springs smoothly UP above keyboard when open, returns to Hero center on dismiss! */}
        <motion.div
          animate={{
            height: artBoxH,
            opacity: artOpacity,
            marginBottom: heroBottomLift,
          }}
          transition={{ type: 'spring', stiffness: 255, damping: 25, mass: 0.85 }}
          className="w-full shrink-0 flex items-center justify-center overflow-hidden"
        >
          <motion.button
            type="button"
            data-write-art="true"
            tabIndex={retreatMode === 'seal' ? -1 : 0}
            aria-label={isKeyboardActive ? `${skin.name} · 轻点收起键盘` : `${skin.name} · 轻点开始书写`}
            onClick={handleTapArt}
            animate={{ scale: artScale }}
            whileTap={{ scale: artScale * 0.94 }}
            transition={{ type: 'spring', stiffness: 270, damping: 24, mass: 0.85 }}
            className="w-[210px] h-[210px] flex items-center justify-center cursor-pointer focus:outline-none"
          >
            <WriteArtCanvas
              skinId={settings.writeSkinId}
              energyRef={energyRef}
              keyPulseRef={keyPulseRef}
              charProgressRef={charProgressRef}
              sizePx={210}
              className="w-[210px] h-[210px]"
            />
          </motion.button>
        </motion.div>
      </div>

      {/* Bottom Purified Whisper Row (NO redundant bottom-left switch button!) */}
      <div className="shrink-0 pt-2 flex items-center justify-between gap-3 relative z-20">
        <span
          className="inline-flex items-center gap-1 text-[11.5px] select-none transition-opacity"
          style={{
            color: skin.muted,
            opacity: downProgress > 0.5 ? 0.96 : 0.62,
          }}
        >
          <ArrowDown className="w-3 h-3" />
          <span>
            {isKeyboardActive
              ? '下滑收键盘'
              : downProgress > 0.55
                ? '松手回口述'
                : '下滑回口述'}
          </span>
        </span>

        {/* Living Miniature Seal Badge when text fills viewport */}
        <div className="flex-1 flex items-center justify-center min-h-[40px]">
          <AnimatePresence>
            {retreatMode === 'seal' && (
              <motion.button
                key="living-seal"
                type="button"
                title={`${skin.name} · 伴写落款`}
                onClick={handleTapArt}
                initial={{ scale: 0.45, opacity: 0, y: 8 }}
                animate={{ scale: 1, opacity: 0.92, y: 0 }}
                exit={{ scale: 0.45, opacity: 0, y: 8 }}
                transition={{ type: 'spring', stiffness: 280, damping: 22 }}
                className="w-10 h-10 rounded-full border flex items-center justify-center cursor-pointer"
                style={{
                  backgroundColor: skin.surface,
                  borderColor: skin.surfaceBorder,
                }}
              >
                <WriteArtCanvas
                  skinId={settings.writeSkinId}
                  energyRef={energyRef}
                  keyPulseRef={keyPulseRef}
                  charProgressRef={charProgressRef}
                  sizePx={36}
                  className="w-8 h-8"
                />
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        <motion.button
          type="button"
          disabled={!canSubmit}
          whileTap={canSubmit ? { scale: 0.95 } : undefined}
          onClick={handleSubmit}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-[13px] font-medium cursor-pointer transition-opacity disabled:opacity-30 disabled:cursor-default shadow-[0_6px_18px_rgba(20,20,19,0.1)]"
          style={{
            backgroundColor: skin.ink,
            color: skin.bg,
          }}
        >
          <span>落纸</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </motion.button>
      </div>
    </motion.div>
  );
};
