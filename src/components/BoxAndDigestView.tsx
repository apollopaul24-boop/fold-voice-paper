import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarPlus, ChevronDown, Clock, Download, Pause, Play, RefreshCw, Search } from 'lucide-react';
import { DryBrushStrike } from './DryBrushStrike';
import { DryBrushStroke } from './DryBrushStroke';
import { EmblemIcon, MemoMarkIcon } from './EmblemIcon';
import { getCoverPresetMeta, getCrayonWash, splitIntoSentences } from '../engine/noteStyling';
import { getAudioBlob } from '../store/audioVault';
import { formatDuration, formatRelativeTime } from '../store/foldStore';
import { usePhotoUrl, usePhotoUrls } from '../store/photoVault';
import { playPencilStrike, playSkinTick } from '../engine/soundFoley';
import { resolvePresetDue, type QuickDuePreset } from '../engine/thoughtOrganizer';
import { downloadNoteIcs, formatDueBadge } from '../utils/icsExport';
import type { BoxViewStyle, FoldNote, FoldSettings, NoteCategory, NoteCover } from '../types/fold';

/**
 * 纸盒四态各自专属的高级矿物大地色（确保彼此完全不同且和谐克制）：
 * - 全部：暖炭墨 #2B2926
 * - 随记：青黛石板蓝 #557187
 * - 待办：标志陶土红 #D97757
 * - 灵感：松烟鼠尾草绿 #5E7C63
 */
const CATEGORY_META: Record<NoteCategory, { label: string; dot: string; stroke: string }> = {
  memo: { label: '随记', dot: '#557187', stroke: '#557187' },
  todo: { label: '待办', dot: '#D97757', stroke: '#D97757' },
  idea: { label: '灵感', dot: '#5E7C63', stroke: '#5E7C63' },
};

const FILTER_STROKE_COLORS: Record<'all' | NoteCategory, string> = {
  all: '#2B2926',
  memo: '#557187',
  todo: '#D97757',
  idea: '#5E7C63',
};

const QUICK_TIME_OPTIONS: Array<{ id: QuickDuePreset; label: string }> = [
  { id: '5min', label: '5分钟后' },
  { id: '30min', label: '半小时' },
  { id: 'today', label: '今天' },
  { id: 'tomorrow', label: '明天' },
  { id: 'none', label: '无时间' },
];

interface BoxAndDigestViewProps {
  notes: FoldNote[];
  settings: FoldSettings;
  onChangeViewStyle: (style: BoxViewStyle) => void;
  onToggleTodo: (noteId: string, todoId: string) => void;
  onChangeCategory: (noteId: string, target: NoteCategory) => void;
  onUpdateNoteDue: (noteId: string, dueLabel?: string, dueAt?: number) => void;
  onOpenNote: (noteId: string) => void;
}

/** Compact N05 cover strip preview inside paper box index cards */
const CardCoverPreview: React.FC<{ cover: NoteCover }> = ({ cover }) => {
  const photoUrl = usePhotoUrl(cover.type === 'photo' ? cover.photoId : undefined);
  if (cover.type === 'preset') {
    const preset = getCoverPresetMeta(cover.presetId);
    return (
      <div
        className="w-full h-[38px] rounded-[11px] mb-2.5"
        style={{
          backgroundColor: preset.hex,
          backgroundImage: `radial-gradient(${preset.dotHex} 1px, transparent 1px)`,
          backgroundSize: '12px 12px',
        }}
      />
    );
  }
  if (!photoUrl) return null;
  return (
    <div className="w-full h-[54px] rounded-[11px] overflow-hidden mb-2.5 bg-[#EAE4D7]">
      <img src={photoUrl} alt="封面预览" className="w-full h-full object-cover" />
    </div>
  );
};

/** Compact inline photo preview row inside paper box index cards */
const CardInlinePhotoStrip: React.FC<{ photoIds: string[] }> = ({ photoIds }) => {
  const urls = usePhotoUrls(photoIds);
  const resolved = photoIds.map((id) => urls[id]).filter((u): u is string => Boolean(u));
  if (resolved.length === 0) return null;
  return (
    <div className={resolved.length === 1 ? 'mt-2' : 'mt-2 grid grid-cols-2 gap-1.5'}>
      {resolved.slice(0, 2).map((u, i) => (
        <div
          key={i}
          className={`rounded-[10px] overflow-hidden bg-[#EAE4D7] ${
            resolved.length === 1 ? 'h-[112px]' : 'h-[82px]'
          }`}
        >
          <img src={u} alt="插图预览" className="w-full h-full object-cover" />
        </div>
      ))}
    </div>
  );
};

