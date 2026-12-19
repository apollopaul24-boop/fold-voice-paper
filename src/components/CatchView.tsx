import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUp, Lock, Play, Sparkles } from 'lucide-react';
import { MicStageCanvas } from './MicStageCanvas';
import { ShuffleDeckStage } from './ShuffleDeckStage';
import { WriteStageView } from './WriteStageView';
import { EditorialModeRail } from './EditorialModeRail';
import { EmblemIcon } from './EmblemIcon';
import { getSkinMeta } from '../engine/micSkins';
import { getWriteSkinMeta } from '../engine/writeSkins';
import { VoiceCaptureEngine } from '../engine/voiceCapture';
import { buildDualProposalsFromCloud, transcribeAudioCloud } from '../engine/cloudTranscribe';
import { detectLiveHints, extractTodosFromClause } from '../engine/thoughtOrganizer';
import {
  playBoxCatch,
  playCancelSweep,
  playCardShuffle,
  playPaperFold,
  playPressThock,
  playSkinTick,
  playSlipPop,
  playStartRecord,
} from '../engine/soundFoley';
import { formatDuration } from '../store/foldStore';
import type {
  CatchInputMode,
  DualProposals,
  FoldNote,
  FoldSettings,
  NoteCategory,
} from '../types/fold';

const DEMO_UTTERANCES = [
  '明天上午十点记得给房东转水电费，别又拖到周末',
  '大风刮过的时候，整条街突然安静了下来',
  '周末早起去楼下烘焙店买刚出炉的肉桂卷，顺路逛逛旧书店',
];

interface CatchViewProps {
  inputMode: CatchInputMode;
  onChangeInputMode: (mode: CatchInputMode) => void;
  settings: FoldSettings;
  keyboardOpen: boolean;
  latestNote?: FoldNote;
  pendingFlushRef: React.MutableRefObject<(() => void) | null>;
  onPrepareProposals: (rawText: string, audioBlob: Blob | null, durationSec: number) => Promise<DualProposals>;
  onCommitNotes: (notes: FoldNote[], audioBlob: Blob | null) => Promise<void>;
  onOpenBox: () => void;
  onOpenVoiceSettings: () => void;
  retryTranscribeKey: number;
}

