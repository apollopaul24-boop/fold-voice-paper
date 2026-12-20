import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useDragControls, type PanInfo } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Eraser,
  Frame,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Mic,
  MoreHorizontal,
  Pause,
  PenLine,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { CoverPickerSheet } from './CoverPickerSheet';
import { DryBrushStrike } from './DryBrushStrike';
import { DryBrushStroke } from './DryBrushStroke';
import { PhotoLightbox } from './PhotoLightbox';
import { PostcardPreviewModal } from './PostcardPreviewModal';
import { requestNotePolish, type PolishAction, type PolishPreview } from '../engine/cloudPolish';
import { transcribeAudioCloud } from '../engine/cloudTranscribe';
import {
  buildEditorPalette,
  CRAYON_COLORS,
  getCoverPresetMeta,
  getCrayonMeta,
  getCrayonWash,
  splitIntoSentences,
} from '../engine/noteStyling';
import { playPencilStrike, playSkinTick, playSlipPop } from '../engine/soundFoley';
import { convertNoteCategory, resolvePresetDue } from '../engine/thoughtOrganizer';
import { VoiceCaptureEngine } from '../engine/voiceCapture';
import { getAudioBlob, saveAudioBlob } from '../store/audioVault';
import { formatDuration } from '../store/foldStore';
import { deletePhotoBlob, saveCompressedPhoto, usePhotoUrl, usePhotoUrls } from '../store/photoVault';
import type {
  CoverPresetId,
  CrayonColorId,
  FoldNote,
  FoldSettings,
  NoteCategory,
  StagePaletteMeta,
  TodoItem,
} from '../types/fold';
import { downloadNoteIcs } from '../utils/icsExport';

type DeskDrawer = null | 'record' | 'polish' | 'brush' | 'photos' | 'time';
type BrushMode = 'bold' | 'crayon' | 'eraser';

const CATEGORY_TABS: Array<{ id: NoteCategory; label: string; stroke: string }> = [
  { id: 'memo', label: '随记', stroke: '#557187' },
  { id: 'idea', label: '灵感', stroke: '#5E7C63' },
  { id: 'todo', label: '待办', stroke: '#D97757' },
];

const SUGGESTED_TAGS = ['日常', '灵感', '读书', '手冲笔记', '杂务'];

interface NoteEditorSheetProps {
  note: FoldNote;
  skin: StagePaletteMeta;
  settings: FoldSettings;
  onUpdateNote: (updated: FoldNote) => void;
  onDeleteNote: (noteId: string) => void;
  onClose: () => void;
}

