import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, ArrowUpDown } from 'lucide-react';
import { drawWriteSkin, getWriteFoleyStyle, getWriteSkinMeta } from '../engine/writeSkins';
import { playKeystrokeFoley } from '../engine/soundFoley';
import { LivingHeadline } from './LivingHeadline';
import type { TimeGreetingItem } from '../engine/timeGreetings';
import type { FoldSettings, WriteSkinId } from '../types/fold';

interface WriteArtCanvasProps {
  skinId: WriteSkinId;
  paused?: boolean;
  energyRef: React.MutableRefObject<number>;
  keyPulseRef: React.MutableRefObject<number>;
  charProgressRef: React.MutableRefObject<number>;
  sizePx: number;
  className?: string;
}

const WriteArtCanvas: React.FC<WriteArtCanvasProps> = ({
  skinId,
  paused = false,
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

    // Draw one warm idle frame when paused so switching to Write has zero blank frame
    if (paused) {
      drawWriteSkin(ctx, canvas.width, canvas.height, {
        skinId: skinRef.current,
        time: 0,
        energy: 0,
        charProgress: charProgressRef.current,
        keyPulse: 0,
      });
      return;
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
  }, [sizePx, paused, energyRef, keyPulseRef, charProgressRef]);

  return <canvas ref={canvasRef} className={`block pointer-events-none ${className}`} />;
};

interface WriteStageViewProps {
  active: boolean;
  greeting: TimeGreetingItem;
  settings: FoldSettings;
  draft: string;
  keyboardOpen: boolean;
  focusTextareaRef: React.MutableRefObject<(() => void) | null>;
  blurTextareaRef: React.MutableRefObject<(() => void) | null>;
  onKeyboardActiveChange: (active: boolean) => void;
  onDraftChange: (text: string) => void;
  onSubmitWrite: (rawText: string) => void;
}

type RetreatMode = 'hero' | 'shrinking' | 'seal';

