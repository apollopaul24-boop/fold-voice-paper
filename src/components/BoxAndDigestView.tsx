import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Clock, Download, Pause, Play, RefreshCw, Search, Trash2 } from 'lucide-react';
import { DryBrushStrike } from './DryBrushStrike';
import { EmblemIcon } from './EmblemIcon';
import { getAudioBlob } from '../store/audioVault';
import { formatDuration, formatRelativeTime } from '../store/foldStore';
import { playPencilStrike, playSkinTick } from '../engine/soundFoley';
import type { BoxViewStyle, FoldNote, FoldSettings, NoteCategory } from '../types/fold';

const CATEGORY_META: Record<NoteCategory, { label: string; dot: string }> = {
  todo: { label: '待办', dot: '#D97757' },
  idea: { label: '灵感', dot: '#5E8264' },
};

interface BoxAndDigestViewProps {
  notes: FoldNote[];
  settings: FoldSettings;
  onChangeViewStyle: (style: BoxViewStyle) => void;
  onToggleTodo: (noteId: string, todoId: string) => void;
  onDeleteNote: (noteId: string) => void;
}

const DigestSpotArt: React.FC = () => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);

    // Flat Matisse sun + sage pebble + borderless folded paper note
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
  onDeleteNote,
}) => {
  const [filter, setFilter] = useState<'all' | NoteCategory>('all');
  const [query, setQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [playingNoteId, setPlayingNoteId] = useState<string | null>(null);
  const [memoryIndex, setMemoryIndex] = useState(0);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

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
        const hay = `${n.title ?? ''} ${n.content} ${n.todos.map((t) => t.text).join(' ')}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [notes, filter, query]);

  const counts = useMemo(() => {
    const todoOpen = notes.reduce((acc, n) => acc + n.todos.filter((t) => !t.done).length, 0);
    const todoDone = notes.reduce((acc, n) => acc + n.todos.filter((t) => t.done).length, 0);
    const totalAudioSec = notes.reduce((acc, n) => acc + (n.audioDurationSec ?? 0), 0);
    return { total: notes.length, todoOpen, todoDone, totalAudioSec };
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

    // Starter sample card gentle playback visual feedback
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

    // Crisp editorial newspaper sheet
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

    // Headline wrapped cleanly
    ctx.fillStyle = '#141413';
    ctx.font = '500 46px "Noto Serif SC", Georgia, serif';
    const quote = `“${leadIdea.slice(0, 44)}”`;
    const lines: string[] = [];
    for (let i = 0; i < quote.length; i += 16) {
      lines.push(quote.slice(i, i + 16));
    }
    lines.forEach((ln, idx) => ctx.fillText(ln, 132, 300 + idx * 68));

    // Recent highlights
    let y = 350 + lines.length * 68;
    notes.slice(0, 5).forEach((n) => {
      ctx.fillStyle = CATEGORY_META[n.category].dot;
      ctx.beginPath();
      ctx.arc(146, y - 10, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3A3733';
      ctx.font = '400 28px "Noto Sans SC", sans-serif';
      const txt = `${CATEGORY_META[n.category].label}｜${(n.title || n.content).slice(0, 26)}`;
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
          {/* Category Filter Underline Tabs (Pure Todo + Idea) */}
          <div className="px-5 pt-2.5 pb-2 flex items-center gap-5 text-[12.5px] border-b border-[#E9E3D6] overflow-x-auto">
            {(['all', 'todo', 'idea'] as const).map((cat) => {
              const active = filter === cat;
              const ideaCount = notes.filter((n) => n.category === 'idea').length;
              const label =
                cat === 'all'
                  ? `全部 ${counts.total}`
                  : cat === 'todo'
                    ? counts.todoOpen > 0
                      ? `待办 ${counts.todoOpen}`
                      : '待办'
                    : ideaCount > 0
                      ? `灵感 ${ideaCount}`
                      : '灵感';
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                    setFilter(cat);
                  }}
                  className={`pb-1.5 shrink-0 relative cursor-pointer transition-colors ${
                    active ? 'text-[#141413] font-semibold' : 'text-[#8C8579]'
                  }`}
                >
                  {label}
                  {active && (
                    <span className="absolute left-0 right-0 -bottom-[9px] h-[2px] bg-[#D97757] rounded-full" />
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
                placeholder="搜一句话、关键词或待办…"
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
                return (
                  <motion.article
                    key={note.id}
                    layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`relative overflow-hidden border rounded-[20px] p-4 space-y-2.5 shadow-[0_6px_18px_-14px_rgba(20,20,19,0.16)] ${
                      note.category === 'idea'
                        ? 'bg-[#F3F6F0] border-[#DCE4D8]'
                        : 'bg-[#FFFDF8] border-[#E5DFD1]'
                    }`}
                  >
                    {note.category === 'idea' && (
                      <span
                        aria-hidden="true"
                        className="font-editorial pointer-events-none select-none absolute right-4 bottom-[-14px] text-[74px] leading-none text-[#5E8264]/12"
                      >
                        “
                      </span>
                    )}
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#8E877B]">
                      <div className="flex items-center gap-1.5">
                        <EmblemIcon
                          id={note.category === 'todo' ? settings.todoEmblemId : settings.ideaEmblemId}
                          size={16}
                        />
                        <span>
                          {cat.label}纸笺 · {formatRelativeTime(note.createdAt)}
                        </span>
                        {note.category === 'todo' && note.dueLabel && (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#D97757]/12 text-[#A64628] text-[10px] font-medium">
                            <Clock className="w-2.5 h-2.5" />
                            {note.dueLabel}
                          </span>
                        )}
                        {note.polishedBy === 'ai' && (
                          <span className="text-[#B85635]">· ✦ AI 精炼</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {note.audioDurationSec ? (
                          <button
                            type="button"
                            onClick={() => handlePlayVoice(note)}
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
                        <button
                          type="button"
                          onClick={() => onDeleteNote(note.id)}
                          aria-label="删除纸笺"
                          className="p-1 text-[#B2AA9E] hover:text-[#B85C54] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {note.title && (
                      <h3 className="font-editorial text-[17px] font-medium text-[#141413] leading-snug">
                        {note.title}
                      </h3>
                    )}

                    {/* Checkable Todos with Animated Dry-Brush Charcoal Strikethrough! */}
                    {note.todos.length > 0 ? (
                      <div className="space-y-2.5 pt-0.5">
                        {note.todos.map((td) => (
                          <button
                            key={td.id}
                            type="button"
                            onClick={() => {
                              playPencilStrike(settings.soundEnabled, settings.hapticsEnabled);
                              onToggleTodo(note.id, td.id);
                            }}
                            className="w-full text-left flex items-center gap-2.5 cursor-pointer group"
                          >
                            <span
                              className={`w-4 h-4 rounded-[5px] flex items-center justify-center text-[10px] shrink-0 transition-colors ${
                                td.done
                                  ? 'bg-[#1F1E1D] text-[#FAF9F5]'
                                  : 'border border-[#BDB5A6] group-hover:border-[#D97757]'
                              }`}
                            >
                              {td.done ? '✓' : ''}
                            </span>
                            <span
                              className={`relative inline-block text-[14px] leading-snug transition-colors ${
                                td.done ? 'text-[#9A9388]' : 'text-[#1F1E1D]'
                              }`}
                            >
                              {td.text}
                              <DryBrushStrike active={td.done} />
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[13.5px] leading-[1.65] text-[#4E4942]">{note.content}</p>
                    )}

                    {note.sourceUrl && (
                      <a
                        href={note.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block text-[11.5px] text-[#52738A] underline underline-offset-4 truncate max-w-full"
                      >
                        {note.sourceUrl}
                      </a>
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
          {/* Private Daily Newspaper */}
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
                  <EmblemIcon id={settings.todoEmblemId} size={15} />
                  <span>
                    已用干笔划掉 <b>{counts.todoDone}</b> 件待办，另有 <b>{counts.todoOpen}</b> 件待完成。
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <EmblemIcon id={settings.ideaEmblemId} size={15} />
                  <span>
                    共沉淀 <b>{notes.filter((n) => n.category === 'idea').length}</b> 条灵感纸笺。
                  </span>
                </div>
              </div>
              <DigestSpotArt />
            </div>
          </div>

          {/* 3-Metric Editorial Rhythm Strip */}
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

          {/* Anti-Graveyard Vintage Memory Card ("盲翻旧念") */}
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
