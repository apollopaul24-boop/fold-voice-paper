import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Check, SlidersHorizontal, X } from 'lucide-react';
import { CatchView } from './components/CatchView';
import { BoxAndDigestView } from './components/BoxAndDigestView';
import { NoteEditorSheet } from './components/NoteEditorSheet';
import { SkinStudioSheet, type StudioTab } from './components/SkinStudioSheet';
import { FoldBrandLockup } from './components/FoldLogoMark';
import { EmblemIcon } from './components/EmblemIcon';
import { getSkinMeta } from './engine/micSkins';
import { getWriteSkinMeta } from './engine/writeSkins';
import { convertNoteCategory, generateDualProposals } from './engine/thoughtOrganizer';
import { playPencilStrike, playSkinTick, playSlipPop } from './engine/soundFoley';
import { useVisualViewport } from './hooks/useVisualViewport';
import { deleteAudioBlob, saveAudioBlob } from './store/audioVault';
import { deletePhotoBlob } from './store/photoVault';
import { loadNotes, loadSettings, saveNotes, saveSettings } from './store/foldStore';
import type {
  AppTab,
  CatchInputMode,
  DualProposals,
  FoldNote,
  FoldSettings,
  IdeaEmblemId,
  MicSkinId,
  NoteCategory,
  TodoEmblemId,
  WriteSkinId,
} from './types/fold';