export const WriteStageView: React.FC<WriteStageViewProps> = ({
  active,
  greeting,
  settings,
  draft,
  keyboardOpen,
  focusTextareaRef,
  blurTextareaRef,
  onKeyboardActiveChange,
  onDraftChange,
  onSubmitWrite,
}) => {
  const skin = getWriteSkinMeta(settings.writeSkinId);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const mirrorRef = useRef<HTMLDivElement | null>(null);

  const energyRef = useRef(0);
  const keyPulseRef = useRef(0);
  const charProgressRef = useRef(0);

  const [stageHeight, setStageHeight] = useState(520);
  const [contentHeight, setContentHeight] = useState(46);
  const [inputFocused, setInputFocused] = useState(false);

  const isKeyboardActive = active && (keyboardOpen || inputFocused);

  useEffect(() => {
    onKeyboardActiveChange(isKeyboardActive);
  }, [isKeyboardActive, onKeyboardActiveChange]);

  // Blur textarea cleanly if stage switches away from write
  useEffect(() => {
    if (!active && inputFocused) {
      textareaRef.current?.blur();
      setInputFocused(false);
    }
  }, [active, inputFocused]);

  useEffect(() => {
    focusTextareaRef.current = () => textareaRef.current?.focus();
    blurTextareaRef.current = () => {
      textareaRef.current?.blur();
      setInputFocused(false);
    };
    return () => {
      focusTextareaRef.current = null;
      blurTextareaRef.current = null;
    };
  }, [focusTextareaRef, blurTextareaRef]);

  charProgressRef.current = Math.min(1, draft.length / 44);

  useEffect(() => {
    energyRef.current = 0.72;
    keyPulseRef.current = 0.65;
  }, [settings.writeSkinId]);

  const measureLayout = useCallback(() => {
    if (stageRef.current) {
      const h = stageRef.current.clientHeight;
      if (h > 40) setStageHeight(h);
    }
    if (mirrorRef.current) {
      setContentHeight(Math.max(46, mirrorRef.current.scrollHeight));
    }
  }, []);

  useEffect(() => {
    if (active) measureLayout();
  }, [active, draft, keyboardOpen, measureLayout]);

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

  // Low-gravity ergonomic thumb-zone placement:
  // Keeps all 10 W11–W20 stationery pieces anchored in the natural one-hand lower-middle zone (~63–66% of screen),
  // matching M11–M20 microphones so thumb control stays effortless across iPhone SE -> iPhone 17 Pro Max!
  const heroArtHeight = Math.max(180, Math.min(216, Math.round(stageHeight * 0.36)));

  let retreatMode: RetreatMode = 'hero';
  let artBoxH = heroArtHeight;
  let artScale = 1;
  let artOpacity = 1;

  if (freeSpace < 86) {
    retreatMode = 'seal';
    artBoxH = 0;
    artScale = 0.34;
    artOpacity = 0;
  } else if (compactViewport) {
    retreatMode = 'shrinking';
    const fitH = Math.min(148, Math.max(90, Math.round(freeSpace * 0.78)));
    const ratio = (fitH - 86) / 68;
    artBoxH = fitH;
    artScale = Number(Math.max(0.48, Math.min(0.75, 0.48 + ratio * 0.27)).toFixed(3));
    artOpacity = Number(Math.max(0.84, Math.min(0.98, 0.85 + ratio * 0.13)).toFixed(3));
  } else if (approxLines >= 4 || freeSpace < 250) {
    retreatMode = 'shrinking';
    const lineRatio = Math.max(0, Math.min(1, 1 - (approxLines - 3) * 0.14));
    const spaceRatio = Math.max(0, Math.min(1, (freeSpace - 104) / 180));
    const t = Math.min(lineRatio, spaceRatio);
    artScale = Number((0.48 + t * 0.52).toFixed(3));
    artBoxH = Math.round(96 + t * (heroArtHeight - 96));
    artOpacity = Number((0.58 + t * 0.42).toFixed(3));
  }

  // Ergonomic low-gravity cushion: keeps stationery comfortably within lower thumb arc without crowding bottom bar
  const heroBottomLift =
    retreatMode === 'hero'
      ? Math.round(Math.max(18, Math.min(44, stageHeight * 0.062)))
      : compactViewport
        ? 6
        : 10;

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

  const handleSubmit = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    textareaRef.current?.blur();
    onSubmitWrite(trimmed);
  };

  const canSubmit = draft.trim().length > 0;
  const showLivingPrompt = !inputFocused && draft.length === 0;

  return (
    <div className="flex-1 flex flex-col justify-between min-h-0 pt-2 pb-1 relative overflow-hidden">
      {/* Main Writing Canvas + Low-Gravity Thumb-Zone Stationery */}
      <div ref={stageRef} className="flex-1 flex flex-col min-h-0 relative">
        {/* Exact typography height mirror */}
        <div
          ref={mirrorRef}
          aria-hidden="true"
          className="pointer-events-none invisible absolute left-0 right-0 top-0 font-editorial text-[20px] sm:text-[22px] leading-[1.66] whitespace-pre-wrap break-words"
        >
          {draft ? `${draft}\u200b` : '占'}
        </div>

        {/* Frameless Editorial Paper Textarea + Same-Position Living Headline (vanishes cleanly on tap/focus!) */}
        <div
          className="relative flex-1 min-h-0 flex flex-col"
          style={{
            maxHeight: retreatMode === 'seal' ? '100%' : `${Math.max(72, stageHeight - artBoxH - heroBottomLift - 6)}px`,
          }}
        >
          <AnimatePresence>
            {showLivingPrompt && (
              <motion.div
                key={`write-prompt-${greeting.id}`}
                data-testid="write-living-prompt"
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.36 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
                className="pointer-events-none absolute left-0 right-0 top-0 z-10"
              >
                <LivingHeadline greeting={greeting} skin={skin} />
              </motion.div>
            )}
          </AnimatePresence>

          <textarea
            ref={textareaRef}
            tabIndex={active ? 0 : -1}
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
            aria-label="落纸输入念头"
            placeholder=""
            style={{
              color: skin.ink,
              caretColor: skin.accent,
            }}
            className="w-full flex-1 bg-transparent border-0 outline-none resize-none font-editorial text-[20px] sm:text-[22px] leading-[1.66] tracking-[-0.01em] overflow-y-auto pr-1"
          />
        </div>

        {/* Hand-Drawn Stationery: Anchored in lower thumb-zone when idle, springs above keyboard when typing! */}
        <motion.div
          animate={{
            height: artBoxH,
            opacity: artOpacity,
            marginBottom: heroBottomLift,
          }}
          transition={{ type: 'spring', stiffness: 280, damping: 27, mass: 0.82 }}
          className="w-full shrink-0 flex items-center justify-center overflow-hidden"
        >
          <motion.button
            type="button"
            data-write-art="true"
            tabIndex={active && retreatMode !== 'seal' ? 0 : -1}
            aria-label={isKeyboardActive ? `${skin.name} · 轻点收起键盘` : `${skin.name} · 轻点开始书写`}
            onClick={handleTapArt}
            animate={{ scale: artScale }}
            whileTap={{ scale: artScale * 0.94 }}
            transition={{ type: 'spring', stiffness: 290, damping: 25, mass: 0.8 }}
            className="w-[210px] h-[210px] flex items-center justify-center cursor-pointer focus:outline-none will-change-transform"
          >
            <WriteArtCanvas
              skinId={settings.writeSkinId}
              paused={!active || retreatMode === 'seal'}
              energyRef={energyRef}
              keyPulseRef={keyPulseRef}
              charProgressRef={charProgressRef}
              sizePx={210}
              className="w-[210px] h-[210px]"
            />
          </motion.button>
        </motion.div>
      </div>

      {/* Bottom Purified Action Row */}
      <div className="shrink-0 pt-2 flex items-center justify-between gap-3 relative z-20">
        {!isKeyboardActive ? (
          <span
            className="inline-flex items-center gap-1 text-[11.5px] select-none opacity-60"
            style={{ color: skin.muted }}
          >
            <ArrowUpDown className="w-3 h-3" />
            <span>上下滑回口述</span>
          </span>
        ) : (
          <span className="text-[11px] select-none opacity-45" style={{ color: skin.muted }}>
            轻点笔尖或右上收起键盘
          </span>
        )}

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
                  paused={!active}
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
    </div>
  );
};