export const CatchView: React.FC<CatchViewProps> = ({
  inputMode,
  onChangeInputMode,
  settings,
  keyboardOpen,
  latestNote,
  pendingFlushRef,
  onPrepareProposals,
  onCommitNotes,
  onOpenBox,
  onOpenVoiceSettings,
  retryTranscribeKey,
}) => {
  const skin =
    inputMode === 'write' ? getWriteSkinMeta(settings.writeSkinId) : getSkinMeta(settings.skinId);

  const voiceRef = useRef<VoiceCaptureEngine | null>(null);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [liveLevel, setLiveLevel] = useState(0);
  const [liveText, setLiveText] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [needsPasscodeRetry, setNeedsPasscodeRetry] = useState(false);
  const [justFoldedBanner, setJustFoldedBanner] = useState<string | null>(null);
  const [demoRunning, setDemoRunning] = useState(false);

  // Preserve captured audio if passcode verification is required so the user never loses a recording!
  const pendingRetryAudioRef = useRef<{
    audioBlob: Blob;
    mimeType: string;
    durationSec: number;
    fallbackTranscript: string;
  } | null>(null);

  // Fullscreen writing draft preserved when toggling between Mic and Write
  const [writeDraft, setWriteDraft] = useState('');
  const [liveModePullY, setLiveModePullY] = useState(0);
  const [isDraggingMode, setIsDraggingMode] = useState(false);
  const dismissWriteKeyboardRef = useRef<(() => boolean) | null>(null);
  const modeWheelLockRef = useRef(0);
  const modeGestureRef = useRef<{
    active: boolean;
    startedY: number;
    startedX: number;
    startedAt: number;
    claimedVertical: boolean;
    lastRawDy: number;
  }>({
    active: false,
    startedY: 0,
    startedX: 0,
    startedAt: 0,
    claimedVertical: false,
    lastRawDy: 0,
  });
  const inputModeRef = useRef<CatchInputMode>(inputMode);
  inputModeRef.current = inputMode;

  // A13 Fan Shuffle Deck state + FULL-WINDOW vertical swipe capture!
  const [proposals, setProposals] = useState<DualProposals | null>(null);
  const [proposalOrigin, setProposalOrigin] = useState<CatchInputMode>('voice');
  const [activeKind, setActiveKind] = useState<NoteCategory>('todo');
  const [pendingAudioBlob, setPendingAudioBlob] = useState<Blob | null>(null);
  const [flushingToBox, setFlushingToBox] = useState(false);
  const [liveSwipeY, setLiveSwipeY] = useState(0);
  const [isDraggingDeck, setIsDraggingDeck] = useState(false);

  const deckRootRef = useRef<HTMLDivElement | null>(null);
  const deckEditingRef = useRef(false);
  const wheelLockRef = useRef(0);
  const gestureRef = useRef<{
    active: boolean;
    startedY: number;
    startedX: number;
    startedAt: number;
    claimedVertical: boolean;
    lastRawDy: number;
  }>({
    active: false,
    startedY: 0,
    startedX: 0,
    startedAt: 0,
    claimedVertical: false,
    lastRawDy: 0,
  });

  const demoIndexRef = useRef(0);
  const demoTimerRef = useRef(0);
  const proposalsRef = useRef<DualProposals | null>(null);
  const activeKindRef = useRef<NoteCategory>('todo');
  const pendingAudioRef = useRef<Blob | null>(null);

  proposalsRef.current = proposals;
  activeKindRef.current = activeKind;
  pendingAudioRef.current = pendingAudioBlob;

  if (!voiceRef.current) {
    voiceRef.current = new VoiceCaptureEngine();
  }

  const hasProposals = proposals !== null && !recording;

  // Full-window vertical paper-draw gesture between Voice ("口述") & Write ("落纸"):
  // - On Voice stage: swipe UP anywhere in the window (even right over the mic!) -> draws Write sheet up!
  // - On Write stage: Two-stage silky swipe DOWN:
  //     1) If keyboard/textarea is open -> first swipe-down gracefully dismisses keyboard & springs stationery to center!
  //     2) If keyboard is already closed -> swipe-down returns smoothly to Voice stage!
  useEffect(() => {
    if (hasProposals || recording || transcribing) {
      setLiveModePullY(0);
      setIsDraggingMode(false);
      return;
    }

    const dampMode = (dy: number) => {
      const sign = Math.sign(dy);
      const abs = Math.abs(dy);
      const favorable =
        (inputModeRef.current === 'voice' && dy < 0) || (inputModeRef.current === 'write' && dy > 0);
      const scale = favorable ? 1.0 : 0.22;
      return sign * Math.min(108, Math.pow(abs, 0.88) * 1.1 * scale);
    };

    const isBlockedControl = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      if (target.closest('[role="dialog"], header, nav')) return true;
      // Allow vertical swipe-to-draw right across the hero mic & stationery canvases!
      if (target.closest('[data-mic-hero="true"], [data-write-art="true"]')) return false;
      return Boolean(target.closest('button, a'));
    };

    const canScrollWriteTextarea = (target: EventTarget | null, dy: number) => {
      if (!(target instanceof HTMLElement)) return false;
      const ta = target.closest('textarea') as HTMLTextAreaElement | null;
      if (!ta) return false;
      if (ta.scrollHeight <= ta.clientHeight + 2) return false;
      if (dy < 0 && ta.scrollTop + ta.clientHeight < ta.scrollHeight - 2) return true;
      if (dy > 0 && ta.scrollTop > 2) return true;
      return false;
    };

    const startModeGesture = (x: number, y: number, target: EventTarget | null) => {
      if (isBlockedControl(target)) return;
      modeGestureRef.current = {
        active: true,
        startedY: y,
        startedX: x,
        startedAt: performance.now(),
        claimedVertical: false,
        lastRawDy: 0,
      };
    };

    const moveModeGesture = (x: number, y: number, target: EventTarget | null, prevent?: () => void) => {
      const g = modeGestureRef.current;
      if (!g.active) return;
      const dx = x - g.startedX;
      const dy = y - g.startedY;

      if (!g.claimedVertical) {
        if (Math.abs(dy) < 12) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.1) {
          g.active = false;
          return;
        }
        if (canScrollWriteTextarea(target, dy)) {
          g.active = false;
          return;
        }
        g.claimedVertical = true;
        setIsDraggingMode(true);
      }

      prevent?.();
      g.lastRawDy = dy;
      setLiveModePullY(dampMode(dy));
    };

    const endModeGesture = () => {
      const g = modeGestureRef.current;
      if (!g.active) return;
      g.active = false;

      if (g.claimedVertical) {
        const dt = Math.max(16, performance.now() - g.startedAt);
        const velocity = g.lastRawDy / dt; // px/ms
        const dy = g.lastRawDy;
        const curr = inputModeRef.current;

        // Swallow trailing synthetic click on mic/stationery after a vertical draw gesture
        const swallowClick = (ev: MouseEvent) => {
          ev.stopPropagation();
          ev.preventDefault();
        };
        window.addEventListener('click', swallowClick, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener('click', swallowClick, { capture: true }), 90);

        if (curr === 'voice' && (dy < -36 || velocity < -0.24)) {
          playCardShuffle('up', settings.soundEnabled, settings.hapticsEnabled);
          onChangeInputMode('write');
        } else if (curr === 'write' && (dy > 26 || velocity > 0.22)) {
          // Two-stage silky swipe-down:
          // Stage 1: dismiss keyboard first (stationery springs back to stage center);
          // Stage 2: when keyboard is closed, return to Voice stage!
          const consumedByKeyboard = dismissWriteKeyboardRef.current?.() ?? false;
          if (!consumedByKeyboard && (dy > 36 || velocity > 0.24)) {
            playCardShuffle('down', settings.soundEnabled, settings.hapticsEnabled);
            onChangeInputMode('voice');
          }
        }
      }

      setIsDraggingMode(false);
      setLiveModePullY(0);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      startModeGesture(e.touches[0].clientX, e.touches[0].clientY, e.target);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      moveModeGesture(e.touches[0].clientX, e.touches[0].clientY, e.target, () => e.preventDefault());
    };
    const onTouchEnd = () => endModeGesture();

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      startModeGesture(e.clientX, e.clientY, e.target);
    };
    const onMouseMove = (e: MouseEvent) => {
      moveModeGesture(e.clientX, e.clientY, e.target);
    };
    const onMouseUp = () => endModeGesture();

    const onWheel = (e: WheelEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('[role="dialog"]')) return;
      if (e.target instanceof HTMLElement && e.target.closest('textarea')) return;
      const now = Date.now();
      if (now - modeWheelLockRef.current < 480) return;
      if (Math.abs(e.deltaY) < 28) return;

      if (inputModeRef.current === 'voice' && e.deltaY > 28) {
        modeWheelLockRef.current = now;
        playCardShuffle('up', settings.soundEnabled, settings.hapticsEnabled);
        onChangeInputMode('write');
      } else if (inputModeRef.current === 'write' && e.deltaY < -28) {
        modeWheelLockRef.current = now;
        const consumed = dismissWriteKeyboardRef.current?.() ?? false;
        if (!consumed) {
          playCardShuffle('down', settings.soundEnabled, settings.hapticsEnabled);
          onChangeInputMode('voice');
        }
      }
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('wheel', onWheel, { passive: true });

    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('wheel', onWheel);
    };
  }, [hasProposals, recording, transcribing, settings.soundEnabled, settings.hapticsEnabled, onChangeInputMode]);

  // Full-window swipe-up (to Idea) & swipe-down (back to Todo) across the ENTIRE stage!
  useEffect(() => {
    if (!hasProposals || flushingToBox) {
      setLiveSwipeY(0);
      setIsDraggingDeck(false);
      return;
    }

    if (!deckRootRef.current) return;

    const damp = (dy: number) => {
      const sign = Math.sign(dy);
      const abs = Math.abs(dy);
      // Slight extra resistance in the non-flip direction, silky travel in the flip direction
      const favorable = (activeKindRef.current === 'todo' && dy < 0) || (activeKindRef.current === 'idea' && dy > 0);
      const scale = favorable ? 1.0 : 0.32;
      return sign * Math.min(115, Math.pow(abs, 0.88) * 1.12 * scale);
    };

    const isInteractiveControl = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      return Boolean(target.closest('button, a, header, nav, [role="dialog"]'));
    };

    const canScrollTextarea = (target: EventTarget | null, dy: number) => {
      if (!(target instanceof HTMLElement)) return false;
      const ta = target.closest('textarea') as HTMLTextAreaElement | null;
      if (!ta) return false;
      if (ta.scrollHeight <= ta.clientHeight + 2) return false;
      if (dy < 0 && ta.scrollTop + ta.clientHeight < ta.scrollHeight - 2) return true;
      if (dy > 0 && ta.scrollTop > 2) return true;
      return false;
    };

    const startGesture = (x: number, y: number, target: EventTarget | null) => {
      if (isInteractiveControl(target)) return;
      gestureRef.current = {
        active: true,
        startedY: y,
        startedX: x,
        startedAt: performance.now(),
        claimedVertical: false,
        lastRawDy: 0,
      };
    };

    const moveGesture = (x: number, y: number, target: EventTarget | null, prevent?: () => void) => {
      const g = gestureRef.current;
      if (!g.active) return;
      const dx = x - g.startedX;
      const dy = y - g.startedY;

      if (!g.claimedVertical) {
        if (Math.abs(dy) < 10) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.15) {
          g.active = false;
          return;
        }
        if (canScrollTextarea(target, dy)) {
          g.active = false;
          return;
        }
        g.claimedVertical = true;
        setIsDraggingDeck(true);
        // Blur active input if user intentionally drags to shuffle cards
        if (document.activeElement instanceof HTMLElement && document.activeElement.tagName === 'TEXTAREA') {
          document.activeElement.blur();
        }
      }

      prevent?.();
      g.lastRawDy = dy;
      setLiveSwipeY(damp(dy));
    };

    const endGesture = () => {
      const g = gestureRef.current;
      if (!g.active) return;
      g.active = false;

      if (g.claimedVertical) {
        const dt = Math.max(16, performance.now() - g.startedAt);
        const velocity = g.lastRawDy / dt; // px/ms
        const dy = g.lastRawDy;
        const curr = activeKindRef.current;

        // Prevent a trailing synthetic click on the back card right after a full-window drag
        const swallowClick = (ev: MouseEvent) => {
          ev.stopPropagation();
          ev.preventDefault();
        };
        window.addEventListener('click', swallowClick, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener('click', swallowClick, { capture: true }), 80);

        if (curr === 'todo' && (dy < -32 || velocity < -0.24)) {
          playCardShuffle('up', settings.soundEnabled, settings.hapticsEnabled);
          setActiveKind('idea');
        } else if (curr === 'idea' && (dy > 32 || velocity > 0.24)) {
          playCardShuffle('down', settings.soundEnabled, settings.hapticsEnabled);
          setActiveKind('todo');
        }
      }

      setIsDraggingDeck(false);
      setLiveSwipeY(0);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      startGesture(e.touches[0].clientX, e.touches[0].clientY, e.target);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      moveGesture(e.touches[0].clientX, e.touches[0].clientY, e.target, () => e.preventDefault());
    };
    const onTouchEnd = () => endGesture();

    // Mouse drag support anywhere in the ENTIRE browser window (including side margins!)
    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      startGesture(e.clientX, e.clientY, e.target);
    };
    const onMouseMove = (e: MouseEvent) => {
      moveGesture(e.clientX, e.clientY, e.target);
    };
    const onMouseUp = () => endGesture();

    // Desktop trackpad / wheel support anywhere in the ENTIRE browser window
    const onWheel = (e: WheelEvent) => {
      if (deckEditingRef.current) return;
      if (e.target instanceof HTMLElement && e.target.closest('[role="dialog"]')) return;
      const now = Date.now();
      if (now - wheelLockRef.current < 420) return;
      if (Math.abs(e.deltaY) < 22) return;
      if (activeKindRef.current === 'todo' && e.deltaY > 22) {
        wheelLockRef.current = now;
        playCardShuffle('up', settings.soundEnabled, settings.hapticsEnabled);
        setActiveKind('idea');
      } else if (activeKindRef.current === 'idea' && e.deltaY < -22) {
        wheelLockRef.current = now;
        playCardShuffle('down', settings.soundEnabled, settings.hapticsEnabled);
        setActiveKind('todo');
      }
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('wheel', onWheel, { passive: true });

    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('wheel', onWheel);
    };
  }, [hasProposals, flushingToBox, settings.soundEnabled, settings.hapticsEnabled]);

  // Switching directly to Box tab gently preserves the currently foregrounded A13 card
  useEffect(() => {
    pendingFlushRef.current = () => {
      if (proposalsRef.current) {
        const chosen =
          activeKindRef.current === 'todo' ? proposalsRef.current.todo : proposalsRef.current.idea;
        const blob = pendingAudioRef.current;
        setProposals(null);
        setPendingAudioBlob(null);
        void onCommitNotes([chosen], blob);
      }
    };
    return () => {
      pendingFlushRef.current = null;
    };
  }, [onCommitNotes, pendingFlushRef]);

  useEffect(() => {
    if (!recording) {
      setElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [recording]);

  useEffect(() => {
    return () => {
      voiceRef.current?.cancel();
      window.clearInterval(demoTimerRef.current);
    };
  }, []);

  const liveHints = useMemo(() => detectLiveHints(liveText), [liveText]);

  const showFoldedToast = (msg: string) => {
    setJustFoldedBanner(msg);
    window.setTimeout(() => {
      setJustFoldedBanner((curr) => (curr === msg ? null : curr));
    }, 2400);
  };

  const commitActiveCardToBox = () => {
    if (!proposalsRef.current || flushingToBox) return;
    const chosen =
      activeKindRef.current === 'todo' ? proposalsRef.current.todo : proposalsRef.current.idea;
    const blob = pendingAudioRef.current;

    setFlushingToBox(true);
    playPaperFold(settings.soundEnabled, settings.hapticsEnabled);

    window.setTimeout(async () => {
      playBoxCatch(settings.soundEnabled, settings.hapticsEnabled);
      await onCommitNotes([chosen], blob);
      showFoldedToast(chosen.category === 'todo' ? '已将待办签收进纸盒' : '已将灵感签收进纸盒');
    }, 240);

    window.setTimeout(() => {
      setProposals(null);
      setPendingAudioBlob(null);
      setFlushingToBox(false);
    }, 450);
  };

  const discardProposals = () => {
    playCancelSweep(settings.soundEnabled, settings.hapticsEnabled);
    setProposals(null);
    setPendingAudioBlob(null);
    setFlushingToBox(false);
  };

  const restartCapture = async () => {
    const origin = proposalOrigin;
    setProposals(null);
    setPendingAudioBlob(null);
    setFlushingToBox(false);

    if (origin === 'write') {
      playSkinTick(settings.soundEnabled, settings.hapticsEnabled);
      onChangeInputMode('write');
      return;
    }

    onChangeInputMode('voice');
    setStatusNotice(null);
    setNeedsPasscodeRetry(false);
    pendingRetryAudioRef.current = null;
    setLiveText('');
    setRecording(true);
    playStartRecord(settings.soundEnabled, settings.hapticsEnabled);

    await voiceRef.current!.start({
      onTranscript: (txt) => setLiveText(txt),
      onLevel: (lvl) => setLiveLevel(lvl),
      onStatusNote: (msg) => setStatusNotice(msg),
    });
  };

  const startRecording = async () => {
    if (transcribing) return;
    setStatusNotice(null);
    setNeedsPasscodeRetry(false);
    pendingRetryAudioRef.current = null;
    setLiveText('');
    setRecording(true);
    playStartRecord(settings.soundEnabled, settings.hapticsEnabled);

    await voiceRef.current!.start({
      onTranscript: (txt) => setLiveText(txt),
      onLevel: (lvl) => setLiveLevel(lvl),
      onStatusNote: (msg) => setStatusNotice(msg),
    });
  };

  const openProposalsDeck = (dual: DualProposals, audioBlob: Blob | null, origin: CatchInputMode) => {
    setLiveText('');
    setFlushingToBox(false);
    setPendingAudioBlob(audioBlob);
    setProposalOrigin(origin);
    setProposals(dual);
    setActiveKind(dual.recommended || 'todo');
    playSlipPop(2, settings.soundEnabled, settings.hapticsEnabled);
  };

  const processCapturedAudio = async (
    audioBlob: Blob | null,
    mimeType: string,
    durationSec: number,
    fallbackTranscript: string
  ) => {
    // Prefer cloud multimodal transcription (Gemini Flash / SenseVoice) whenever we have real recorded audio
    if (audioBlob && audioBlob.size > 0 && settings.voiceEngine !== 'local') {
      setTranscribing(true);
      setStatusNotice(null);
      setNeedsPasscodeRetry(false);

      const cloud = await transcribeAudioCloud({
        audioBlob,
        mimeType,
        durationSec,
        preferredEngine: settings.voiceEngine,
        passcode: settings.accessPasscode,
        apiBaseUrl: settings.cloudApiBaseUrl,
      });

      setTranscribing(false);

      if (cloud.ok) {
        pendingRetryAudioRef.current = null;
        const audioId = `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const dual = buildDualProposalsFromCloud(cloud, settings, audioId, durationSec || undefined);
        openProposalsDeck(dual, audioBlob, 'voice');
        return;
      }

      if (cloud.code === 'INVALID_PASSCODE') {
        // Hold onto the recorded audio so after entering passcode we transcribe immediately with zero loss!
        pendingRetryAudioRef.current = { audioBlob, mimeType, durationSec, fallbackTranscript };
        setNeedsPasscodeRetry(true);
        setStatusNotice('需先填入专属暗号解锁云端转写（刚才这段原声已为你暂存，不会丢失）');
        return;
      }

      // If backend simply has no key configured yet, fall back gracefully to local transcript or whisper notice
      if (cloud.code !== 'NO_PROVIDER') {
        setStatusNotice(cloud.message);
      }
    }

    if (!fallbackTranscript && !audioBlob) {
      setStatusNotice('未识别到文字，可上滑切「落纸」或点左下「演示说一句」体验');
      return;
    }

    const textToSave = fallbackTranscript || `一段 ${formatDuration(durationSec)} 的原声语音纸笺`;
    const dual = await onPrepareProposals(textToSave, audioBlob, durationSec);
    openProposalsDeck(dual, audioBlob, 'voice');
  };

  // Auto-retry preserved recording right after the user verifies their passcode in Studio!
  useEffect(() => {
    if (retryTranscribeKey <= 0 || !pendingRetryAudioRef.current) return;
    const saved = pendingRetryAudioRef.current;
    pendingRetryAudioRef.current = null;
    setNeedsPasscodeRetry(false);
    void processCapturedAudio(saved.audioBlob, saved.mimeType, saved.durationSec, saved.fallbackTranscript);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryTranscribeKey]);

  const finishRecording = async () => {
    if (demoRunning) {
      window.clearInterval(demoTimerRef.current);
      setDemoRunning(false);
    }
    const res = await voiceRef.current!.stop();
    setRecording(false);
    setLiveLevel(0);

    const finalTranscript = (res.transcript || liveText).trim();
    await processCapturedAudio(res.audioBlob, res.mimeType, res.durationSec, finalTranscript);
  };

  const cancelRecording = () => {
    window.clearInterval(demoTimerRef.current);
    setDemoRunning(false);
    voiceRef.current?.cancel();
    setRecording(false);
    setLiveLevel(0);
    setLiveText('');
    setStatusNotice(null);
    playCancelSweep(settings.soundEnabled, settings.hapticsEnabled);
  };

  // Fullscreen Write Stage submission -> opens A13 Shuffle Deck directly!
  const handleSubmitWrite = async (rawText: string) => {
    const dual = await onPrepareProposals(rawText, null, 0);
    setWriteDraft('');
    setFlushingToBox(false);
    setPendingAudioBlob(null);
    setProposalOrigin('write');
    setProposals(dual);
    setActiveKind('todo');
    playSlipPop(2, settings.soundEnabled, settings.hapticsEnabled);
  };

  const runDemoSpeech = async () => {
    if (recording) return;
    setStatusNotice(null);
    setDemoRunning(true);
    setRecording(true);
    playStartRecord(settings.soundEnabled, settings.hapticsEnabled);

    const sample = DEMO_UTTERANCES[demoIndexRef.current % DEMO_UTTERANCES.length];
    demoIndexRef.current += 1;
    let cursor = 0;

    demoTimerRef.current = window.setInterval(() => {
      cursor += 2;
      const chunk = sample.slice(0, cursor);
      setLiveText(chunk);
      setLiveLevel(0.28 + Math.random() * 0.62);
      if (cursor >= sample.length) {
        window.clearInterval(demoTimerRef.current);
        window.setTimeout(async () => {
          setDemoRunning(false);
          setRecording(false);
          setLiveLevel(0);
          const dual = await onPrepareProposals(sample, null, 9);
          setLiveText('');
          setFlushingToBox(false);
          setPendingAudioBlob(null);
          setProposalOrigin('voice');
          setProposals(dual);
          setActiveKind('todo');
          playSlipPop(2, settings.soundEnabled, settings.hapticsEnabled);
        }, 520);
      }
    }, 105);
  };

  const handleUpdateTodo = (patch: { content?: string; dueLabel?: string }) => {
    setProposals((prev) => {
      if (!prev) return prev;
      const nextContent = patch.content ?? prev.todo.content;
      const nextTodos =
        patch.content !== undefined ? extractTodosFromClause(nextContent) : prev.todo.todos;
      return {
        ...prev,
        todo: {
          ...prev.todo,
          content: nextContent,
          dueLabel: 'dueLabel' in patch ? patch.dueLabel : prev.todo.dueLabel,
          todos: nextTodos.length > 0 ? nextTodos : prev.todo.todos,
        },
      };
    });
  };

  const handleUpdateIdea = (patch: { title?: string; content?: string }) => {
    setProposals((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        idea: {
          ...prev.idea,
          title: 'title' in patch ? patch.title : prev.idea.title,
          content: patch.content ?? prev.idea.content,
        },
      };
    });
  };

  const formatTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  // Fullscreen Write Stage when user is in 'write' mode and not currently shuffling cards
  if (inputMode === 'write' && !hasProposals && !recording) {
    return (
      <WriteStageView
        settings={settings}
        draft={writeDraft}
        keyboardOpen={keyboardOpen}
        liveModePullY={liveModePullY}
        isDraggingMode={isDraggingMode}
        dismissKeyboardRef={dismissWriteKeyboardRef}
        onDraftChange={setWriteDraft}
        onSwitchToVoice={() => {
          playCardShuffle('down', settings.soundEnabled, settings.hapticsEnabled);
          onChangeInputMode('voice');
        }}
        onSubmitWrite={handleSubmitWrite}
      />
    );
  }

  const voiceUpProgress =
    !hasProposals && !recording && !transcribing ? Math.max(0, Math.min(1, -liveModePullY / 64)) : 0;

  return (
    <motion.div
      ref={deckRootRef}
      initial={false}
      animate={{
        y: !hasProposals && !recording && !transcribing ? liveModePullY * 0.44 : 0,
        opacity: !hasProposals && !recording && !transcribing ? 1 - voiceUpProgress * 0.16 : 1,
      }}
      transition={
        isDraggingMode
          ? { type: 'tween', duration: 0.04, ease: 'linear' }
          : { type: 'spring', stiffness: 280, damping: 28, mass: 0.85 }
      }
      className="flex-1 flex flex-col justify-between min-h-0 px-6 pt-1.5 pb-4 relative overflow-x-hidden"
    >
      {/* Upper Editorial Header: U03 Dry-Brush Mode Rail in idle, crisp status eyebrow while recording/transcribing/shuffling */}
      <div className="min-h-[96px] flex flex-col justify-start relative z-10">
        {!recording && !transcribing && !hasProposals ? (
          <EditorialModeRail
            mode="voice"
            inkColor={skin.ink}
            mutedColor={skin.muted}
            isDark={skin.isDark}
            swipeProgress={voiceUpProgress}
            onSelect={(next) => {
              if (next === 'write') {
                playCardShuffle('up', settings.soundEnabled, settings.hapticsEnabled);
                onChangeInputMode('write');
              }
            }}
          />
        ) : (
          <div className="flex items-center justify-between gap-2 min-h-[28px]">
            <span
              className="text-[10.5px] tracking-[0.15em] uppercase"
              style={{ color: skin.muted }}
            >
              {recording
                ? 'LISTENING · 正在收声'
                : transcribing
                  ? 'FOLDING VOICE · 正在折声落纸'
                  : activeKind === 'todo'
                    ? 'CARD DECK · 上滑切换灵感'
                    : 'CARD DECK · 下滑退回待办'}
            </span>
            {recording && (
              <span
                className="tabular-nums text-[12.5px] font-medium flex items-center gap-1.5"
                style={{ color: skin.accent }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full animate-pulse"
                  style={{ backgroundColor: skin.accent }}
                />
                {formatTimer(elapsedSec)}
              </span>
            )}
          </div>
        )}

        <div className="mt-2">
          <AnimatePresence mode="wait">
            {recording ? (
              <motion.div
                key="hdr-rec"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
              >
                <p
                  className="font-editorial text-[21px] sm:text-[23px] leading-[1.58] line-clamp-3"
                  style={{ color: skin.ink }}
                >
                  {liveText || '我在听，请随口说…'}
                  <span
                    className="inline-block ml-0.5 animate-pulse font-normal"
                    style={{ color: skin.accent }}
                  >
                    |
                  </span>
                </p>
                <div className="flex flex-wrap gap-2 mt-3 min-h-[24px]">
                  {liveHints.hasTodo && (
                    <span
                      className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full border"
                      style={{
                        borderColor: skin.surfaceBorder,
                        backgroundColor: skin.accentSoft,
                        color: skin.ink,
                      }}
                    >
                      <EmblemIcon id={settings.todoEmblemId} size={13} darkSurface={skin.isDark} />
                      含行动 / 时间线索
                    </span>
                  )}
                  {liveHints.hasIdea && (
                    <span
                      className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full border"
                      style={{
                        borderColor: skin.surfaceBorder,
                        backgroundColor: skin.surface,
                        color: skin.muted,
                      }}
                    >
                      <EmblemIcon id={settings.ideaEmblemId} size={13} darkSurface={skin.isDark} />
                      含灵感引文线索
                    </span>
                  )}
                </div>
              </motion.div>
            ) : transcribing ? (
              <motion.div
                key="hdr-transcribing"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
              >
                <h1
                  className="font-editorial text-[24px] sm:text-[26px] leading-[1.35] font-medium tracking-[-0.015em]"
                  style={{ color: skin.ink }}
                >
                  正在听清你的原声，
                  <br />
                  <span className="opacity-65">轻轻折成一张纸笺…</span>
                </h1>
              </motion.div>
            ) : hasProposals ? (
              <motion.div
                key={`hdr-deck-${activeKind}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
              >
                <h1
                  className="font-editorial text-[24px] sm:text-[26px] leading-[1.32] font-medium tracking-[-0.015em]"
                  style={{ color: skin.ink }}
                >
                  {activeKind === 'todo' ? '存为一张待办' : '留作一句灵感'}
                </h1>
              </motion.div>
            ) : (
              <motion.div
                key="hdr-idle"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
              >
                <h1
                  className="font-editorial text-[26px] sm:text-[28px] leading-[1.3] font-medium tracking-[-0.015em]"
                  style={{ color: skin.ink }}
                >
                  此刻脑子里，
                  <br />
                  刚闪过什么念头？
                </h1>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {statusNotice && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <p className="text-[11.5px] leading-relaxed opacity-85" style={{ color: skin.accent }}>
              {statusNotice}
            </p>
            {needsPasscodeRetry && (
              <button
                type="button"
                onClick={onOpenVoiceSettings}
                className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full cursor-pointer transition-opacity hover:opacity-90"
                style={{ backgroundColor: skin.ink, color: skin.bg }}
              >
                <Lock className="w-3 h-3" />
                <span>填暗号并重试</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Center Stage: Interactive Hand-Drawn Mic OR A13 Fan Shuffle Deck */}
      <div className="flex-1 flex items-center justify-center relative my-1 min-h-[320px]">
        <AnimatePresence mode="wait">
          {hasProposals && proposals ? (
            <motion.div
              key="a13-deck"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.24 }}
              className="w-full flex items-center justify-center"
            >
              <ShuffleDeckStage
                proposals={proposals}
                activeKind={activeKind}
                skin={skin}
                todoEmblemId={settings.todoEmblemId}
                ideaEmblemId={settings.ideaEmblemId}
                soundEnabled={settings.soundEnabled}
                hapticsEnabled={settings.hapticsEnabled}
                pendingAudioBlob={pendingAudioBlob}
                flushingToBox={flushingToBox}
                liveSwipeY={liveSwipeY}
                isDraggingDeck={isDraggingDeck}
                onEditingChange={(ed) => {
                  deckEditingRef.current = ed;
                }}
                onChangeKind={setActiveKind}
                onUpdateTodo={handleUpdateTodo}
                onUpdateIdea={handleUpdateIdea}
              />
            </motion.div>
          ) : (
            <motion.div
              key="mic-hero"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.22 }}
              className="flex items-center justify-center"
            >
              <MicStageCanvas
                skinId={settings.skinId}
                recording={recording}
                liveLevel={liveLevel}
                onPressStart={() => playPressThock(settings.soundEnabled, settings.hapticsEnabled)}
                onTapToggle={() => {
                  if (recording) {
                    finishRecording();
                  } else {
                    startRecording();
                  }
                }}
                onHoldRelease={() => {
                  if (recording) {
                    finishRecording();
                  }
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom Whisper-Quiet Controls */}
      <div className="space-y-3 relative z-20">
        {hasProposals ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center justify-between gap-3 pt-1"
          >
            <div className="flex items-center gap-4 text-[12.5px]">
              <button
                type="button"
                onClick={discardProposals}
                className="py-2 cursor-pointer opacity-65 hover:opacity-100 transition-opacity"
                style={{ color: skin.muted }}
              >
                放弃
              </button>
              <button
                type="button"
                onClick={restartCapture}
                className="py-2 cursor-pointer opacity-75 hover:opacity-100 transition-opacity"
                style={{ color: skin.muted }}
              >
                {proposalOrigin === 'write' ? '重写' : '重说'}
              </button>
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={commitActiveCardToBox}
              className="px-6 py-2.5 rounded-full text-[13px] font-medium cursor-pointer transition-opacity hover:opacity-92 shadow-[0_6px_18px_rgba(20,20,19,0.12)]"
              style={{
                backgroundColor: skin.ink,
                color: skin.bg,
              }}
            >
              收进纸盒
            </motion.button>
          </motion.div>
        ) : (
          <>
            <div
              className="flex items-center justify-between gap-3 text-[12px]"
              style={{ color: skin.muted }}
            >
              <div className="min-w-[76px]">
                {recording ? (
                  <button
                    type="button"
                    onClick={cancelRecording}
                    className="hover:opacity-100 opacity-80 cursor-pointer py-1"
                    style={{ color: skin.muted }}
                  >
                    取消
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={runDemoSpeech}
                    className="inline-flex items-center gap-1 hover:opacity-100 opacity-75 cursor-pointer py-1"
                    style={{ color: skin.muted }}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>演示说一句</span>
                  </button>
                )}
              </div>

              <div
                className="font-editorial text-[12px] tracking-[0.04em] inline-flex items-center gap-1.5 transition-opacity"
                style={{ color: voiceUpProgress > 0.5 ? skin.accent : skin.ink }}
              >
                {recording ? (
                  <span>轻点或松手 · 成笺</span>
                ) : voiceUpProgress > 0.55 ? (
                  <>
                    <ArrowUp className="w-3.5 h-3.5" />
                    <span>松手抽入落纸</span>
                  </>
                ) : (
                  <span>轻点说话 · 上滑落纸</span>
                )}
              </div>

              <div className="min-w-[76px]" aria-hidden="true" />
            </div>

            {/* Just-folded celebration toast or subtle peeking latest card with custom hand-drawn emblem */}
            <AnimatePresence mode="wait">
              {justFoldedBanner ? (
                <motion.button
                  key="folded-toast"
                  type="button"
                  onClick={onOpenBox}
                  initial={{ opacity: 0, y: 10, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="w-full py-2.5 px-4 rounded-2xl border flex items-center justify-between text-[12.5px] cursor-pointer"
                  style={{
                    backgroundColor: skin.ink,
                    color: skin.bg,
                    borderColor: skin.ink,
                  }}
                >
                  <span className="font-editorial">✦ {justFoldedBanner}</span>
                  <span className="text-[11px] opacity-80">翻开纸盒 →</span>
                </motion.button>
              ) : latestNote && !recording ? (
                <motion.button
                  key="peek-card"
                  type="button"
                  onClick={onOpenBox}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="w-full text-left py-2.5 px-3.5 rounded-2xl border flex items-center justify-between gap-3 cursor-pointer transition-opacity hover:opacity-95"
                  style={{
                    backgroundColor: skin.surface,
                    borderColor: skin.surfaceBorder,
                    color: skin.ink,
                  }}
                >
                  <div className="min-w-0">
                    <div className="text-[10px] flex items-center gap-1.5" style={{ color: skin.muted }}>
                      <EmblemIcon
                        id={latestNote.category === 'todo' ? settings.todoEmblemId : settings.ideaEmblemId}
                        size={14}
                        darkSurface={skin.isDark}
                      />
                      刚刚折好 · {latestNote.category === 'todo' ? '待办' : '灵感'}
                    </div>
                    <div className="font-editorial text-[13.5px] truncate mt-0.5" style={{ color: skin.ink }}>
                      {latestNote.title || latestNote.content}
                    </div>
                  </div>
                  {latestNote.audioDurationSec ? (
                    <span
                      className="shrink-0 inline-flex items-center gap-1 text-[10.5px] px-2 py-0.5 rounded-full"
                      style={{ backgroundColor: skin.accentSoft, color: skin.ink }}
                    >
                      <Play className="w-2.5 h-2.5 fill-current" />
                      {formatDuration(latestNote.audioDurationSec)}
                    </span>
                  ) : null}
                </motion.button>
              ) : (
                <div className="h-[52px]" />
              )}
            </AnimatePresence>
          </>
        )}
      </div>
    </motion.div>
  );
};
