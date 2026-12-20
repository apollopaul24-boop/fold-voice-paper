import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowUp, Clock, Pause, Play, X } from 'lucide-react';
import { EmblemIcon, MemoMarkIcon } from './EmblemIcon';
import { playCardShuffle, playSkinTick } from '../engine/soundFoley';
import { resolvePresetDue, type QuickDuePreset } from '../engine/thoughtOrganizer';
import { formatDuration } from '../store/foldStore';
import type {
  DualProposals,
  IdeaEmblemId,
  StagePaletteMeta,
  TodoEmblemId,
} from '../types/fold';

type AnyStageSkin = StagePaletteMeta & { id: string };
export type DeckSide = 'primary' | 'idea';

const QUICK_DUE_CYCLE: QuickDuePreset[] = ['5min', '30min', 'today', 'tomorrow', 'weekend', 'none'];

interface ShuffleDeckStageProps {
  proposals: DualProposals;
  activeSide: DeckSide;
  skin: AnyStageSkin;
  todoEmblemId: TodoEmblemId;
  ideaEmblemId: IdeaEmblemId;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  pendingAudioBlob: Blob | null;
  flushingToBox: boolean;
  liveSwipeY: number;
  isDraggingDeck: boolean;
  onEditingChange: (editing: boolean) => void;
  onChangeSide: (next: DeckSide) => void;
  onUpdatePrimary: (patch: { content?: string; dueLabel?: string; dueAt?: number; clearDue?: boolean }) => void;
  onUpdateIdea: (patch: { title?: string; content?: string }) => void;
}