export function App() {
  const [tab, setTab] = useState<AppTab>('catch');
  const [inputMode, setInputMode] = useState<CatchInputMode>('voice');
  const [notes, setNotes] = useState<FoldNote[]>(() => loadNotes());
  const [settings, setSettings] = useState<FoldSettings>(() => loadSettings());
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioInitialTab, setStudioInitialTab] = useState<StudioTab | null>(null);
  const [retryTranscribeKey, setRetryTranscribeKey] = useState(0);
  const [boxPulseKey, setBoxPulseKey] = useState(0);
  const [activeReminder, setActiveReminder] = useState<FoldNote | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const pendingFlushRef = useRef<(() => void) | null>(null);
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const viewport = useVisualViewport();

  const skin =
    inputMode === 'write'
      ? getWriteSkinMeta(settings.writeSkinId)
      : getSkinMeta(settings.skinId);

  const isBox = tab === 'box';
  const hideNavForKeyboard = !isBox && viewport.keyboardOpen;
  const activeBg = isBox ? '#F5F2EA' : skin.bg;
  const activeInk = isBox ? '#1F1E1D' : skin.ink;
  const activeMuted = isBox ? '#7C756A' : skin.muted;
  const activeBorder = isBox ? 'rgba(140,134,124,0.18)' : skin.surfaceBorder;

  useEffect(() => {
    saveNotes(notes);
  }, [notes]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  // Sync browser/PWA theme-color seamlessly with active Voice or Write skin!
  useEffect(() => {
    const meta = document.getElementById('meta-theme-color');
    if (meta) meta.setAttribute('content', activeBg);
    document.documentElement.style.backgroundColor = activeBg;
    document.body.style.backgroundColor = activeBg;
  }, [activeBg]);

  // Wall-clock reminder checker (also fires immediately upon returning from iOS background!)
  useEffect(() => {
    const checkDueReminders = () => {
      const nowMs = Date.now();
      const dueNote = notesRef.current.find(
        (n) =>
          n.category === 'todo' &&
          !n.isSample &&
          typeof n.dueAt === 'number' &&
          n.dueAt <= nowMs &&
          !n.remindedAt &&
          (n.todos.length === 0 || n.todos.some((t) => !t.done))
      );
      if (!dueNote) return;

      setNotes((prev) =>
        prev.map((n) => (n.id === dueNote.id ? { ...n, remindedAt: nowMs } : n))
      );
      setActiveReminder(dueNote);
      playSlipPop(2, settingsRef.current.soundEnabled, settingsRef.current.hapticsEnabled);
    };

    checkDueReminders();
    const id = window.setInterval(checkDueReminders, 10_000);
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        checkDueReminders();
      }
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', checkDueReminders);
    window.addEventListener('pageshow', checkDueReminders);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', checkDueReminders);
      window.removeEventListener('pageshow', checkDueReminders);
    };
  }, []);

  const updateSettings = (patch: Partial<FoldSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleSelectMicSkin = (id: MicSkinId) => {
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    updateSettings({ skinId: id });
    if (inputMode !== 'voice') setInputMode('voice');
  };

  const handleSelectWriteSkin = (id: WriteSkinId) => {
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    updateSettings({ writeSkinId: id });
    if (inputMode !== 'write') setInputMode('write');
  };

  const handleSelectTodoEmblem = (id: TodoEmblemId) => {
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    updateSettings({ todoEmblemId: id });
  };

  const handleSelectIdeaEmblem = (id: IdeaEmblemId) => {
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    updateSettings({ ideaEmblemId: id });
  };

  const handlePrepareProposals = useCallback(
    async (rawText: string, audioBlob: Blob | null, durationSec: number): Promise<DualProposals> => {
      const audioId = audioBlob
        ? `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
        : undefined;
      return generateDualProposals(rawText, settings, audioId, durationSec || undefined);
    },
    [settings]
  );

  const handleCommitNotes = useCallback(async (slipsToSave: FoldNote[], audioBlob: Blob | null) => {
    if (slipsToSave.length === 0) return;
    if (audioBlob) {
      const linked = slipsToSave.find((s) => s.audioId);
      if (linked?.audioId) {
        await saveAudioBlob(linked.audioId, audioBlob);
      }
    }
    setNotes((prev) => [...slipsToSave, ...prev]);
    setBoxPulseKey((k) => k + 1);
  }, []);

  const handleToggleTodo = (noteId: string, todoId: string) => {
    setNotes((prev) =>
      prev.map((n) =>
        n.id === noteId
          ? {
              ...n,
              todos: n.todos.map((t) => (t.id === todoId ? { ...t, done: !t.done } : t)),
            }
          : n
      )
    );
  };

  const handleCompleteReminderNote = (noteId: string) => {
    playPencilStrike(settings.soundEnabled, settings.hapticsEnabled);
    setNotes((prev) =>
      prev.map((n) =>
        n.id === noteId
          ? { ...n, todos: n.todos.map((t) => ({ ...t, done: true })) }
          : n
      )
    );
    setActiveReminder(null);
  };

  const handleChangeNoteCategory = (noteId: string, target: NoteCategory) => {
    setNotes((prev) => prev.map((n) => (n.id === noteId ? convertNoteCategory(n, target) : n)));
  };

  const handleUpdateNoteDue = (noteId: string, dueLabel?: string, dueAt?: number) => {
    setNotes((prev) =>
      prev.map((n) =>
        n.id === noteId
          ? {
              ...n,
              dueLabel,
              dueAt,
              remindedAt: undefined,
            }
          : n
      )
    );
  };

  const handleUpdateNote = useCallback(
    (noteId: string, updater: FoldNote | ((prev: FoldNote) => FoldNote)) => {
      setNotes((prev) =>
        prev.map((n) => {
          if (n.id !== noteId) return n;
          return typeof updater === 'function' ? updater(n) : updater;
        })
      );
    },
    []
  );

  const handleDeleteNote = (noteId: string) => {
    const target = notes.find((n) => n.id === noteId);
    if (target?.audioId) {
      deleteAudioBlob(target.audioId);
    }
    if (target?.appendices) {
      target.appendices.forEach((app) => {
        if (app.audioId) deleteAudioBlob(app.audioId);
      });
    }
    const legacyCover = (target as (FoldNote & { cover?: { type?: string; photoId?: string } }) | undefined)?.cover;
    if (legacyCover?.type === 'photo' && legacyCover.photoId) {
      deletePhotoBlob(legacyCover.photoId);
    }
    if (target?.photoIds) {
      target.photoIds.forEach((pid) => deletePhotoBlob(pid));
    }
    if (activeReminder?.id === noteId) {
      setActiveReminder(null);
    }
    if (editingNoteId === noteId) {
      setEditingNoteId(null);
    }
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
  };

  const activeEditingNote = editingNoteId ? notes.find((n) => n.id === editingNoteId) ?? null : null;

  const openBoxTab = () => {
    pendingFlushRef.current?.();
    playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
    setTab('box');
  };

  return (
    <div
      className="fixed inset-x-0 top-0 w-full flex justify-center transition-colors duration-300 overflow-hidden"
      style={{
        backgroundColor: activeBg,
        color: activeInk,
        height: viewport.keyboardOpen ? `${viewport.height}px` : '100dvh',
        transform: viewport.offsetTop > 0 ? `translateY(${viewport.offsetTop}px)` : undefined,
      }}
    >
      {/* Centered frameless mobile-first / editorial desktop canvas */}
      <div className="w-full max-w-[460px] h-full flex flex-col min-h-0 relative">
        {/* Top Minimal Header */}
        <header
          className="px-6 pt-[max(14px,env(safe-area-inset-top))] pb-2 flex items-center justify-between shrink-0"
          style={{ color: activeInk }}
        >
          <FoldBrandLockup
            subtitle={!isBox && inputMode === 'write' ? '落纸' : '折声'}
            inkColor={activeInk}
            mutedColor={activeMuted}
            isDark={!isBox && skin.isDark}
            onClick={() => {
              if (tab !== 'catch') {
                playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                setTab('catch');
              }
            }}
          />

          <button
            type="button"
            onClick={() => {
              playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
              setStudioInitialTab(null);
              setStudioOpen(true);
            }}
            className="h-8 inline-flex items-center gap-[6px] px-3 rounded-full text-[11.5px] leading-none border cursor-pointer transition-opacity hover:opacity-90 shrink-0"
            style={{
              borderColor: activeBorder,
              backgroundColor: isBox ? '#FAF9F5' : skin.surface,
              color: activeInk,
            }}
          >
            <span
              className="w-[9px] h-[9px] rounded-full border border-black/10 shrink-0"
              style={{ backgroundColor: skin.swatchSecondary }}
            />
            <span className="inline-flex items-center leading-none translate-y-[0.5px] whitespace-nowrap">
              {skin.id} · 画室
            </span>
            <SlidersHorizontal className="w-[12px] h-[12px] opacity-70 shrink-0" />
          </button>
        </header>

        {/* Restrained In-App Due Reminder Floating Card (also triggers when returning from background) */}
        <AnimatePresence>
          {activeReminder && (
            <motion.div
              key={activeReminder.id}
              initial={{ opacity: 0, y: -14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.96 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="absolute left-5 right-5 top-[max(62px,calc(env(safe-area-inset-top)+52px))] z-40 rounded-[20px] px-4 py-3 border shadow-[0_14px_34px_-12px_rgba(20,20,19,0.28)] flex items-start justify-between gap-3 bg-[#FFFDF8] text-[#141413] border-[#E0D4C0]"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="mt-0.5 shrink-0">
                  <EmblemIcon id={settings.todoEmblemId} size={18} />
                </span>
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#B14E2E]">
                    <Bell className="w-3 h-3" />
                    <span>到点提醒{activeReminder.dueLabel ? ` · ${activeReminder.dueLabel}` : ''}</span>
                  </div>
                  <p className="font-editorial text-[14.5px] leading-snug text-[#141413] mt-0.5 line-clamp-2">
                    {activeReminder.content}
                  </p>
                  <div className="flex items-center gap-2 mt-2">
                    <button
                      type="button"
                      onClick={() => handleCompleteReminderNote(activeReminder.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#181715] text-[#FAF9F5] cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                      已完成
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveReminder(null);
                        setTab('box');
                      }}
                      className="px-2.5 py-1 rounded-full text-[11px] bg-[#F1EDE4] text-[#5C554B] cursor-pointer"
                    >
                      去纸盒查看
                    </button>
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label="关闭提醒"
                onClick={() => setActiveReminder(null)}
                className="p-1 text-[#9A9388] hover:text-[#141413] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Active View */}
        {tab === 'catch' ? (
          <CatchView
            inputMode={inputMode}
            onChangeInputMode={setInputMode}
            settings={settings}
            keyboardOpen={viewport.keyboardOpen}
            pendingFlushRef={pendingFlushRef}
            onPrepareProposals={handlePrepareProposals}
            onCommitNotes={handleCommitNotes}
            onOpenBox={openBoxTab}
            onOpenVoiceSettings={() => {
              playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
              setStudioInitialTab('audio');
              setStudioOpen(true);
            }}
            retryTranscribeKey={retryTranscribeKey}
          />
        ) : (
          <BoxAndDigestView
            notes={notes}
            settings={settings}
            onChangeViewStyle={(boxViewStyle) => updateSettings({ boxViewStyle })}
            onToggleTodo={handleToggleTodo}
            onChangeCategory={handleChangeNoteCategory}
            onUpdateNoteDue={handleUpdateNoteDue}
            onOpenNote={(noteId) => {
              playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
              setEditingNoteId(noteId);
            }}
          />
        )}

        {/* Pure 2-Tab Editorial Bottom Nav */}
        {!hideNavForKeyboard && (
          <nav
            className="shrink-0 grid grid-cols-2 border-t pt-2.5 pb-[max(12px,env(safe-area-inset-bottom))] text-[12.5px] transition-colors"
            style={{ borderColor: activeBorder, backgroundColor: activeBg }}
          >
            <button
              type="button"
              onClick={() => {
                if (tab !== 'catch') {
                  playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
                  setTab('catch');
                }
              }}
              className="flex flex-col items-center gap-1 cursor-pointer"
              style={{ color: tab === 'catch' ? (isBox ? '#C15F3C' : skin.accent) : activeMuted }}
            >
              <span className={tab === 'catch' ? 'font-medium' : ''}>
                捕念 · <span className="font-editorial">Catch</span>
              </span>
              <span
                className="w-1 h-1 rounded-full transition-opacity"
                style={{
                  backgroundColor: isBox ? '#C15F3C' : skin.accent,
                  opacity: tab === 'catch' ? 1 : 0,
                }}
              />
            </button>

            <button
              type="button"
              onClick={() => {
                if (tab !== 'box') {
                  openBoxTab();
                }
              }}
              className="relative flex flex-col items-center gap-1 cursor-pointer"
              style={{ color: tab === 'box' ? '#C15F3C' : activeMuted }}
            >
              {boxPulseKey > 0 && (
                <motion.span
                  key={`ring-${boxPulseKey}`}
                  initial={{ scale: 0.75, opacity: 0.7 }}
                  animate={{ scale: 1.55, opacity: 0 }}
                  transition={{ duration: 0.55, ease: 'easeOut' }}
                  className="pointer-events-none absolute -top-1 w-24 h-7 rounded-full border"
                  style={{ borderColor: isBox ? '#D97757' : skin.accent }}
                />
              )}

              <motion.span
                key={`catch-${boxPulseKey}`}
                initial={boxPulseKey > 0 ? { scale: 1 } : false}
                animate={boxPulseKey > 0 ? { scale: [1, 1.15, 0.96, 1] } : undefined}
                transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                className={tab === 'box' ? 'font-medium' : ''}
              >
                纸盒 · <span className="font-editorial">Box</span>
                <span
                  className="ml-1 text-[10.5px] tabular-nums transition-colors"
                  style={{
                    color: boxPulseKey > 0 && tab === 'catch' ? skin.accent : undefined,
                    opacity: boxPulseKey > 0 && tab === 'catch' ? 1 : 0.65,
                  }}
                >
                  {notes.length}
                </span>
              </motion.span>
              <span
                className="w-1 h-1 rounded-full transition-opacity"
                style={{
                  backgroundColor: '#C15F3C',
                  opacity: tab === 'box' ? 1 : 0,
                }}
              />
            </button>
          </nav>
        )}
      </div>

      {/* N05 Note Editorial Precision Sheet (inherits active stage skin 100%) */}
      <AnimatePresence>
        {activeEditingNote && (
          <NoteEditorSheet
            key={activeEditingNote.id}
            note={activeEditingNote}
            skin={skin}
            settings={settings}
            onUpdateNote={handleUpdateNote}
            onDeleteNote={handleDeleteNote}
            onClose={() => setEditingNoteId(null)}
          />
        )}
      </AnimatePresence>

      {/* 4-Tab Studio */}
      <SkinStudioSheet
        open={studioOpen}
        onClose={() => {
          setStudioOpen(false);
          setStudioInitialTab(null);
        }}
        activeMode={inputMode}
        initialTab={studioInitialTab}
        settings={settings}
        onUpdateSettings={updateSettings}
        onSelectMicSkin={handleSelectMicSkin}
        onSelectWriteSkin={handleSelectWriteSkin}
        onSelectTodoEmblem={handleSelectTodoEmblem}
        onSelectIdeaEmblem={handleSelectIdeaEmblem}
        onPasscodeVerified={() => setRetryTranscribeKey((k) => k + 1)}
      />
    </div>
  );
}

export default App;