function makeSubId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function toDatetimeLocalValue(ts?: number): string {
  const d = new Date(ts ?? Date.now() + 60 * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatReadableDue(ts?: number, fallback?: string): string {
  if (!ts) return fallback || '选择日期与时刻';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * 折声 · Fold — N05「声文精修台」全功能实体抽纸浮层（1:1 覆盖 F01–F12 终审蓝图）
 */
export const NoteEditorSheet: React.FC<NoteEditorSheetProps> = ({
  note,
  skin,
  settings,
  onUpdateNote,
  onDeleteNote,
  onClose,
}) => {
  const palette = useMemo(() => buildEditorPalette(skin), [skin]);
  const dragControls = useDragControls();

  // Single-step undo history stack (stored per opened editor session)
  const [undoStack, setUndoStack] = useState<FoldNote[]>([]);
  const [activeDrawer, setActiveDrawer] = useState<DeskDrawer>(null);
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [confirmDeleteArmed, setConfirmDeleteArmed] = useState(false);
  const [postcardOpen, setPostcardOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Brush tool state (F07: frameless dry-brush "加粗" + V3 single-bean 7-color popover + eraser)
  const [brushMode, setBrushMode] = useState<BrushMode>('crayon');
  const [activeCrayon, setActiveCrayon] = useState<CrayonColorId>('amber');
  const [palettePopoverOpen, setPalettePopoverOpen] = useState(false);

  // Body textarea editing toggle when rich highlights/bold exist
  const [isBodyEditing, setIsBodyEditing] = useState(false);
  const [newTodoText, setNewTodoText] = useState('');
  const [newTagText, setNewTagText] = useState('');

  // Raw transcript collapsible & voice audio playback (F01 / F05)
  const [showRawTranscript, setShowRawTranscript] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  // Voice appendix continuation recording (F05)
  const voiceEngineRef = useRef<VoiceCaptureEngine | null>(null);
  const [isAppendingVoice, setIsAppendingVoice] = useState(false);
  const [isTranscribingAppendix, setIsTranscribingAppendix] = useState(false);
  const [liveAppendixText, setLiveAppendixText] = useState('');
  const [voiceLevel, setVoiceLevel] = useState(0);

  // Restrained AI polish preview (F06: compare first, adopt only on button click)
  const [polishLoading, setPolishLoading] = useState<PolishAction | null>(null);
  const [polishPreview, setPolishPreview] = useState<PolishPreview | null>(null);

  // Photo album & fullscreen lightbox (F08 / F11)
  const bodyPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const coverPhotoUrl = usePhotoUrl(note.cover?.type === 'photo' ? note.cover.photoId : undefined);
  const bodyPhotoUrls = usePhotoUrls(note.photoIds);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 1800);
  };

  // Auto-grow textarea height smoothly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(96, el.scrollHeight)}px`;
  }, [note.content, isBodyEditing, activeDrawer]);

  // Clean up audio & recorder on unmount
  useEffect(() => {
    return () => {
      voiceEngineRef.current?.cancel();
      if (audioElRef.current) audioElRef.current.pause();
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    };
  }, []);

  // Commit any note change with optional undo snapshot
  const commitChange = (updater: (prev: FoldNote) => FoldNote, pushUndo = true) => {
    if (pushUndo) {
      setUndoStack((prev) => [...prev.slice(-19), note]);
    }
    const next = updater(note);
    onUpdateNote({ ...next, updatedAt: Date.now() });
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    onUpdateNote(previous);
    showToast('已撤回上一步');
  };

  // Category switch (随记 / 灵感 / 待办)
  const handleCategorySwitch = (target: NoteCategory) => {
    if (note.category === target) return;
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    commitChange((prev) => convertNoteCategory(prev, target));
  };

  // Cover actions (F04)
  const handleSelectCoverPreset = (presetId: CoverPresetId) => {
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    commitChange((prev) => ({
      ...prev,
      cover: { type: 'preset', presetId },
      coverCollapsed: false,
    }));
  };

  const handlePickCoverPhoto = async (file: File) => {
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    const { id } = await saveCompressedPhoto(file, 'cov');
    commitChange((prev) => ({
      ...prev,
      cover: { type: 'photo', photoId: id },
      coverCollapsed: false,
    }));
    setCoverPickerOpen(false);
    showToast('封面已更新');
  };

  const handleRemoveCover = () => {
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    const oldPhotoId = note.cover?.type === 'photo' ? note.cover.photoId : undefined;
    commitChange((prev) => ({
      ...prev,
      cover: undefined,
      coverCollapsed: false,
    }));
    if (oldPhotoId) {
      deletePhotoBlob(oldPhotoId);
    }
    setCoverPickerOpen(false);
  };

  // Body photo actions (F08: up to 3 offline compressed photos)
  const handleAddBodyPhoto = async (file: File) => {
    const current = note.photoIds ?? [];
    if (current.length >= 3) {
      showToast('单张纸笺最多贴 3 张插图');
      return;
    }
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    const { id } = await saveCompressedPhoto(file, 'pic');
    commitChange((prev) => ({
      ...prev,
      photoIds: [...(prev.photoIds ?? []), id].slice(0, 3),
    }));
    showToast('已贴入正文插图');
  };

  const handleRemoveBodyPhoto = (photoId: string) => {
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    commitChange((prev) => ({
      ...prev,
      photoIds: (prev.photoIds ?? []).filter((id) => id !== photoId),
    }));
    deletePhotoBlob(photoId);
  };

  // Sentence-level brush tap (F07: bold + 7-color crayon highlight, stackable!)
  const sentences = useMemo(() => splitIntoSentences(note.content || ''), [note.content]);
  const boldSet = useMemo(() => new Set(note.boldSentences ?? []), [note.boldSentences]);
  const hasRichFormatting =
    (note.boldSentences && note.boldSentences.length > 0) ||
    (note.highlights && Object.keys(note.highlights).length > 0);

  const handleTapSentence = (idx: number) => {
    if (activeDrawer !== 'brush') return;
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    commitChange((prev) => {
      const nextBold = new Set(prev.boldSentences ?? []);
      const nextHl: Record<number, CrayonColorId> = { ...(prev.highlights ?? {}) };

      if (brushMode === 'eraser') {
        nextBold.delete(idx);
        delete nextHl[idx];
      } else if (brushMode === 'bold') {
        if (nextBold.has(idx)) nextBold.delete(idx);
        else nextBold.add(idx);
      } else {
        if (nextHl[idx] === activeCrayon) delete nextHl[idx];
        else nextHl[idx] = activeCrayon;
      }

      return {
        ...prev,
        boldSentences: Array.from(nextBold).sort((a, b) => a - b),
        highlights: Object.keys(nextHl).length > 0 ? nextHl : undefined,
      };
    });
  };

  // Todo item brush tap & CRUD (F03 / F07)
  const handleTapTodoRow = (todoId: string) => {
    if (activeDrawer !== 'brush') return;
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    commitChange((prev) => ({
      ...prev,
      todos: prev.todos.map((t) => {
        if (t.id !== todoId) return t;
        if (brushMode === 'eraser') {
          return { ...t, bold: undefined, highlight: undefined };
        }
        if (brushMode === 'bold') {
          return { ...t, bold: !t.bold };
        }
        return { ...t, highlight: t.highlight === activeCrayon ? undefined : activeCrayon };
      }),
    }));
  };

  const handleToggleTodoItem = (todoId: string) => {
    playPencilStrike(settings.soundEnabled, settings.hapticsEnabled);
    commitChange((prev) => ({
      ...prev,
      todos: prev.todos.map((t) => (t.id === todoId ? { ...t, done: !t.done } : t)),
    }));
  };

  const handleEditTodoText = (todoId: string, text: string) => {
    commitChange(
      (prev) => ({
        ...prev,
        todos: prev.todos.map((t) => (t.id === todoId ? { ...t, text } : t)),
      }),
      false
    );
  };

  const handleAddTodoItem = () => {
    const clean = newTodoText.trim();
    if (!clean) return;
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    const item: TodoItem = { id: makeSubId('td'), text: clean, done: false };
    commitChange((prev) => ({
      ...prev,
      todos: [...prev.todos, item],
    }));
    setNewTodoText('');
  };

  const handleMoveTodo = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= note.todos.length) return;
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    commitChange((prev) => {
      const next = [...prev.todos];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return { ...prev, todos: next };
    });
  };

  const handleDeleteTodoItem = (todoId: string) => {
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    commitChange((prev) => ({
      ...prev,
      todos: prev.todos.filter((t) => t.id !== todoId),
    }));
  };

  // Voice playback for original audio (F01 / F05)
  const handlePlayOriginalAudio = async () => {
    if (isPlayingAudio) {
      audioElRef.current?.pause();
      setIsPlayingAudio(false);
      return;
    }
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    if (note.audioId) {
      const blob = await getAudioBlob(note.audioId);
      if (blob) {
        if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        const audio = new Audio(url);
        audioElRef.current = audio;
        setIsPlayingAudio(true);
        audio.onended = () => setIsPlayingAudio(false);
        audio.play().catch(() => setIsPlayingAudio(false));
        return;
      }
    }
    // Graceful simulated playback for sample notes without real audio blob
    setIsPlayingAudio(true);
    window.setTimeout(() => setIsPlayingAudio(false), 1800);
  };

  // Voice appendix recording (F05: hold to append new spoken paragraph)
  const handleStartAppendixRecord = async () => {
    if (isAppendingVoice || isTranscribingAppendix) return;
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    const engine = new VoiceCaptureEngine();
    voiceEngineRef.current = engine;
    setIsAppendingVoice(true);
    setLiveAppendixText('');
    setVoiceLevel(0.18);
    await engine.start({
      onTranscript: (text) => setLiveAppendixText(text),
      onLevel: (lv) => setVoiceLevel(lv),
    });
  };

  const handleStopAppendixRecord = async () => {
    if (!isAppendingVoice || !voiceEngineRef.current) return;
    setIsAppendingVoice(false);
    setVoiceLevel(0);
    const session = await voiceEngineRef.current.stop();
    voiceEngineRef.current = null;

    let appendedText = session.transcript.trim();
    let audioId: string | undefined;

    if (session.audioBlob && session.audioBlob.size > 0) {
      audioId = makeSubId('app_aud');
      await saveAudioBlob(audioId, session.audioBlob);

      if (settings.voiceEngine !== 'local') {
        setIsTranscribingAppendix(true);
        const cloud = await transcribeAudioCloud({
          audioBlob: session.audioBlob,
          mimeType: session.mimeType,
          durationSec: session.durationSec,
          preferredEngine: settings.voiceEngine,
          passcode: settings.accessPasscode,
          apiBaseUrl: settings.cloudApiBaseUrl,
        });
        setIsTranscribingAppendix(false);
        if (cloud.ok && cloud.transcript.trim()) {
          appendedText = cloud.transcript.trim();
        }
      }
    }

    setLiveAppendixText('');
    if (!appendedText) {
      showToast('未听清追记内容，可再试一次');
      return;
    }

    playSlipPop(1, settings.soundEnabled, settings.hapticsEnabled);
    commitChange((prev) => {
      const nextAppendices = [
        ...(prev.appendices ?? []),
        {
          id: makeSubId('app'),
          audioId,
          durationSec: session.durationSec,
          transcript: appendedText,
          createdAt: Date.now(),
        },
      ];
      if (prev.category === 'todo') {
        return {
          ...prev,
          content: prev.content ? `${prev.content}\n${appendedText}` : appendedText,
          todos: [...prev.todos, { id: makeSubId('td'), text: appendedText, done: false }],
          appendices: nextAppendices,
        };
      }
      return {
        ...prev,
        content: prev.content ? `${prev.content}\n${appendedText}` : appendedText,
        appendices: nextAppendices,
      };
    });
    showToast('已追记到末尾');
  };

  // Restrained AI polish preview & adopt (F06)
  const handleRequestPolish = async (action: PolishAction) => {
    if (polishLoading) return;
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    setPolishLoading(action);
    const preview = await requestNotePolish(action, note, settings);
    setPolishLoading(null);
    setPolishPreview(preview);
  };

  const handleAdoptPolish = () => {
    if (!polishPreview) return;
    playSlipPop(1, settings.soundEnabled, settings.hapticsEnabled);
    commitChange((prev) => {
      if (polishPreview.action === 'condense' && polishPreview.content) {
        return {
          ...prev,
          content: polishPreview.content,
          polishedBy: polishPreview.source === 'cloud' ? 'ai' : prev.polishedBy,
          // Reset sentence index styling since sentence boundaries changed
          highlights: undefined,
          boldSentences: undefined,
        };
      }
      if (polishPreview.action === 'title' && polishPreview.title) {
        return {
          ...prev,
          title: polishPreview.title,
          polishedBy: polishPreview.source === 'cloud' ? 'ai' : prev.polishedBy,
        };
      }
      if (polishPreview.action === 'steps' && polishPreview.todos && polishPreview.todos.length > 0) {
        return {
          ...prev,
          category: 'todo',
          todos: polishPreview.todos.map((text) => ({ id: makeSubId('td'), text, done: false })),
          polishedBy: polishPreview.source === 'cloud' ? 'ai' : prev.polishedBy,
        };
      }
      return prev;
    });
    setPolishPreview(null);
    showToast('已落纸，可点右上 ↶ 撤回');
  };

  // Time & Tag actions (F09)
  const handleQuickDue = (preset: '5min' | 'tonight' | 'tomorrow' | 'none') => {
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    if (preset === 'none') {
      commitChange((prev) => ({ ...prev, dueLabel: undefined, dueAt: undefined, remindedAt: undefined }));
      return;
    }
    if (preset === 'tonight') {
      const d = new Date();
      d.setHours(20, 0, 0, 0);
      if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
      commitChange((prev) => ({
        ...prev,
        category: prev.category === 'memo' ? 'todo' : prev.category,
        dueLabel: '今晚 20:00',
        dueAt: d.getTime(),
        remindedAt: undefined,
      }));
      return;
    }
    const resolved = resolvePresetDue(preset === '5min' ? '5min' : 'tomorrow');
    commitChange((prev) => ({
      ...prev,
      category: prev.category === 'memo' ? 'todo' : prev.category,
      dueLabel: resolved.dueLabel,
      dueAt: resolved.dueAt,
      remindedAt: undefined,
    }));
  };

  const handleExactDatetimeChange = (value: string) => {
    if (!value) return;
    const ts = new Date(value).getTime();
    if (Number.isNaN(ts)) return;
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    commitChange((prev) => ({
      ...prev,
      category: prev.category === 'memo' ? 'todo' : prev.category,
      dueAt: ts,
      dueLabel: formatReadableDue(ts),
      remindedAt: undefined,
    }));
  };

  const handleToggleTag = (tag: string) => {
    const clean = tag.trim().replace(/^#+/, '');
    if (!clean) return;
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    commitChange((prev) => {
      const curr = prev.tags ?? [];
      const exists = curr.includes(clean);
      const next = exists ? curr.filter((t) => t !== clean) : [...curr, clean].slice(0, 6);
      return { ...prev, tags: next.length > 0 ? next : undefined };
    });
  };

  const handleAddCustomTag = () => {
    const clean = newTagText.trim().replace(/^#+/, '');
    if (!clean) return;
    if (!(note.tags ?? []).includes(clean)) {
      handleToggleTag(clean);
    }
    setNewTagText('');
  };

  // Copy plain text from ⋯ menu (F10)
  const handleCopyPlainText = async () => {
    const parts: string[] = [];
    if (note.title?.trim()) parts.push(note.title.trim());
    if (note.category === 'todo' && note.todos.length > 0) {
      parts.push(note.todos.map((t) => `${t.done ? '☑' : '☐'} ${t.text}`).join('\n'));
    } else if (note.content.trim()) {
      parts.push(note.content.trim());
    }
    if (note.tags && note.tags.length > 0) {
      parts.push(note.tags.map((t) => `#${t}`).join(' '));
    }
    const text = parts.join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore clipboard permission errors in sandboxed iframes
    }
    setMoreMenuOpen(false);
    showToast('已复制纯文本');
  };

  const toggleDrawer = (drawer: Exclude<DeskDrawer, null>) => {
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    setCoverPickerOpen(false);
    setMoreMenuOpen(false);
    setPalettePopoverOpen(false);
    setActiveDrawer((curr) => (curr === drawer ? null : drawer));
  };

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 85 || info.velocity.y > 480) {
      onClose();
    }
  };

  const orderedLightboxUrls = useMemo(
    () => (note.photoIds ?? []).map((id) => bodyPhotoUrls[id]).filter((u): u is string => Boolean(u)),
    [note.photoIds, bodyPhotoUrls]
  );

  const activeCrayonMeta = getCrayonMeta(activeCrayon);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-50 flex items-end justify-center"
      style={{ backgroundColor: palette.backdrop }}
      onClick={onClose}
    >
      {/* 92% Height Tactile Cotton-Paper Sheet (strictly inherits active main stage skin!) */}
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 360, damping: 34, mass: 0.85 }}
        drag="y"
        dragControls={dragControls}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.4 }}
        onDragEnd={handleDragEnd}
        dragListener={false}
        onClick={(e) => {
          e.stopPropagation();
          if (moreMenuOpen) setMoreMenuOpen(false);
        }}
        data-testid="note-editor-sheet"
        className="relative w-full max-w-[460px] h-[92dvh] rounded-t-[26px] flex flex-col overflow-hidden shadow-[0_-18px_46px_-14px_rgba(20,20,19,0.34)] border-t"
        style={{
          backgroundColor: palette.paperBg,
          color: palette.ink,
          borderColor: palette.cardBorder,
        }}
      >
        {/* Pull Handle Bar (tap or drag down to tuck back into paper box) */}
        <div
          onPointerDown={(e) => dragControls.start(e)}
          onClick={onClose}
          className="pt-2.5 pb-1.5 flex justify-center shrink-0 cursor-grab active:cursor-grabbing select-none touch-none"
          title="下拉或轻点收起回纸盒"
        >
          <span
            className="w-9 h-[4px] rounded-full"
            style={{ backgroundColor: palette.handleBg }}
          />
        </div>

        {/* Top Editorial Bar: Tri-State U03 Dry-Brush Switcher + Undo + ⋯ More Menu */}
        <div
          className="px-5 pt-1 pb-2.5 flex items-center justify-between gap-2 shrink-0 border-b relative"
          style={{ borderColor: palette.divider }}
        >
          <div className="inline-flex items-center gap-5 select-none">
            {CATEGORY_TABS.map((cat) => {
              const active = note.category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  data-testid={`editor-cat-${cat.id}`}
                  onClick={() => handleCategorySwitch(cat.id)}
                  className="relative pb-[7px] pt-[1px] font-editorial text-[14.5px] tracking-[0.02em] leading-none cursor-pointer transition-opacity whitespace-nowrap"
                  style={{
                    color: active ? palette.ink : palette.muted,
                    fontWeight: active ? 600 : 400,
                    opacity: active ? 1 : 0.72,
                  }}
                >
                  {cat.label}
                  {active && (
                    <motion.span
                      layoutId="editor-cat-brush"
                      transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.72 }}
                      className="pointer-events-none absolute -left-[3px] -right-[3px] bottom-0 h-[6px]"
                    >
                      <DryBrushStroke color={cat.stroke} />
                    </motion.span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="editor-undo-btn"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              aria-label="撤回上一步"
              title="撤回上一步"
              className="w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer transition-opacity disabled:opacity-30"
              style={{
                backgroundColor: palette.pillBg,
                borderColor: palette.pillBorder,
                color: palette.ink,
              }}
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              data-testid="editor-more-btn"
              onClick={(e) => {
                e.stopPropagation();
                playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                setConfirmDeleteArmed(false);
                setMoreMenuOpen((v) => !v);
              }}
              aria-label="更多操作"
              className="w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer transition-colors"
              style={{
                backgroundColor: moreMenuOpen ? palette.primaryBtnBg : palette.pillBg,
                borderColor: moreMenuOpen ? palette.primaryBtnBg : palette.pillBorder,
                color: moreMenuOpen ? palette.primaryBtnText : palette.ink,
              }}
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>

          {/* F10: Top-Right ⋯ Menu (首项即为「修改封面图」+ 棉纸明信片 + 日历 + 复制 + 防误删收纳) */}
          <AnimatePresence>
            {moreMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.96 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                onClick={(e) => e.stopPropagation()}
                data-testid="editor-more-menu"
                className="absolute right-5 top-[46px] z-30 w-[184px] rounded-[18px] py-1.5 border shadow-[0_18px_38px_-14px_rgba(20,20,19,0.28)]"
                style={{
                  backgroundColor: palette.cardBg,
                  borderColor: palette.cardBorder,
                  color: palette.ink,
                }}
              >
                <button
                  type="button"
                  data-testid="menu-change-cover"
                  onClick={() => {
                    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                    setMoreMenuOpen(false);
                    setActiveDrawer(null);
                    setCoverPickerOpen(true);
                  }}
                  className="w-full px-3.5 py-2.5 text-left text-[12.5px] flex items-center gap-2.5 cursor-pointer hover:opacity-80"
                >
                  <ImageIcon className="w-3.5 h-3.5 opacity-70" />
                  <span>修改封面图</span>
                </button>

                <button
                  type="button"
                  data-testid="menu-export-postcard"
                  onClick={() => {
                    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                    setMoreMenuOpen(false);
                    setPostcardOpen(true);
                  }}
                  className="w-full px-3.5 py-2.5 text-left text-[12.5px] flex items-center gap-2.5 cursor-pointer hover:opacity-80"
                >
                  <Frame className="w-3.5 h-3.5 opacity-70" />
                  <span>存为棉纸明信片</span>
                </button>

                <button
                  type="button"
                  data-testid="menu-export-ics"
                  onClick={() => {
                    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                    downloadNoteIcs(note);
                    setMoreMenuOpen(false);
                    showToast('已导出日历 .ics 文件');
                  }}
                  className="w-full px-3.5 py-2.5 text-left text-[12.5px] flex items-center gap-2.5 cursor-pointer hover:opacity-80"
                >
                  <CalendarPlus className="w-3.5 h-3.5 opacity-70" />
                  <span>加入 iPhone 日历</span>
                </button>

                <button
                  type="button"
                  data-testid="menu-copy-text"
                  onClick={handleCopyPlainText}
                  className="w-full px-3.5 py-2.5 text-left text-[12.5px] flex items-center gap-2.5 cursor-pointer hover:opacity-80"
                >
                  <Copy className="w-3.5 h-3.5 opacity-70" />
                  <span>复制纯文本</span>
                </button>

                <div className="my-1 border-t" style={{ borderColor: palette.divider }} />

                <button
                  type="button"
                  data-testid="menu-delete-note"
                  onClick={() => {
                    if (!confirmDeleteArmed) {
                      playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                      setConfirmDeleteArmed(true);
                      return;
                    }
                    playPencilStrike(settings.soundEnabled, settings.hapticsEnabled);
                    onDeleteNote(note.id);
                    onClose();
                  }}
                  className="w-full px-3.5 py-2.5 text-left text-[12.5px] font-medium flex items-center gap-2.5 cursor-pointer hover:opacity-85"
                  style={{ color: palette.dangerText }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{confirmDeleteArmed ? '再次轻点确认删除' : '删除这张纸笺'}</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Floating Subtle Feedback Toast */}
        <AnimatePresence>
          {toastMsg && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="pointer-events-none absolute top-[62px] left-1/2 -translate-x-1/2 z-30 px-3.5 py-1 rounded-full text-[11px] font-medium shadow-md whitespace-nowrap"
              style={{
                backgroundColor: palette.primaryBtnBg,
                color: palette.primaryBtnText,
              }}
            >
              {toastMsg}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Scrollable Editorial Paper Canvas */}
        <div className="flex-1 overflow-y-auto px-5 pt-3.5 pb-6 space-y-3.5">
          {/* N05 Magazine Narrow Cover Area (F01 photo / F02 5-color preset / F03 folded empty / F04 22px collapsed ribbon) */}
          {note.cover ? (
            note.coverCollapsed ? (
              <div
                data-testid="cover-collapsed-ribbon"
                className="relative h-[24px] rounded-full overflow-hidden flex items-center justify-between px-3 text-[10.5px] text-[#FAF9F5] select-none"
                style={
                  note.cover.type === 'preset'
                    ? {
                        backgroundColor: getCoverPresetMeta(note.cover.presetId).hex,
                        backgroundImage: `radial-gradient(${getCoverPresetMeta(note.cover.presetId).dotHex} 1px, transparent 1px)`,
                        backgroundSize: '10px 10px',
                      }
                    : {
                        backgroundColor: '#2B2825',
                        backgroundImage: coverPhotoUrl
                          ? `linear-gradient(90deg, rgba(20,20,19,0.68), rgba(20,20,19,0.34), rgba(20,20,19,0.64)), url(${coverPhotoUrl})`
                          : undefined,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                      }
                }
              >
                <span className="opacity-92 tracking-[0.02em]">封面已折起</span>
                <button
                  type="button"
                  data-testid="cover-expand-btn"
                  onClick={() => {
                    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                    commitChange((prev) => ({ ...prev, coverCollapsed: false }), false);
                  }}
                  className="inline-flex items-center gap-0.5 font-medium cursor-pointer hover:opacity-100 opacity-90"
                >
                  <span>展开</span>
                  <ChevronDown className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <div
                data-testid="cover-expanded-banner"
                className="relative w-full h-[88px] rounded-[16px] overflow-hidden select-none border"
                style={{
                  borderColor: palette.cardBorder,
                  ...(note.cover.type === 'preset'
                    ? {
                        backgroundColor: getCoverPresetMeta(note.cover.presetId).hex,
                        backgroundImage: `radial-gradient(${getCoverPresetMeta(note.cover.presetId).dotHex} 1.1px, transparent 1.1px)`,
                        backgroundSize: '14px 14px',
                      }
                    : { backgroundColor: palette.subtleBg }),
                }}
              >
                {note.cover.type === 'photo' && coverPhotoUrl && (
                  <img
                    src={coverPhotoUrl}
                    alt="杂志封面"
                    className="w-full h-full object-cover"
                  />
                )}
                <div className="absolute right-2.5 bottom-2 flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="cover-change-inline-btn"
                    onClick={() => {
                      playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                      setActiveDrawer(null);
                      setCoverPickerOpen((v) => !v);
                    }}
                    className="px-2.5 py-1 rounded-full text-[10.5px] font-medium bg-[#181715]/55 backdrop-blur-sm text-[#FAF9F5] cursor-pointer hover:bg-[#181715]/75 transition-colors"
                  >
                    换封面
                  </button>
                  <button
                    type="button"
                    data-testid="cover-collapse-btn"
                    onClick={() => {
                      playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                      commitChange((prev) => ({ ...prev, coverCollapsed: true }), false);
                    }}
                    className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-full text-[10.5px] font-medium bg-[#181715]/55 backdrop-blur-sm text-[#FAF9F5] cursor-pointer hover:bg-[#181715]/75 transition-colors"
                  >
                    <span>收起</span>
                    <ChevronUp className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )
          ) : (
            <button
              type="button"
              data-testid="cover-add-subtle-btn"
              onClick={() => {
                playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                setActiveDrawer(null);
                setCoverPickerOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 text-[11.5px] cursor-pointer opacity-60 hover:opacity-100 transition-opacity"
              style={{ color: palette.muted }}
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>添加封面</span>
            </button>
          )}

          {/* Editorial Serif Title Input (F01–F12 universal) */}
          <input
            type="text"
            value={note.title ?? ''}
            onChange={(e) => commitChange((prev) => ({ ...prev, title: e.target.value || undefined }), false)}
            placeholder="加个短标题…"
            data-testid="editor-title-input"
            className="w-full bg-transparent border-0 outline-none font-editorial text-[21px] font-semibold leading-[1.32] tracking-[-0.01em] placeholder:opacity-35"
            style={{ color: palette.ink }}
          />

          {/* Compact Due Time + Manual #Tags Row */}
          {(note.dueLabel || (note.tags && note.tags.length > 0)) && (
            <div className="flex flex-wrap items-center gap-1.5 -mt-1">
              {note.dueLabel && (
                <button
                  type="button"
                  onClick={() => toggleDrawer('time')}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: palette.isDark ? 'rgba(217, 119, 87, 0.22)' : 'rgba(217, 119, 87, 0.14)',
                    color: palette.isDark ? '#F3B49E' : '#A94B2B',
                  }}
                >
                  <Clock className="w-3 h-3" />
                  <span>{note.dueLabel}</span>
                </button>
              )}
              {(note.tags ?? []).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleDrawer('time')}
                  className="px-2.5 py-0.5 rounded-full text-[11px] border cursor-pointer"
                  style={{
                    backgroundColor: palette.pillBg,
                    borderColor: palette.pillBorder,
                    color: palette.muted,
                  }}
                >
                  # {tag}
                </button>
              ))}
            </div>
          )}

          {/* F05 Collapsible Raw Voice Transcript Card */}
          <AnimatePresence initial={false}>
            {showRawTranscript && (note.rawTranscript || note.audioDurationSec) && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="overflow-hidden"
              >
                <div
                  className="rounded-[14px] p-3 border text-[12px] space-y-1.5"
                  style={{
                    backgroundColor: palette.cardBg,
                    borderColor: palette.cardBorder,
                    color: palette.muted,
                  }}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <button
                      type="button"
                      onClick={handlePlayOriginalAudio}
                      className="inline-flex items-center gap-1.5 font-medium cursor-pointer"
                      style={{ color: palette.ink }}
                    >
                      {isPlayingAudio ? <Pause className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
                      <span>{formatDuration(note.audioDurationSec)} 原始语音逐字稿</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRawTranscript(false)}
                      className="inline-flex items-center gap-0.5 cursor-pointer hover:opacity-100 opacity-75"
                    >
                      <span>收起</span>
                      <ChevronUp className="w-3 h-3" />
                    </button>
                  </div>
                  <p className="leading-[1.6] italic">
                    “{note.rawTranscript || note.content}”
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* F06 Restrained AI Polish Preview Card (Compares before adopting — never auto-overwrites!) */}
          <AnimatePresence>
            {(polishLoading || polishPreview) && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                data-testid="ai-polish-preview-card"
                className="rounded-[16px] p-3.5 border space-y-2.5"
                style={{
                  backgroundColor: palette.cardBg,
                  borderColor: palette.cardBorder,
                }}
              >
                <div className="flex items-center justify-between text-[11px] font-medium" style={{ color: '#C15F3C' }}>
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    {polishLoading
                      ? '正在克制轻修，保留你的原意…'
                      : `精修预览（尚未覆盖原文 · ${polishPreview?.modelLabel}）`}
                  </span>
                </div>

                {polishLoading ? (
                  <div className="flex items-center gap-2 py-2 text-[12px]" style={{ color: palette.muted }}>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>正在推敲字句…</span>
                  </div>
                ) : polishPreview ? (
                  <>
                    {polishPreview.content && (
                      <p className="text-[14px] leading-[1.68]" style={{ color: palette.ink }}>
                        {polishPreview.content}
                      </p>
                    )}
                    {polishPreview.title && (
                      <p className="font-editorial text-[18px] font-semibold" style={{ color: palette.ink }}>
                        {polishPreview.title}
                      </p>
                    )}
                    {polishPreview.todos && (
                      <ul className="space-y-1.5 text-[13.5px]" style={{ color: palette.ink }}>
                        {polishPreview.todos.map((t, i) => (
                          <li key={i} className="flex items-center gap-2">
                            <span
                              className="w-3.5 h-3.5 rounded-[4px] border shrink-0"
                              style={{ borderColor: palette.muted }}
                            />
                            <span>{t}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {polishPreview.note && (
                      <p className="text-[10.5px]" style={{ color: palette.muted }}>
                        {polishPreview.note}
                      </p>
                    )}
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        data-testid="polish-discard-btn"
                        onClick={() => setPolishPreview(null)}
                        className="px-3 py-1.5 rounded-full text-[11.5px] cursor-pointer"
                        style={{
                          backgroundColor: palette.subtleBg,
                          color: palette.muted,
                        }}
                      >
                        放弃
                      </button>
                      <button
                        type="button"
                        data-testid="polish-adopt-btn"
                        onClick={handleAdoptPolish}
                        className="px-3.5 py-1.5 rounded-full text-[11.5px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: palette.primaryBtnBg,
                          color: palette.primaryBtnText,
                        }}
                      >
                        采用落纸
                      </button>
                    </div>
                  </>
                ) : null}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Main Body Area: Todo Checklist OR Editorial Text (with Seamless Sentence Brush Mode!) */}
          {note.category === 'todo' ? (
            <div className="space-y-2 pt-0.5">
              {activeDrawer === 'brush' && (
                <p className="text-[11px] mb-1" style={{ color: palette.muted }}>
                  轻点任意一条待办，立即施加「{brushMode === 'bold' ? '加粗' : brushMode === 'eraser' ? '擦除' : `${activeCrayonMeta.name}高光`}」
                </p>
              )}

              {note.todos.map((td, idx) => {
                const wash = td.highlight ? getCrayonWash(td.highlight, palette.isDark) : undefined;
                return (
                  <div
                    key={td.id}
                    data-testid={`editor-todo-row-${idx}`}
                    onClick={() => {
                      if (activeDrawer === 'brush') handleTapTodoRow(td.id);
                    }}
                    className={`flex items-center gap-2.5 px-2.5 py-2 rounded-[11px] transition-colors ${
                      activeDrawer === 'brush' ? 'cursor-pointer' : ''
                    }`}
                    style={{ backgroundColor: wash ?? 'transparent' }}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleTodoItem(td.id);
                      }}
                      aria-label={td.done ? '取消完成' : '标记完成'}
                      className="w-[18px] h-[18px] rounded-[5px] flex items-center justify-center text-[10px] shrink-0 cursor-pointer transition-colors"
                      style={{
                        backgroundColor: td.done ? palette.todoCheckBg : 'transparent',
                        color: td.done ? palette.todoCheckText : palette.ink,
                        border: td.done ? 'none' : `1.5px solid ${palette.muted}`,
                      }}
                    >
                      {td.done ? <Check className="w-3 h-3 stroke-[2.8]" /> : null}
                    </button>

                    {activeDrawer === 'brush' ? (
                      <span
                        className="relative flex-1 text-[14.5px] leading-snug select-none"
                        style={{
                          color: td.done ? palette.muted : palette.ink,
                          fontWeight: td.bold ? 700 : 400,
                        }}
                      >
                        {td.text}
                        <DryBrushStrike active={td.done} />
                      </span>
                    ) : (
                      <div className="relative flex-1 min-w-0">
                        <input
                          type="text"
                          value={td.text}
                          onChange={(e) => handleEditTodoText(td.id, e.target.value)}
                          className={`w-full bg-transparent border-0 outline-none text-[14.5px] leading-snug ${
                            td.done ? 'line-through opacity-55' : ''
                          }`}
                          style={{
                            color: td.done ? palette.muted : palette.ink,
                            fontWeight: td.bold ? 700 : 400,
                          }}
                        />
                      </div>
                    )}

                    {/* Compact reorder / remove controls */}
                    {activeDrawer !== 'brush' && (
                      <div className="flex items-center gap-0.5 shrink-0 opacity-45 hover:opacity-100 transition-opacity">
                        {idx > 0 && (
                          <button
                            type="button"
                            aria-label="上移"
                            onClick={() => handleMoveTodo(idx, -1)}
                            className="p-1 cursor-pointer"
                            style={{ color: palette.muted }}
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                        )}
                        {idx < note.todos.length - 1 && (
                          <button
                            type="button"
                            aria-label="下移"
                            onClick={() => handleMoveTodo(idx, 1)}
                            className="p-1 cursor-pointer"
                            style={{ color: palette.muted }}
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label="删除步骤"
                          onClick={() => handleDeleteTodoItem(td.id)}
                          className="p-1 cursor-pointer"
                          style={{ color: palette.muted }}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Add new todo step input */}
              <div className="flex items-center gap-2 px-2.5 pt-1">
                <Plus className="w-3.5 h-3.5 shrink-0 opacity-55" style={{ color: palette.muted }} />
                <input
                  type="text"
                  value={newTodoText}
                  onChange={(e) => setNewTodoText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTodoItem();
                    }
                  }}
                  placeholder="新增一步待办…"
                  data-testid="editor-add-todo-input"
                  className="flex-1 bg-transparent border-0 outline-none text-[13.5px] placeholder:opacity-55"
                  style={{ color: palette.ink }}
                />
                {newTodoText.trim() && (
                  <button
                    type="button"
                    onClick={handleAddTodoItem}
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-medium cursor-pointer"
                    style={{
                      backgroundColor: palette.primaryBtnBg,
                      color: palette.primaryBtnText,
                    }}
                  >
                    添加
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {activeDrawer === 'brush' ? (
                <div className="space-y-2">
                  <p className="text-[11px]" style={{ color: palette.muted }}>
                    轻点任意一句即可刷上「{brushMode === 'bold' ? '重墨加粗' : brushMode === 'eraser' ? '擦除笔触' : `${activeCrayonMeta.name}蜡笔`}」（支持加粗与高光叠加）
                  </p>
                  <div
                    data-testid="brush-sentence-canvas"
                    className="text-[15px] leading-[1.85] whitespace-pre-wrap select-none"
                  >
                    {sentences.map((seg, idx) => {
                      if (/^\n+$/.test(seg)) {
                        return <React.Fragment key={idx}>{seg}</React.Fragment>;
                      }
                      const isBold = boldSet.has(idx);
                      const hlColor = note.highlights?.[idx];
                      const wash = hlColor ? getCrayonWash(hlColor, palette.isDark) : undefined;
                      return (
                        <span
                          key={idx}
                          data-testid={`brush-sentence-${idx}`}
                          onClick={() => handleTapSentence(idx)}
                          className="cursor-pointer rounded-[6px] px-[3px] py-[1px] transition-colors"
                          style={{
                            backgroundColor: wash,
                            fontWeight: isBold ? 700 : 400,
                            color: palette.ink,
                          }}
                        >
                          {seg}
                        </span>
                      );
                    })}
                  </div>
                </div>
              ) : hasRichFormatting && !isBodyEditing ? (
                /* Show rendered rich bold + 7-color crayon washes at rest; tap anywhere to edit text! */
                <div
                  data-testid="editor-rich-body-display"
                  onClick={() => {
                    setIsBodyEditing(true);
                    window.setTimeout(() => textareaRef.current?.focus(), 20);
                  }}
                  className={`text-[15px] leading-[1.82] whitespace-pre-wrap cursor-text ${
                    polishPreview?.action === 'condense' ? 'line-through opacity-45' : ''
                  }`}
                >
                  {sentences.map((seg, idx) => {
                    if (/^\n+$/.test(seg)) return <React.Fragment key={idx}>{seg}</React.Fragment>;
                    const isBold = boldSet.has(idx);
                    const hlColor = note.highlights?.[idx];
                    const wash = hlColor ? getCrayonWash(hlColor, palette.isDark) : undefined;
                    return (
                      <span
                        key={idx}
                        className="rounded-[5px] px-[2px] py-[1px]"
                        style={{
                          backgroundColor: wash,
                          fontWeight: isBold ? 700 : 400,
                          color: palette.ink,
                        }}
                      >
                        {seg}
                      </span>
                    );
                  })}
                </div>
              ) : (
                <textarea
                  ref={textareaRef}
                  value={note.content}
                  onFocus={() => setIsBodyEditing(true)}
                  onBlur={() => setIsBodyEditing(false)}
                  onChange={(e) => commitChange((prev) => ({ ...prev, content: e.target.value }), false)}
                  placeholder="在这里把念头写透、划重点，或随时按底部话筒追记一句…"
                  data-testid="editor-body-textarea"
                  rows={4}
                  className={`w-full resize-none bg-transparent border-0 outline-none text-[15px] leading-[1.82] placeholder:opacity-40 ${
                    polishPreview?.action === 'condense' ? 'line-through opacity-45' : ''
                  }`}
                  style={{ color: palette.ink }}
                />
              )}
            </div>
          )}

          {/* F05 Live Voice Appendix Indicator while holding record button */}
          <AnimatePresence>
            {(isAppendingVoice || isTranscribingAppendix) && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="pl-3 border-l-2 space-y-0.5 text-[13.5px]"
                style={{ borderColor: '#D97757', color: palette.muted }}
              >
                <div className="text-[11px] font-medium" style={{ color: '#D97757' }}>
                  {isTranscribingAppendix ? '正在经云端转写追记…' : '正在听清追记…'}
                </div>
                <p style={{ color: palette.ink }}>
                  {liveAppendixText || '直接说你想补充的话，松手自动接在末尾…'}
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          {/* F01 / F02 / F08 Inline Editorial Photos (1 full-width, 2 side-by-side, 3 feature + 2) */}
          {note.photoIds && note.photoIds.length > 0 && (
            <div
              data-testid="editor-inline-photos"
              className={
                note.photoIds.length === 1
                  ? 'space-y-2'
                  : 'grid grid-cols-2 gap-2.5'
              }
            >
              {note.photoIds.map((pid, idx) => {
                const url = bodyPhotoUrls[pid];
                const spanFull = note.photoIds!.length === 1 || (note.photoIds!.length === 3 && idx === 0);
                const heightCls =
                  note.photoIds!.length === 1
                    ? 'h-[186px]'
                    : note.photoIds!.length === 2
                      ? 'h-[146px]'
                      : idx === 0
                        ? 'h-[160px]'
                        : 'h-[118px]';
                return (
                  <div
                    key={pid}
                    className={`relative rounded-[14px] overflow-hidden border group ${
                      spanFull ? 'col-span-2' : ''
                    } ${heightCls}`}
                    style={{
                      backgroundColor: palette.subtleBg,
                      borderColor: palette.cardBorder,
                    }}
                  >
                    {url ? (
                      <img
                        src={url}
                        alt={`正文插图 ${idx + 1}`}
                        onClick={() => {
                          const lbIdx = orderedLightboxUrls.indexOf(url);
                          setLightboxIndex(lbIdx >= 0 ? lbIdx : 0);
                        }}
                        className="w-full h-full object-cover cursor-zoom-in transition-transform duration-300 group-hover:scale-[1.015]"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[11px]" style={{ color: palette.muted }}>
                        加载插图…
                      </div>
                    )}
                    <button
                      type="button"
                      aria-label="移除这张插图"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveBodyPhoto(pid);
                      }}
                      className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[#181715]/60 text-[#FAF9F5] flex items-center justify-center cursor-pointer hover:bg-[#181715]/85 transition-colors"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* F01 Original Audio Waveform Strip */}
          {note.audioDurationSec && (
            <div
              className="rounded-full px-3.5 py-2 border flex items-center justify-between gap-3"
              style={{
                backgroundColor: palette.cardBg,
                borderColor: palette.cardBorder,
              }}
            >
              <button
                type="button"
                onClick={handlePlayOriginalAudio}
                className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-0"
              >
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: isPlayingAudio ? '#D97757' : palette.subtleBg,
                    color: isPlayingAudio ? '#FAF9F5' : palette.ink,
                  }}
                >
                  {isPlayingAudio ? <Pause className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current ml-0.5" />}
                </span>
                {/* Minimal hand-drawn vertical waveform bars */}
                <div className="flex items-center gap-[3px] h-4">
                  {[5, 11, 8, 14, 9, 13, 6, 10, 7, 12, 5, 8].map((h, i) => (
                    <span
                      key={i}
                      className="w-[2px] rounded-full transition-all duration-200"
                      style={{
                        height: `${isPlayingAudio ? Math.max(4, ((h + i * 3) % 14) + 3) : h}px`,
                        backgroundColor: isPlayingAudio ? '#D97757' : palette.muted,
                        opacity: isPlayingAudio ? 0.9 : 0.45,
                      }}
                    />
                  ))}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setShowRawTranscript((v) => !v)}
                className="text-[11px] tabular-nums shrink-0 cursor-pointer hover:opacity-100 opacity-75"
                style={{ color: palette.muted }}
              >
                {formatDuration(note.audioDurationSec)} · {showRawTranscript ? '收起原话' : '看原话'}
              </button>
            </div>
          )}

          {/* F02 Dedicated Non-Overlapping Closing Quote ” for Idea Mode */}
          {note.category === 'idea' && (
            <div
              aria-hidden="true"
              className="pointer-events-none select-none flex justify-end items-end h-[22px] pt-1 pr-0.5"
            >
              <span
                className="font-editorial text-[56px] leading-[0.45] translate-y-[12px]"
                style={{ color: palette.quoteWatermark }}
              >
                ”
              </span>
            </div>
          )}
        </div>

        {/* ==================== DYNAMIC FLOATING DRAWER PANEL (F04–F09) ==================== */}
        <AnimatePresence mode="wait">
          {coverPickerOpen && (
            <CoverPickerSheet
              key="cover-picker"
              cover={note.cover}
              palette={palette}
              onSelectPreset={handleSelectCoverPreset}
              onPickPhotoFile={handlePickCoverPhoto}
              onRemoveCover={handleRemoveCover}
              onClose={() => setCoverPickerOpen(false)}
            />
          )}

          {/* F05: 续录追记抽屉 */}
          {!coverPickerOpen && activeDrawer === 'record' && (
            <motion.div
              key="drawer-record"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.18 }}
              data-testid="drawer-record"
              className="mx-3.5 mb-2 rounded-[20px] px-4 py-3 border flex items-center justify-between gap-3"
              style={{
                backgroundColor: palette.cardBg,
                borderColor: palette.cardBorder,
              }}
            >
              <div className="min-w-0">
                <div className="text-[13px] font-semibold">
                  {isAppendingVoice ? '正在录追记，松手落纸…' : '按住续录一段追记'}
                </div>
                <div className="text-[11px] mt-0.5" style={{ color: palette.muted }}>
                  松手经云端 Gemini 转写并接在末尾
                </div>
                {note.rawTranscript && (
                  <button
                    type="button"
                    onClick={() => setShowRawTranscript((v) => !v)}
                    className="mt-1.5 text-[11px] underline underline-offset-4 cursor-pointer"
                    style={{ color: palette.accent }}
                  >
                    {showRawTranscript ? '隐藏原始逐字稿' : '展开核对原始逐字稿'}
                  </button>
                )}
              </div>

              <button
                type="button"
                onPointerDown={handleStartAppendixRecord}
                onPointerUp={handleStopAppendixRecord}
                onPointerCancel={handleStopAppendixRecord}
                aria-label="按住续录语音"
                className="relative w-12 h-12 rounded-full flex items-center justify-center shrink-0 cursor-pointer select-none touch-none transition-transform active:scale-95"
                style={{
                  backgroundColor: '#D97757',
                  color: '#FAF9F5',
                  boxShadow: isAppendingVoice
                    ? `0 0 0 ${6 + voiceLevel * 12}px rgba(217,119,87,0.24)`
                    : '0 0 0 5px rgba(217,119,87,0.16)',
                }}
              >
                <Mic className="w-5 h-5" />
              </button>
            </motion.div>
          )}

          {/* F06: 克制 AI 轻修抽屉 */}
          {!coverPickerOpen && activeDrawer === 'polish' && (
            <motion.div
              key="drawer-polish"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.18 }}
              data-testid="drawer-polish"
              className="mx-3.5 mb-2 rounded-[20px] p-3.5 border space-y-2.5"
              style={{
                backgroundColor: palette.cardBg,
                borderColor: palette.cardBorder,
              }}
            >
              <div className="text-[11px]" style={{ color: palette.muted }}>
                克制 AI 轻修 · 先预览对照，点「采用落纸」才改原文
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'condense', label: '凝练去口语' },
                    { id: 'steps', label: '拆成待办步骤' },
                    { id: 'title', label: '拟短标题' },
                  ] as const
                ).map((item) => {
                  const isActive = polishLoading === item.id || polishPreview?.action === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`polish-action-${item.id}`}
                      disabled={Boolean(polishLoading)}
                      onClick={() => handleRequestPolish(item.id)}
                      className="px-3.5 py-1.5 rounded-full text-[12px] font-medium border cursor-pointer transition-colors"
                      style={{
                        backgroundColor: isActive ? palette.primaryBtnBg : palette.pillBg,
                        borderColor: isActive ? palette.primaryBtnBg : palette.pillBorder,
                        color: isActive ? palette.primaryBtnText : palette.ink,
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* F07: 无框干笔「加粗」+ V3 单色豆 7 色折叠泡 + 擦除（绝对禁止黑方块 B！） */}
          {!coverPickerOpen && activeDrawer === 'brush' && (
            <motion.div
              key="drawer-brush"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.18 }}
              data-testid="drawer-brush"
              className="relative mx-3.5 mb-2 space-y-2"
            >
              {/* Popover: 7 Matte Mineral Earth Color Beans */}
              <AnimatePresence>
                {palettePopoverOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.96 }}
                    transition={{ duration: 0.16 }}
                    data-testid="crayon-7-popover"
                    className="rounded-full px-3.5 py-2.5 border flex items-center justify-between gap-2 shadow-[0_12px_28px_-12px_rgba(20,20,19,0.22)]"
                    style={{
                      backgroundColor: palette.cardBg,
                      borderColor: palette.cardBorder,
                    }}
                  >
                    {CRAYON_COLORS.map((c) => {
                      const selected = activeCrayon === c.id && brushMode === 'crayon';
                      return (
                        <button
                          key={c.id}
                          type="button"
                          data-testid={`crayon-dot-${c.id}`}
                          title={c.name}
                          aria-label={c.name}
                          onClick={() => {
                            playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                            setActiveCrayon(c.id);
                            setBrushMode('crayon');
                            setPalettePopoverOpen(false);
                          }}
                          className="w-[24px] h-[24px] rounded-full cursor-pointer transition-transform active:scale-90"
                          style={{
                            backgroundColor: c.swatch,
                            boxShadow: selected
                              ? `0 0 0 2px ${palette.cardBg}, 0 0 0 3.6px ${palette.ink}`
                              : 'inset 0 0 0 1px rgba(0,0,0,0.08)',
                          }}
                        />
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Main Compact Brush Rail */}
              <div
                className="rounded-[18px] px-4 py-2.5 border flex items-center justify-between gap-3"
                style={{
                  backgroundColor: palette.cardBg,
                  borderColor: palette.cardBorder,
                }}
              >
                <div className="flex items-center gap-4">
                  {/* Frameless Editorial Serif 「加粗」 + Hand-Drawn Charcoal Dry-Brush Stroke (ZERO ugly black B box!) */}
                  <button
                    type="button"
                    data-testid="brush-bold-btn"
                    onClick={() => {
                      playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                      setBrushMode('bold');
                      setPalettePopoverOpen(false);
                    }}
                    className="relative pb-[6px] pt-[1px] font-editorial text-[14px] leading-none cursor-pointer transition-opacity"
                    style={{
                      color: brushMode === 'bold' ? palette.ink : palette.muted,
                      fontWeight: brushMode === 'bold' ? 700 : 500,
                      opacity: brushMode === 'bold' ? 1 : 0.72,
                    }}
                  >
                    加粗
                    <span
                      className="pointer-events-none absolute -left-[2px] -right-[2px] bottom-0 h-[5px] transition-opacity"
                      style={{ opacity: brushMode === 'bold' ? 1 : 0.18 }}
                    >
                      <DryBrushStroke color={palette.ink} className="w-full h-[5px]" />
                    </span>
                  </button>

                  {/* V3 Single-Color Mineral Bean Pill (tap to reveal 7 matte earth colors) */}
                  <button
                    type="button"
                    data-testid="brush-crayon-bean"
                    onClick={() => {
                      playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                      if (brushMode !== 'crayon') {
                        setBrushMode('crayon');
                        setPalettePopoverOpen(true);
                      } else {
                        setPalettePopoverOpen((v) => !v);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[12px] font-medium cursor-pointer transition-colors"
                    style={{
                      backgroundColor: brushMode === 'crayon' ? palette.subtleBg : palette.pillBg,
                      borderColor: brushMode === 'crayon' ? palette.ink : palette.pillBorder,
                      color: palette.ink,
                    }}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: activeCrayonMeta.swatch }}
                    />
                    <span>{activeCrayonMeta.name}</span>
                    {palettePopoverOpen ? (
                      <ChevronUp className="w-3 h-3 opacity-65" />
                    ) : (
                      <ChevronDown className="w-3 h-3 opacity-65" />
                    )}
                  </button>
                </div>

                {/* Eraser */}
                <button
                  type="button"
                  data-testid="brush-eraser-btn"
                  onClick={() => {
                    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                    setBrushMode('eraser');
                    setPalettePopoverOpen(false);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[12px] cursor-pointer transition-colors"
                  style={{
                    backgroundColor: brushMode === 'eraser' ? palette.primaryBtnBg : 'transparent',
                    color: brushMode === 'eraser' ? palette.primaryBtnText : palette.muted,
                  }}
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>擦除</span>
                </button>
              </div>
            </motion.div>
          )}

          {/* F08: 贴图管理抽屉（正文 1–3 张离线压缩图 + 直达封面画廊） */}
          {!coverPickerOpen && activeDrawer === 'photos' && (
            <motion.div
              key="drawer-photos"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.18 }}
              data-testid="drawer-photos"
              className="mx-3.5 mb-2 rounded-[20px] p-3.5 border space-y-3"
              style={{
                backgroundColor: palette.cardBg,
                borderColor: palette.cardBorder,
              }}
            >
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold">
                  正文插图（{(note.photoIds ?? []).length} / 3）
                </span>
                <span className="text-[10.5px]" style={{ color: palette.muted }}>
                  离线存本机 · 零上传
                </span>
              </div>

              <input
                ref={bodyPhotoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleAddBodyPhoto(file);
                  e.target.value = '';
                }}
              />

              <div className="flex items-center gap-2.5">
                {(note.photoIds ?? []).map((pid) => (
                  <div
                    key={pid}
                    className="relative w-[60px] h-[60px] rounded-[12px] overflow-hidden border shrink-0"
                    style={{ borderColor: palette.cardBorder, backgroundColor: palette.subtleBg }}
                  >
                    {bodyPhotoUrls[pid] && (
                      <img src={bodyPhotoUrls[pid]} alt="正文缩略图" className="w-full h-full object-cover" />
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveBodyPhoto(pid)}
                      className="absolute top-1 right-1 w-4 h-4 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}

                {(note.photoIds ?? []).length < 3 && (
                  <button
                    type="button"
                    data-testid="add-body-photo-btn"
                    onClick={() => bodyPhotoInputRef.current?.click()}
                    className="w-[68px] h-[60px] rounded-[12px] border border-dashed flex flex-col items-center justify-center gap-1 text-[10.5px] cursor-pointer hover:opacity-100 opacity-80"
                    style={{ borderColor: palette.muted, color: palette.muted }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>插正文图</span>
                  </button>
                )}
              </div>

              <div
                className="flex items-center justify-between pt-2 border-t text-[11.5px]"
                style={{ borderColor: palette.divider }}
              >
                <span style={{ color: palette.muted }}>想换顶部杂志封面？</span>
                <button
                  type="button"
                  data-testid="photos-open-cover-btn"
                  onClick={() => {
                    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                    setActiveDrawer(null);
                    setCoverPickerOpen(true);
                  }}
                  className="font-medium cursor-pointer"
                  style={{ color: palette.isDark ? '#F3B49E' : '#3C5B73' }}
                >
                  打开封面画廊 →
                </button>
              </div>
            </motion.div>
          )}

          {/* F09: 精确时间时刻与 #标签管理抽屉 */}
          {!coverPickerOpen && activeDrawer === 'time' && (
            <motion.div
              key="drawer-time"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.18 }}
              data-testid="drawer-time"
              className="mx-3.5 mb-2 rounded-[20px] p-3.5 border space-y-3"
              style={{
                backgroundColor: palette.cardBg,
                borderColor: palette.cardBorder,
              }}
            >
              {/* Exact Date + Minute Picker Row */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold" style={{ color: '#C15F3C' }}>
                    精确提醒时刻
                  </span>
                  <label className="relative inline-flex items-center gap-1 text-[11.5px] font-medium cursor-pointer">
                    <span style={{ color: palette.ink }}>{formatReadableDue(note.dueAt, note.dueLabel)}</span>
                    <ChevronDown className="w-3 h-3 opacity-60" />
                    <input
                      type="datetime-local"
                      value={toDatetimeLocalValue(note.dueAt)}
                      onChange={(e) => handleExactDatetimeChange(e.target.value)}
                      data-testid="exact-datetime-input"
                      className="absolute inset-0 opacity-0 cursor-pointer"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleQuickDue('5min')}
                    className="px-2.5 py-1 rounded-full text-[11px] border cursor-pointer"
                    style={{ backgroundColor: palette.pillBg, borderColor: palette.pillBorder, color: palette.ink }}
                  >
                    5分钟后
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickDue('tonight')}
                    className="px-2.5 py-1 rounded-full text-[11px] border cursor-pointer"
                    style={{ backgroundColor: palette.pillBg, borderColor: palette.pillBorder, color: palette.ink }}
                  >
                    今晚 20:00
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickDue('tomorrow')}
                    className="px-2.5 py-1 rounded-full text-[11px] border cursor-pointer"
                    style={{
                      backgroundColor: note.dueLabel?.includes('明天')
                        ? 'rgba(217, 119, 87, 0.16)'
                        : palette.pillBg,
                      borderColor: note.dueLabel?.includes('明天') ? '#D97757' : palette.pillBorder,
                      color: note.dueLabel?.includes('明天') ? '#C15F3C' : palette.ink,
                    }}
                  >
                    明天 10:00
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                      downloadNoteIcs(note);
                      showToast('已导出日历 .ics 文件');
                    }}
                    className="px-2.5 py-1 rounded-full text-[11px] border cursor-pointer"
                    style={{ backgroundColor: palette.pillBg, borderColor: palette.pillBorder, color: palette.muted }}
                  >
                    加入日历
                  </button>
                  {note.dueLabel && (
                    <button
                      type="button"
                      onClick={() => handleQuickDue('none')}
                      className="px-2 py-1 text-[11px] cursor-pointer"
                      style={{ color: palette.muted }}
                    >
                      清除
                    </button>
                  )}
                </div>
              </div>

              {/* Manual #Tags Section */}
              <div className="pt-2 border-t space-y-2" style={{ borderColor: palette.divider }}>
                <div className="text-[11px]" style={{ color: palette.muted }}>
                  纸笺标签
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {Array.from(new Set([...(note.tags ?? []), ...SUGGESTED_TAGS])).map((tag) => {
                    const active = (note.tags ?? []).includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleToggleTag(tag)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] border cursor-pointer transition-colors"
                        style={{
                          backgroundColor: active ? palette.primaryBtnBg : palette.pillBg,
                          borderColor: active ? palette.primaryBtnBg : palette.pillBorder,
                          color: active ? palette.primaryBtnText : palette.muted,
                        }}
                      >
                        <span># {tag}</span>
                        {active && <X className="w-2.5 h-2.5 opacity-80" />}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                  <input
                    type="text"
                    value={newTagText}
                    onChange={(e) => setNewTagText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomTag();
                      }
                    }}
                    placeholder="+ 自定义新标签…"
                    data-testid="custom-tag-input"
                    className="flex-1 px-3 py-1 rounded-full border text-[11.5px] bg-transparent outline-none"
                    style={{ borderColor: palette.pillBorder, color: palette.ink }}
                  />
                  {newTagText.trim() && (
                    <button
                      type="button"
                      onClick={handleAddCustomTag}
                      className="px-3 py-1 rounded-full text-[11px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: palette.primaryBtnBg,
                        color: palette.primaryBtnText,
                      }}
                    >
                      加上
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Bottom 5 Minimal Monochrome Line-Art Desk Tools (Zero Colorful Emoji!) */}
        <div className="px-3.5 pt-1 pb-[max(12px,env(safe-area-inset-bottom))] shrink-0">
          <div
            className="rounded-full px-2 py-1.5 border grid grid-cols-5 items-center"
            style={{
              backgroundColor: palette.cardBg,
              borderColor: palette.cardBorder,
            }}
          >
            {(
              [
                { id: 'record', label: '续录', Icon: Mic },
                { id: 'polish', label: '轻修', Icon: Sparkles },
                { id: 'brush', label: '笔触', Icon: PenLine },
                { id: 'photos', label: '贴图', Icon: ImageIcon },
                { id: 'time', label: '时间标签', Icon: Clock },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = !coverPickerOpen && activeDrawer === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`desk-tool-${id}`}
                  onClick={() => toggleDrawer(id)}
                  className="flex flex-col items-center justify-center gap-0.5 py-1 rounded-full cursor-pointer transition-colors"
                  style={{
                    color: active ? '#D97757' : palette.muted,
                  }}
                >
                  <Icon className="w-[16px] h-[16px] stroke-[1.7]" />
                  <span className="text-[10px] leading-none whitespace-nowrap font-medium">
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* F11 Postcard Preview Overlay */}
        <AnimatePresence>
          {postcardOpen && (
            <PostcardPreviewModal
              note={note}
              palette={palette}
              onClose={() => setPostcardOpen(false)}
            />
          )}
        </AnimatePresence>
      </motion.div>

      {/* Fullscreen Lossless Photo Lightbox */}
      <AnimatePresence>
        {lightboxIndex !== null && orderedLightboxUrls.length > 0 && (
          <PhotoLightbox
            urls={orderedLightboxUrls}
            activeIndex={lightboxIndex}
            onChangeIndex={setLightboxIndex}
            onClose={() => setLightboxIndex(null)}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
};