export const ShuffleDeckStage: React.FC<ShuffleDeckStageProps> = ({
  proposals,
  activeSide,
  skin,
  todoEmblemId,
  ideaEmblemId,
  soundEnabled,
  hapticsEnabled,
  pendingAudioBlob,
  flushingToBox,
  liveSwipeY,
  isDraggingDeck,
  onEditingChange,
  onChangeSide,
  onUpdatePrimary,
  onUpdateIdea,
}) => {
  const isObsidian = skin.id === 'M19' || skin.id === 'W19';
  const isPrimaryFront = activeSide === 'primary';
  const isTodoElevated = proposals.primary.category === 'todo';
  const primaryLabel = isTodoElevated ? '待办' : '随记';

  const [playingAudio, setPlayingAudio] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  // Cycle index for tapping the time pill cleanly through presets
  const presetCursorRef = useRef(-1);
  useEffect(() => {
    presetCursorRef.current = -1;
  }, [proposals.primary.id]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    };
  }, []);

  const cycleDue = () => {
    playSkinTick(soundEnabled, hapticsEnabled);
    presetCursorRef.current = (presetCursorRef.current + 1) % QUICK_DUE_CYCLE.length;
    const preset = QUICK_DUE_CYCLE[presetCursorRef.current];
    if (preset === 'none') {
      onUpdatePrimary({ clearDue: true });
      return;
    }
    const resolved = resolvePresetDue(preset);
    onUpdatePrimary({ dueLabel: resolved.dueLabel, dueAt: resolved.dueAt });
  };

  const clearDueBackToMemo = (e: React.MouseEvent) => {
    e.stopPropagation();
    playSkinTick(soundEnabled, hapticsEnabled);
    presetCursorRef.current = QUICK_DUE_CYCLE.length - 1;
    onUpdatePrimary({ clearDue: true });
  };

  const flipTo = (next: DeckSide) => {
    if (next === activeSide || flushingToBox) return;
    playCardShuffle(next === 'idea' ? 'up' : 'down', soundEnabled, hapticsEnabled);
    onChangeSide(next);
  };

  const handleToggleAudio = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (playingAudio) {
      audioRef.current?.pause();
      setPlayingAudio(false);
      return;
    }
    playSkinTick(soundEnabled, hapticsEnabled);

    if (pendingAudioBlob) {
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      const url = URL.createObjectURL(pendingAudioBlob);
      audioUrlRef.current = url;
      const audio = new Audio(url);
      audioRef.current = audio;
      setPlayingAudio(true);
      audio.onended = () => setPlayingAudio(false);
      audio.play().catch(() => setPlayingAudio(false));
      return;
    }

    setPlayingAudio(true);
    window.setTimeout(() => setPlayingAudio(false), 1600);
  };

  const upProgress = isPrimaryFront ? Math.max(0, Math.min(1, -liveSwipeY / 78)) : 0;
  const downProgress = !isPrimaryFront ? Math.max(0, Math.min(1, liveSwipeY / 78)) : 0;

  const dragTransition = isDraggingDeck
    ? { type: 'tween' as const, duration: 0.04, ease: 'linear' as const }
    : { type: 'spring' as const, stiffness: 260, damping: 24, mass: 0.9 };

  // Matte museum palette: warm cotton paper for Memo/Todo, pale sage for Idea (zero extra loud hues!)
  const primaryBg = isObsidian ? '#272420' : '#FAF8F2';
  const primaryInk = isObsidian ? '#F4F2EC' : '#161513';
  const primaryMuted = isObsidian ? 'rgba(244, 242, 236, 0.52)' : '#8C8477';
  const todoAccent = isObsidian ? '#E69274' : '#B14E2E';
  const memoInkAccent = isObsidian ? '#E2DDD3' : '#3C3832';

  const ideaBg = isObsidian ? '#1F2821' : '#EDF2EA';
  const ideaBackBg = isObsidian ? '#1A231C' : '#DFE6DC';
  const ideaInk = isObsidian ? '#F1F4EE' : '#19241B';
  const ideaMuted = isObsidian ? 'rgba(241, 244, 238, 0.54)' : '#5C7260';
  const ideaAccent = isObsidian ? '#9BC2A2' : '#3E5E43';
  const quoteTint = isObsidian ? 'rgba(155, 194, 162, 0.14)' : 'rgba(94, 130, 100, 0.19)';

  const frontShadow = isObsidian
    ? '0 26px 54px -20px rgba(0, 0, 0, 0.62)'
    : '0 24px 50px -20px rgba(26, 25, 23, 0.18)';
  const backShadow = isObsidian
    ? '0 14px 28px -16px rgba(0, 0, 0, 0.44)'
    : '0 12px 28px -16px rgba(26, 25, 23, 0.1)';

  const primaryBadgeColor = useMemo(
    () => (isTodoElevated ? todoAccent : memoInkAccent),
    [isTodoElevated, todoAccent, memoInkAccent]
  );

  return (
    <div className="relative w-full h-[356px] flex items-center justify-center select-none">
      {/* ==================== CARD A: IDEA CARD (淡松烟纸面 + 开篇柔雾双引号) ==================== */}
      <motion.div
        initial={{ y: -12, scale: 0.88, opacity: 0, rotate: 6 }}
        animate={
          flushingToBox
            ? !isPrimaryFront
              ? {
                  x: 78,
                  y: 230,
                  scale: 0.28,
                  rotate: 9,
                  opacity: 0,
                  transition: { duration: 0.42, ease: [0.32, 0, 0.22, 1] },
                }
              : {
                  y: -52,
                  scale: 0.86,
                  opacity: 0,
                  transition: { duration: 0.26, ease: 'easeOut' },
                }
            : !isPrimaryFront
              ? {
                  x: 0,
                  y: -4 + liveSwipeY * 0.72,
                  scale: 1 - downProgress * 0.04,
                  rotate: liveSwipeY * 0.025,
                  opacity: 1,
                  transition: dragTransition,
                }
              : {
                  x: 10 - upProgress * 8,
                  y: -44 + upProgress * 22,
                  scale: 0.935 + upProgress * 0.05,
                  rotate: 3.4 - upProgress * 2.4,
                  opacity: 0.95 + upProgress * 0.05,
                  transition: dragTransition,
                }
        }
        onClick={() => {
          if (isPrimaryFront && !flushingToBox && !isDraggingDeck) {
            flipTo('idea');
          }
        }}
        style={{
          zIndex: !isPrimaryFront ? 20 : 10,
          backgroundColor: !isPrimaryFront ? ideaBg : ideaBackBg,
          color: ideaInk,
          boxShadow: !isPrimaryFront ? frontShadow : backShadow,
        }}
        className={`absolute w-full max-w-[326px] h-[288px] rounded-[28px] px-6 pt-5 pb-5 flex flex-col justify-between overflow-hidden ${
          isPrimaryFront ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        {/* Opening double-quote watermark ("小逗号") while drafting an Idea */}
        <span
          aria-hidden="true"
          className="font-editorial pointer-events-none select-none absolute left-5 top-[60px] text-[112px] leading-[0.76]"
          style={{ color: quoteTint }}
        >
          “
        </span>

        {/* Top Bar */}
        <div className="relative z-10 flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2">
            <EmblemIcon id={ideaEmblemId} size={20} darkSurface={isObsidian} />
            <span className="text-[12.5px] font-medium tracking-[0.03em]" style={{ color: ideaAccent }}>
              灵感
            </span>
          </div>

          {isPrimaryFront ? (
            <span
              className="inline-flex items-center gap-1 text-[10.5px] transition-opacity"
              style={{ color: ideaAccent, opacity: 0.78 + upProgress * 0.22 }}
            >
              <ArrowUp className="w-3 h-3" />
              {upProgress > 0.55 ? '松手切灵感' : '上滑切灵感'}
            </span>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                flipTo('primary');
              }}
              className="inline-flex items-center gap-1 text-[10.5px] opacity-70 hover:opacity-100 cursor-pointer transition-opacity"
              style={{ color: ideaMuted }}
            >
              <ArrowDown className="w-3 h-3" />
              {downProgress > 0.55 ? `松手回${primaryLabel}` : `下滑回${primaryLabel}`}
            </button>
          )}
        </div>

        {/* Center Editorial Typography */}
        <div className="relative z-10 flex-1 flex flex-col justify-center py-3 min-h-0">
          {!isPrimaryFront && proposals.idea.title && (
            <input
              type="text"
              value={proposals.idea.title}
              onFocus={() => onEditingChange(true)}
              onBlur={() => onEditingChange(false)}
              onChange={(e) => onUpdateIdea({ title: e.target.value })}
              placeholder="短标题…"
              style={{ color: ideaInk, caretColor: ideaAccent }}
              className="w-full bg-transparent border-0 outline-none font-editorial text-[16.5px] font-semibold leading-snug mb-1.5 placeholder:opacity-40"
            />
          )}

          {!isPrimaryFront ? (
            <textarea
              rows={3}
              value={proposals.idea.content}
              onFocus={() => onEditingChange(true)}
              onBlur={() => onEditingChange(false)}
              onChange={(e) => onUpdateIdea({ content: e.target.value })}
              style={{ color: ideaInk, caretColor: ideaAccent }}
              className="w-full bg-transparent border-0 outline-none resize-none font-editorial text-[20px] leading-[1.62] overflow-y-auto"
            />
          ) : (
            <p className="font-editorial text-[17px] leading-[1.58] line-clamp-2 opacity-60">
              {proposals.idea.content}
            </p>
          )}
        </div>

        {/* Bottom Quiet Footer */}
        <div className="relative z-10 flex items-center justify-between text-[10.5px]" style={{ color: ideaMuted }}>
          <span>轻点纸面直接润色</span>
          {proposals.idea.audioDurationSec ? (
            <button
              type="button"
              onClick={handleToggleAudio}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full cursor-pointer transition-opacity hover:opacity-90"
              style={{
                backgroundColor: isObsidian ? 'rgba(155,194,162,0.16)' : 'rgba(94,130,100,0.13)',
                color: ideaAccent,
              }}
            >
              {playingAudio ? <Pause className="w-2.5 h-2.5 fill-current" /> : <Play className="w-2.5 h-2.5 fill-current" />}
              <span className="tabular-nums">{formatDuration(proposals.idea.audioDurationSec)}</span>
            </button>
          ) : (
            <span className="opacity-65">松烟纸笺</span>
          )}
        </div>
      </motion.div>

      {/* ==================== CARD B: PRIMARY CARD (默认「随记」；含时间自动升格「待办」) ==================== */}
      <motion.div
        initial={{ y: 42, scale: 0.92, opacity: 0 }}
        animate={
          flushingToBox
            ? isPrimaryFront
              ? {
                  x: 78,
                  y: 230,
                  scale: 0.28,
                  rotate: 9,
                  opacity: 0,
                  transition: { duration: 0.42, ease: [0.32, 0, 0.22, 1] },
                }
              : {
                  y: 72,
                  scale: 0.86,
                  opacity: 0,
                  transition: { duration: 0.26, ease: 'easeOut' },
                }
            : isPrimaryFront
              ? {
                  x: 0,
                  y: 12 + liveSwipeY * 0.72,
                  scale: 1 - upProgress * 0.04,
                  rotate: liveSwipeY * 0.025,
                  opacity: 1,
                  transition: dragTransition,
                }
              : {
                  x: -10 + downProgress * 8,
                  y: 52 - downProgress * 22,
                  scale: 0.935 + downProgress * 0.05,
                  rotate: -3.2 + downProgress * 2.2,
                  opacity: 0.86 + downProgress * 0.14,
                  transition: dragTransition,
                }
        }
        onClick={() => {
          if (!isPrimaryFront && !flushingToBox && !isDraggingDeck) {
            flipTo('primary');
          }
        }}
        style={{
          zIndex: isPrimaryFront ? 20 : 10,
          backgroundColor: primaryBg,
          color: primaryInk,
          boxShadow: isPrimaryFront ? frontShadow : backShadow,
        }}
        className={`absolute w-full max-w-[326px] h-[288px] rounded-[28px] px-6 pt-5 pb-5 flex flex-col justify-between overflow-hidden ${
          !isPrimaryFront ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        {/* Top Bar: Quiet Memo Mark OR Elevated Todo Emblem + Time Pill */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2">
            {isTodoElevated ? (
              <EmblemIcon id={todoEmblemId} size={20} darkSurface={isObsidian} />
            ) : (
              <MemoMarkIcon size={18} darkSurface={isObsidian} />
            )}
            <span className="text-[12.5px] font-medium tracking-[0.03em]" style={{ color: primaryBadgeColor }}>
              {primaryLabel}
            </span>
          </div>

          {isPrimaryFront && (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  cycleDue();
                }}
                title={isTodoElevated ? '轻点切换提醒时间' : '设时间后转为待办'}
                className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full cursor-pointer transition-opacity hover:opacity-85"
                style={{
                  backgroundColor: isTodoElevated
                    ? isObsidian
                      ? 'rgba(227,132,100,0.18)'
                      : 'rgba(217,119,87,0.12)'
                    : 'transparent',
                  color: isTodoElevated ? todoAccent : primaryMuted,
                }}
              >
                {isTodoElevated && <Clock className="w-2.5 h-2.5" />}
                <span>{proposals.primary.dueLabel || '+ 设时间'}</span>
              </button>

              {isTodoElevated && (
                <button
                  type="button"
                  onClick={clearDueBackToMemo}
                  aria-label="清除时间并降回随记"
                  title="清除时间，降回随记"
                  className="w-5 h-5 rounded-full inline-flex items-center justify-center opacity-55 hover:opacity-100 cursor-pointer transition-opacity"
                  style={{ color: primaryMuted }}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Center: Checkbox ONLY when elevated to Todo; pure unpressured cotton paper for Memo! */}
        <div className="flex-1 flex items-center py-3 min-h-0">
          <div className="w-full flex items-start gap-3">
            {isTodoElevated && (
              <span
                className="mt-[7px] w-[17px] h-[17px] rounded-[5px] border-[1.7px] shrink-0"
                style={{ borderColor: '#D97757' }}
              />
            )}
            {isPrimaryFront ? (
              <textarea
                rows={3}
                value={proposals.primary.content}
                onFocus={() => onEditingChange(true)}
                onBlur={() => onEditingChange(false)}
                onChange={(e) => onUpdatePrimary({ content: e.target.value })}
                style={{ color: primaryInk, caretColor: isTodoElevated ? '#D97757' : primaryInk }}
                className="w-full bg-transparent border-0 outline-none resize-none font-editorial text-[21px] leading-[1.58] overflow-y-auto"
              />
            ) : (
              <p className="font-editorial text-[17px] leading-[1.55] line-clamp-2 opacity-60">
                {proposals.primary.content}
              </p>
            )}
          </div>
        </div>

        {/* Bottom Quiet Footer */}
        <div className="flex items-center justify-between text-[10.5px]" style={{ color: primaryMuted }}>
          {isPrimaryFront ? (
            <>
              <span>{isTodoElevated ? '已识别时间 · 点×可降回随记' : '全屏任意处上滑切灵感'}</span>
              {proposals.primary.audioDurationSec ? (
                <button
                  type="button"
                  onClick={handleToggleAudio}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full cursor-pointer transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: isTodoElevated
                      ? isObsidian
                        ? 'rgba(227,132,100,0.16)'
                        : 'rgba(217,119,87,0.11)'
                      : isObsidian
                        ? 'rgba(244,242,236,0.1)'
                        : 'rgba(20,20,19,0.06)',
                    color: primaryBadgeColor,
                  }}
                >
                  {playingAudio ? <Pause className="w-2.5 h-2.5 fill-current" /> : <Play className="w-2.5 h-2.5 fill-current" />}
                  <span className="tabular-nums">{formatDuration(proposals.primary.audioDurationSec)}</span>
                </button>
              ) : null}
            </>
          ) : (
            <div className="w-full flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5" style={{ color: primaryBadgeColor }}>
                {isTodoElevated ? (
                  <EmblemIcon id={todoEmblemId} size={15} darkSurface={isObsidian} />
                ) : (
                  <MemoMarkIcon size={14} darkSurface={isObsidian} />
                )}
                {primaryLabel}
              </span>
              <span className="inline-flex items-center gap-1 opacity-85">
                <ArrowDown className="w-3 h-3" />
                {downProgress > 0.55 ? `松手回${primaryLabel}` : `全屏下滑回${primaryLabel}`}
              </span>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};