const DigestSpotArt: React.FC = () => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);

    ctx.fillStyle = '#E2A282';
    ctx.beginPath();
    ctx.ellipse(122, 74, 46, 42, 0.14, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#A0B59D';
    ctx.beginPath();
    ctx.ellipse(76, 134, 38, 28, -0.22, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(98, 108);
    ctx.rotate(-0.1);
    ctx.fillStyle = '#FAF8F2';
    ctx.beginPath();
    ctx.moveTo(-40, -48);
    ctx.lineTo(20, -48);
    ctx.lineTo(40, -28);
    ctx.lineTo(40, 48);
    ctx.lineTo(-40, 48);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#D97757';
    ctx.beginPath();
    ctx.moveTo(20, -48);
    ctx.lineTo(20, -28);
    ctx.lineTo(40, -28);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#181715';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-24, -6);
    ctx.quadraticCurveTo(-8, -18, 6, -4);
    ctx.quadraticCurveTo(18, 6, 26, -6);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(24,23,21,0.45)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-24, 14);
    ctx.lineTo(18, 14);
    ctx.moveTo(-24, 28);
    ctx.lineTo(6, 28);
    ctx.stroke();
    ctx.restore();
  }, []);
  return <canvas ref={ref} width={196} height={196} className="w-[96px] h-[96px] shrink-0" />;
};

