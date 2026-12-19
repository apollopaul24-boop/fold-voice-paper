import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { SlidersHorizontal } from 'lucide-react';
import { CatchView } from './components/CatchView';
import { BoxAndDigestView } from './components/BoxAndDigestView';
import { SkinStudioSheet, type StudioTab } from './components/SkinStudioSheet';
import { FoldBrandLockup } from './components/FoldLogoMark';
import { getSkinMeta } from './engine/micSkins';
import { getWriteSkinMeta } from './engine/writeSkins';
import { generateDualProposals } from './engine/thoughtOrganizer';
import { playSkinTick } from './engine/soundFoley';
import { useVisualViewport } from './hooks/useVisualViewport';
import { deleteAudioBlob, saveAudioBlob } from './store/audioVault';
import { loadNotes, loadSettings, saveNotes, saveSettings } from './store/foldStore';
import type {
  AppTab,
  CatchInputMode,
  DualProposals,
  FoldNote,
  FoldSettings,
  IdeaEmblemId,
  MicSkinId,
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
  const pendingFlushRef = useRef<(() => void) | null>(null);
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

  // Stage 1: Turn voice OR written note into Dual Proposals (Todo vs Idea) so user picks one!
  const handlePrepareProposals = useCallback(
    async (rawText: string, audioBlob: Blob | null, durationSec: number): Promise<DualProposals> => {
      const audioId = audioBlob
        ? `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
        : undefined;
      return generateDualProposals(rawText, settings, audioId, durationSec || undefined);
    },
    [settings]
  );

  // Stage 2: Commit the finalized note to Box + IndexedDB audio vault + trigger Box catch pulse!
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

  const handleDeleteNote = (noteId: string) => {
    const target = notes.find((n) => n.id === noteId);
    if (target?.audioId) {
      deleteAudioBlob(target.audioId);
    }
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
  };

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

        {/* Active View */}
        {tab === 'catch' ? (
          <CatchView
            inputMode={inputMode}
            onChangeInputMode={setInputMode}
            settings={settings}
            keyboardOpen={viewport.keyboardOpen}
            latestNote={notes[0]}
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
            onDeleteNote={handleDeleteNote}
          />
        )}

        {/* Pure 2-Tab Editorial Bottom Nav (gracefully yields while mobile soft keyboard is up!) */}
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

      {/* 4-Tab Studio (M11–M20 Mic + W11–W20 Write + T01–T10/I01–I10 Emblems + Cloud Voice Engine) */}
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