export const BoxAndDigestView: React.FC<BoxAndDigestViewProps> = ({
  notes,
  settings,
  onChangeViewStyle,
  onToggleTodo,
  onChangeCategory,
  onUpdateNoteDue,
  onOpenNote,
}) => {
  const [filter, setFilter] = useState<'all' | NoteCategory>('all');
  const [query, setQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [playingNoteId, setPlayingNoteId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [memoryIndex, setMemoryIndex] = useState(0);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  // Refresh short countdown pills smoothly every 20s and whenever notes update
  useEffect(() => {
    setNowTick(Date.now());
  }, [notes]);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 20_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      if (audioElRef.current) audioElRef.current.pause();
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    };
  }, []);

  const filteredNotes = useMemo(() => {
    return notes.filter((n) => {
      if (filter !== 'all' && n.category !== filter) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const hay = `${n.title ?? ''} ${n.content} ${n.dueLabel ?? ''} ${(n.tags ?? []).join(' ')} ${n.todos.map((t) => t.text).join(' ')}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [notes, filter, query]);

  const counts = useMemo(() => {
    const memoCount = notes.filter((n) => n.category === 'memo').length;
    const ideaCount = notes.filter((n) => n.category === 'idea').length;
    const todoOpen = notes
      .filter((n) => n.category === 'todo')
      .reduce((acc, n) => acc + n.todos.filter((t) => !t.done).length, 0);
    const todoDone = notes
      .filter((n) => n.category === 'todo')
      .reduce((acc, n) => acc + n.todos.filter((t) => t.done).length, 0);
    const totalAudioSec = notes.reduce((acc, n) => acc + (n.audioDurationSec ?? 0), 0);
    return { total: notes.length, memoCount, ideaCount, todoOpen, todoDone, totalAudioSec };
  }, [notes]);

  const handlePlayVoice = async (note: FoldNote) => {
    if (playingNoteId === note.id) {
      audioElRef.current?.pause();
      setPlayingNoteId(null);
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
        setPlayingNoteId(note.id);
        audio.onended = () => setPlayingNoteId(null);
        audio.play().catch(() => setPlayingNoteId(null));
        return;
      }
    }

    setPlayingNoteId(note.id);
    window.setTimeout(() => {
      setPlayingNoteId((curr) => (curr === note.id ? null : curr));
    }, 1800);
  };

  const memoryPool = useMemo(() => {
    const sortedOld = [...notes].sort((a, b) => a.createdAt - b.createdAt);
    return sortedOld.length > 0 ? sortedOld : notes;
  }, [notes]);

  const memoryNote = memoryPool[memoryIndex % Math.max(1, memoryPool.length)];

  const leadIdea = useMemo(() => {
    return (
      notes.find((n) => n.category === 'idea')?.title ||
      notes.find((n) => n.category === 'idea')?.content ||
      notes[0]?.content ||
      '把节奏慢下来，先留住脑海里最真实的灵光。'
    );
  }, [notes]);

  const exportDigestPng = () => {
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1440;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#F1EDE4';
    ctx.fillRect(0, 0, 1080, 1440);

    ctx.fillStyle = '#FFFDF8';
    ctx.fillRect(72, 84, 936, 1272);
    ctx.strokeStyle = '#DFD8C8';
    ctx.lineWidth = 3;
    ctx.strokeRect(72, 84, 936, 1272);

    ctx.fillStyle = '#8C867C';
    ctx.font = '500 24px Inter, sans-serif';
    ctx.fillText('FOLD DAILY · 折声剪报', 132, 168);
    const todayStr = new Date().toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
    ctx.textAlign = 'right';
    ctx.fillText(`${todayStr} · 拾得 ${counts.total} 念`, 948, 168);
    ctx.textAlign = 'left';

    ctx.strokeStyle = '#D5CEBE';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(132, 198);
    ctx.lineTo(948, 198);
    ctx.moveTo(132, 206);
    ctx.lineTo(948, 206);
    ctx.stroke();

    ctx.fillStyle = '#141413';
    ctx.font = '500 46px "Noto Serif SC", Georgia, serif';
    const quote = `“${leadIdea.slice(0, 44)}”`;
    const lines: string[] = [];
    for (let i = 0; i < quote.length; i += 16) {
      lines.push(quote.slice(i, i + 16));
    }
    lines.forEach((ln, idx) => ctx.fillText(ln, 132, 300 + idx * 68));

    let y = 350 + lines.length * 68;
    notes.slice(0, 5).forEach((n) => {
      const meta = CATEGORY_META[n.category];
      ctx.fillStyle = meta.dot;
      ctx.beginPath();
      ctx.arc(146, y - 10, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3A3733';
      ctx.font = '400 28px "Noto Sans SC", sans-serif';
      const txt = `${meta.label}｜${(n.title || n.content).slice(0, 26)}`;
      ctx.fillText(txt, 174, y);
      y += 66;
    });

    ctx.fillStyle = '#8C867C';
    ctx.font = '400 22px Inter, sans-serif';
    ctx.fillText('折声 · Fold — Voice into Cotton Paper', 132, 1294);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `fold-daily-${new Date().toISOString().slice(0, 10)}.png`;
    a.click();
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#F5F2EA] text-[#1F1E1D]">
      {/* Style Switcher Header: 索引纸盒 (F3) ⇄ 杂志剪报 (F4) */}
      <div className="px-5 pt-2 pb-3 flex items-center justify-between gap-3 border-b border-[#E5DFD2]">
        <div className="inline-flex p-1 rounded-full bg-[#EAE4D7] border border-[#DDD6C6]">
          <button
            type="button"
            onClick={() => {
              playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
              onChangeViewStyle('cards');
            }}
            className={`px-3.5 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
              settings.boxViewStyle === 'cards'
                ? 'bg-[#FAF9F5] text-[#141413] shadow-[0_1px_3px_rgba(20,20,19,0.08)]'
                : 'text-[#736C61]'
            }`}
          >
            索引纸盒
          </button>
          <button
            type="button"
            onClick={() => {
              playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
              onChangeViewStyle('digest');
            }}
            className={`px-3.5 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
              settings.boxViewStyle === 'digest'
                ? 'bg-[#FAF9F5] text-[#141413] shadow-[0_1px_3px_rgba(20,20,19,0.08)]'
                : 'text-[#736C61]'
            }`}
          >
            杂志剪报
          </button>
        </div>

        {settings.boxViewStyle === 'cards' ? (
          <button
            type="button"
            onClick={() => setShowSearch((v) => !v)}
            aria-label="搜索纸笺"
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[#FAF9F5] border border-[#E2DCCE] text-[#5C5852] cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={exportDigestPng}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11.5px] font-medium bg-[#FAF9F5] border border-[#D8D0C0] text-[#2A2825] cursor-pointer hover:border-[#B9B09E]"
          >
            <Download className="w-3.5 h-3.5" />
            存成长图
          </button>
        )}
      </div>

      {/* ==================== STYLE A: INDEX CARD BOX (F3) ==================== */}
      {settings.boxViewStyle === 'cards' ? (
        <div className="flex-1 flex flex-col min-h-0">
          {/* 4-Way U03 Dry-Brush Underline Filter Rail: 全部 · 随记 · 待办 · 灵感 (each with unique matte earth stroke!) */}
          <div className="px-5 pt-3 pb-2.5 flex items-center gap-6 border-b border-[#E9E3D6] overflow-x-auto select-none">
            {(['all', 'memo', 'todo', 'idea'] as const).map((cat) => {
              const active = filter === cat;
              const strokeColor = FILTER_STROKE_COLORS[cat];
              const label =
                cat === 'all'
                  ? `全部 ${counts.total}`
                  : cat === 'memo'
                    ? counts.memoCount > 0
                      ? `随记 ${counts.memoCount}`
                      : '随记'
                    : cat === 'todo'
                      ? counts.todoOpen > 0
                        ? `待办 ${counts.todoOpen}`
                        : '待办'
                      : counts.ideaCount > 0
                        ? `灵感 ${counts.ideaCount}`
                        : '灵感';
              return (
                <button
                  key={cat}
                  type="button"
                  data-testid={`box-filter-${cat}`}
                  onClick={() => {
                    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                    setFilter(cat);
                  }}
                  className="relative pb-[7px] pt-[1px] shrink-0 font-editorial text-[14px] tracking-[0.02em] leading-none cursor-pointer transition-opacity whitespace-nowrap"
                  style={{
                    color: active ? '#141413' : '#8C8579',
                    fontWeight: active ? 600 : 400,
                    opacity: active ? 1 : 0.72,
                  }}
                >
                  {label}
                  {active && (
                    <motion.span
                      layoutId="box-filter-brush"
                      transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.72 }}
                      className="pointer-events-none absolute -left-[3px] -right-[3px] bottom-0 h-[6px]"
                    >
                      <DryBrushStroke color={strokeColor} />
                    </motion.span>
                  )}
                </button>
              );
            })}
          </div>

          {showSearch && (
            <div className="px-5 pt-3">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜一句话、关键词、时间或待办…"
                className="w-full px-3.5 py-2 rounded-xl bg-[#FAF9F5] border border-[#DFD8C8] text-[13px] focus:outline-none focus:border-[#D97757]"
              />
            </div>
          )}

          {/* Scrollable Paper Index Cards */}
          <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3">
            {filteredNotes.length === 0 ? (
              <div className="py-16 text-center text-[13px] text-[#8C8579]">
                纸盒里暂时没有匹配的纸笺，切回「捕念」随口说一句吧。
              </div>
            ) : (
              filteredNotes.map((note) => {
                const cat = CATEGORY_META[note.category];
                const isPlaying = playingNoteId === note.id;
                const isEditingType = editingNoteId === note.id;
                const allTodosDone =
                  note.category === 'todo' &&
                  note.todos.length > 0 &&
                  note.todos.every((t) => t.done);
                const dueBadge =
                  note.category === 'todo'
                    ? formatDueBadge(note.dueAt, note.dueLabel, nowTick, allTodosDone)
                    : null;

                return (
                  <motion.article
                    key={note.id}
                    layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    data-testid={`box-card-${note.id}`}
                    onClick={() => onOpenNote(note.id)}
                    className={`relative overflow-hidden border rounded-[20px] px-4 pt-3.5 cursor-pointer transition-colors hover:border-[#CFC7B7] ${
                      note.category === 'idea'
                        ? 'bg-[#F3F6F0] border-[#DCE4D8] pb-3'
                        : 'bg-[#FFFDF8] border-[#E5DFD1] pb-4'
                    } shadow-[0_6px_18px_-14px_rgba(20,20,19,0.16)]`}
                  >
                    {/* N05 Compact Magazine Cover Ribbon */}
                    {note.cover && <CardCoverPreview cover={note.cover} />}

                    {/* Top Row: Clickable Identity Chip (tap to switch Memo/Idea/Todo in place!) + Right Controls */}
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#8E877B]">
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        <button
                          type="button"
                          data-testid={`switch-cat-${note.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                            setEditingNoteId((curr) => (curr === note.id ? null : note.id));
                          }}
                          title="轻点切换纸笺形态（随记 / 灵感 / 待办）"
                          className={`inline-flex items-center gap-1.5 py-0.5 pr-1.5 rounded-full cursor-pointer transition-colors ${
                            isEditingType
                              ? 'text-[#141413] font-medium'
                              : 'hover:text-[#3A3733]'
                          }`}
                        >
                          {note.category === 'todo' ? (
                            <EmblemIcon id={settings.todoEmblemId} size={16} />
                          ) : note.category === 'idea' ? (
                            <EmblemIcon id={settings.ideaEmblemId} size={16} />
                          ) : (
                            <MemoMarkIcon size={15} />
                          )}
                          <span>
                            {cat.label}纸笺 · {formatRelativeTime(note.createdAt)}
                          </span>
                          <ChevronDown
                            className={`w-3 h-3 opacity-55 transition-transform duration-200 ${
                              isEditingType ? 'rotate-180 opacity-90' : ''
                            }`}
                          />
                        </button>

                        {dueBadge && (
                          <span
                            className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-medium ${
                              dueBadge.overdue
                                ? 'bg-[#D97757] text-[#FAF9F5]'
                                : 'bg-[#D97757]/12 text-[#A64628]'
                            }`}
                          >
                            <Clock className="w-2.5 h-2.5" />
                            {dueBadge.text}
                          </span>
                        )}
                        {note.polishedBy === 'ai' && (
                          <span className="text-[#B85635]">· ✦ AI 精炼</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {note.category === 'todo' && (note.dueAt || note.dueLabel) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                              downloadNoteIcs(note);
                            }}
                            aria-label="加入 iPhone 日历提醒"
                            title="导出 .ics 加入 iPhone 系统日历响铃"
                            className="p-1 text-[#9E9588] hover:text-[#C15F3C] cursor-pointer transition-colors"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {note.audioDurationSec ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePlayVoice(note);
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-medium cursor-pointer transition-colors ${
                              isPlaying
                                ? 'bg-[#D97757] text-[#FAF9F5]'
                                : 'bg-[#F3EEE3] text-[#575148] hover:bg-[#EAE3D4]'
                            }`}
                          >
                            {isPlaying ? (
                              <Pause className="w-2.5 h-2.5 fill-current" />
                            ) : (
                              <Play className="w-2.5 h-2.5 fill-current" />
                            )}
                            {formatDuration(note.audioDurationSec)}
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {/* Inline Tri-State Switcher Bar (expands gently when user taps card identity badge) */}
                    <AnimatePresence initial={false}>
                      {isEditingType && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                          onClick={(e) => e.stopPropagation()}
                          className="overflow-hidden"
                        >
                          <div className="pt-2.5 pb-1.5 space-y-2.5 border-b border-dashed border-[#E2DACB] mb-2">
                            <div className="flex items-center justify-between gap-2">
                              {/* U03 Dry-Brush Underline Tri-State Switcher (随记 青黛蓝 / 灵感 松烟绿 / 待办 陶土红) */}
                              <div className="inline-flex items-center gap-5 select-none">
                                {(['memo', 'idea', 'todo'] as const).map((target) => {
                                  const active = note.category === target;
                                  const strokeColor = CATEGORY_META[target].stroke;
                                  return (
                                    <button
                                      key={target}
                                      type="button"
                                      data-testid={`card-switch-${target}`}
                                      onClick={() => {
                                        playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                                        onChangeCategory(note.id, target);
                                        if (target !== 'todo') {
                                          setEditingNoteId(null);
                                        }
                                      }}
                                      className="relative pb-[7px] pt-[1px] font-editorial text-[13.5px] tracking-[0.02em] leading-none cursor-pointer transition-opacity whitespace-nowrap"
                                      style={{
                                        color: active ? '#141413' : '#8A8377',
                                        fontWeight: active ? 600 : 400,
                                        opacity: active ? 1 : 0.68,
                                      }}
                                    >
                                      {CATEGORY_META[target].label}
                                      <span
                                        className="pointer-events-none absolute -left-[3px] -right-[3px] bottom-0 h-[5.5px] transition-opacity duration-200"
                                        style={{ opacity: active ? 1 : 0.24 }}
                                      >
                                        <DryBrushStroke color={strokeColor} className="w-full h-[5.5px]" />
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>

                              <button
                                type="button"
                                onClick={() => setEditingNoteId(null)}
                                className="text-[11px] text-[#8E877B] hover:text-[#141413] cursor-pointer px-1"
                              >
                                完成
                              </button>
                            </div>

                            {note.category === 'todo' && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[10.5px] text-[#8E877B] mr-0.5">提醒时间：</span>
                                {QUICK_TIME_OPTIONS.map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => {
                                      playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                                      const resolved = resolvePresetDue(opt.id);
                                      onUpdateNoteDue(note.id, resolved.dueLabel, resolved.dueAt);
                                    }}
                                    className="px-2 py-0.5 rounded-full text-[10.5px] bg-[#FAF8F2] border border-[#E2DAC9] text-[#5C554B] hover:border-[#D97757] hover:text-[#A64628] cursor-pointer transition-colors"
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Body (tap anywhere here opens the N05 NoteEditorSheet!) */}
                    <div className="mt-2.5 space-y-2">
                      {note.title && (
                        <h3 className="font-editorial text-[17px] font-medium text-[#141413] leading-snug">
                          {note.title}
                        </h3>
                      )}

                      {note.category === 'todo' && note.todos.length > 0 ? (
                        <div className="space-y-1.5 pt-0.5">
                          {note.todos.map((td) => {
                            const wash = td.highlight ? getCrayonWash(td.highlight, false) : undefined;
                            return (
                              <div
                                key={td.id}
                                className="flex items-center gap-2.5 px-1.5 py-1 -mx-1.5 rounded-[8px]"
                                style={{ backgroundColor: wash }}
                              >
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    playPencilStrike(settings.soundEnabled, settings.hapticsEnabled);
                                    onToggleTodo(note.id, td.id);
                                  }}
                                  aria-label={td.done ? '取消完成' : '标记完成'}
                                  className={`w-4 h-4 rounded-[5px] flex items-center justify-center text-[10px] shrink-0 cursor-pointer transition-colors ${
                                    td.done
                                      ? 'bg-[#1F1E1D] text-[#FAF9F5]'
                                      : 'border border-[#BDB5A6] hover:border-[#D97757]'
                                  }`}
                                >
                                  {td.done ? '✓' : ''}
                                </button>
                                <span
                                  className={`relative inline-block text-[14px] leading-snug transition-colors ${
                                    td.done ? 'text-[#9A9388]' : 'text-[#1F1E1D]'
                                  }`}
                                  style={{ fontWeight: td.bold ? 700 : 400 }}
                                >
                                  {td.text}
                                  <DryBrushStrike active={td.done} />
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p
                          className={`text-[13.5px] leading-[1.68] whitespace-pre-wrap ${
                            note.category === 'memo' ? 'text-[#3A3732]' : 'text-[#4E4942]'
                          }`}
                        >
                          {splitIntoSentences(note.content).map((seg, idx) => {
                            const isBold = note.boldSentences?.includes(idx);
                            const hl = note.highlights?.[idx];
                            const wash = hl ? getCrayonWash(hl, false) : undefined;
                            if (!isBold && !wash) return <React.Fragment key={idx}>{seg}</React.Fragment>;
                            return (
                              <span
                                key={idx}
                                className="rounded-[4px] px-[2px] py-[0.5px]"
                                style={{
                                  backgroundColor: wash,
                                  fontWeight: isBold ? 700 : undefined,
                                  color: isBold ? '#141413' : undefined,
                                }}
                              >
                                {seg}
                              </span>
                            );
                          })}
                        </p>
                      )}

                      {note.photoIds && note.photoIds.length > 0 && (
                        <CardInlinePhotoStrip photoIds={note.photoIds} />
                      )}

                      {note.tags && note.tags.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {note.tags.map((tag) => (
                            <span
                              key={tag}
                              className="px-2 py-0.5 rounded-full text-[10.5px] bg-[#F2ECE0] text-[#787166]"
                            >
                              # {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      {note.sourceUrl && (
                        <a
                          href={note.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-block text-[11.5px] text-[#52738A] underline underline-offset-4 truncate max-w-full"
                        >
                          {note.sourceUrl}
                        </a>
                      )}
                    </div>

                    {/* Issue #1 Fix: Dedicated non-overlapping closing quote ” row for settled Idea slips */}
                    {note.category === 'idea' && (
                      <div
                        aria-hidden="true"
                        data-testid={`idea-closing-quote-${note.id}`}
                        className="pointer-events-none select-none flex justify-end items-end h-[22px] mt-0.5 pr-0.5"
                      >
                        <span className="font-editorial text-[60px] leading-[0.44] text-[#5E8264]/18 translate-y-[14px]">
                          ”
                        </span>
                      </div>
                    )}
                  </motion.article>
                );
              })
            )}
          </div>
        </div>
      ) : (
        /* ==================== STYLE B: DAILY EDITORIAL DIGEST (F4) ==================== */
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          <div className="bg-[#FFFDF8] border border-[#E2DCCD] rounded-[22px] p-5 space-y-3.5 shadow-[0_12px_26px_-18px_rgba(20,20,19,0.16)]">
            <div className="flex items-baseline justify-between pb-2 border-b-[3px] border-double border-[#D9D2C2] text-[10.5px] tracking-[0.12em] text-[#878074]">
              <span>FOLD DAILY · NO. {String(counts.total).padStart(3, '0')}</span>
              <span>
                {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase()} · 拾得{' '}
                {counts.total} 念
              </span>
            </div>

            <blockquote className="font-editorial text-[21px] leading-[1.38] font-medium text-[#141413]">
              “{leadIdea}”
            </blockquote>

            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="space-y-2 text-[12px] text-[#57524A] leading-relaxed flex-1">
                <div className="flex items-center gap-1.5">
                  <MemoMarkIcon size={15} />
                  <span>
                    随手记下 <b>{counts.memoCount}</b> 条生活随记。
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <EmblemIcon id={settings.todoEmblemId} size={15} />
                  <span>
                    已用干笔划掉 <b>{counts.todoDone}</b> 件待办，另有 <b>{counts.todoOpen}</b> 件待完成。
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <EmblemIcon id={settings.ideaEmblemId} size={15} />
                  <span>
                    共沉淀 <b>{counts.ideaCount}</b> 条灵感纸笺。
                  </span>
                </div>
              </div>
              <DigestSpotArt />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="bg-[#FAF8F2] border border-[#E3DDD0] rounded-2xl py-3 text-center">
              <div className="font-editorial text-[21px] font-medium text-[#141413] tabular-nums">
                {counts.total}
              </div>
              <div className="text-[10.5px] text-[#8A8276] mt-0.5">总计拾念</div>
            </div>
            <div className="bg-[#FAF8F2] border border-[#E3DDD0] rounded-2xl py-3 text-center">
              <div className="font-editorial text-[21px] font-medium text-[#C15F3C] tabular-nums">
                {counts.todoDone}
              </div>
              <div className="text-[10.5px] text-[#8A8276] mt-0.5">干笔划掉</div>
            </div>
            <div className="bg-[#FAF8F2] border border-[#E3DDD0] rounded-2xl py-3 text-center">
              <div className="font-editorial text-[21px] font-medium text-[#4E6B53] tabular-nums">
                {Math.max(1, Math.round(counts.totalAudioSec / 60))}m
              </div>
              <div className="text-[10.5px] text-[#8A8276] mt-0.5">留存原声</div>
            </div>
          </div>

          {memoryNote && (
            <div className="bg-[#F9F4E8] border border-[#E2D8C2] rounded-[22px] p-4 space-y-2.5 -rotate-[0.6deg] shadow-[0_14px_28px_-18px_rgba(32,24,14,0.20)]">
              <div className="flex items-center justify-between text-[11px] text-[#8E826D]">
                <span>✦ 纸盒盲翻 · 旧念重逢</span>
                <span>{formatRelativeTime(memoryNote.createdAt)}</span>
              </div>
              <p className="font-editorial text-[16px] leading-[1.52] text-[#1E1B18]">
                “{memoryNote.content}”
              </p>
              <div className="flex items-center justify-between pt-2 border-t border-dashed border-[#DFD4BC]">
                <button
                  type="button"
                  onClick={() => handlePlayVoice(memoryNote)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EFE7D4] text-[#4E4538] text-[11px] font-medium cursor-pointer"
                >
                  {playingNoteId === memoryNote.id ? (
                    <Pause className="w-3 h-3 fill-current" />
                  ) : (
                    <Play className="w-3 h-3 fill-current" />
                  )}
                  听当时原声 {formatDuration(memoryNote.audioDurationSec ?? 15)}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                    setMemoryIndex((i) => i + 1);
                  }}
                  className="inline-flex items-center gap-1 text-[11.5px] text-[#8A7E6B] hover:text-[#1F1E1D] cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  再翻一张
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
