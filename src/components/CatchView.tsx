import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { ChevronDown, Lock, Sparkles } from 'lucide-react';
import { MicStageCanvas } from './MicStageCanvas';
import { ShuffleDeckStage, type DeckSide } from './ShuffleDeckStage';
import { WriteStageView } from './WriteStageView';
import { EditorialModeRail } from './EditorialModeRail';
import { EmblemIcon } from './EmblemIcon';
import { LivingHeadline } from './LivingHeadline';
import { getSkinMeta } from '../engine/micSkins';
import {
  getTimeSlot,
  pickGreetingForVisit,
  touchGreetingActivity,
  type TimeGreetingItem,
} from '../engine/timeGreetings';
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
} from '../types/fold';

const DEMO_UTTERANCES = [
  '等一下提醒我煮咖啡，记得把磨豆机调细一点',
  '楼下拐角新开的烘焙店今天出炉了肉桂卷，闻起来特别香',
  '大风刮过的时候，整条街突然安静了下来',
];

interface CatchViewProps {
  inputMode: CatchInputMode;
  onChangeInputMode: (mode: CatchInputMode) => void;
  settings: FoldSettings;
  keyboardOpen: boolean;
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

  // R1 timezone-aware editorial greeting (rotates on fresh open, 15m return, or slot boundary; never on tap)
  const [greeting, setGreeting] = useState<TimeGreetingItem>(() =>
    pickGreetingForVisit(new Date(), { forceAdvance: true })
  );

  useEffect(() => {
    const checkRotation = () => {
      const now = new Date();
      setGreeting((curr) => {
        const nextSlot = getTimeSlot(now);
        if (nextSlot !== curr.slot) {
          return pickGreetingForVisit(now, { forceAdvance: true });
        }
        return pickGreetingForVisit(now, { forceAdvance: false });
      });
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        touchGreetingActivity(new Date());
      } else if (document.visibilityState === 'visible') {
        checkRotation();
      }
    };

    const onFocus = () => checkRotation();
    const boundaryTimer = window.setInterval(() => {
      const now = new Date();
      setGreeting((curr) => {
        if (getTimeSlot(now) !== curr.slot) {
          return pickGreetingForVisit(now, { forceAdvance: true });
        }
        return curr;
      });
    }, 60_000);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(boundaryTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const pendingRetryAudioRef = useRef<{
    audioBlob: Blob;
    mimeType: string;
    durationSec: number;
    fallbackTranscript: string;
  } | null>(null);

  // Persistent write draft + keyboard lock bridge
  const [writeDraft, setWriteDraft] = useState('');
  const [writeKeyboardActive, setWriteKeyboardActive] = useState(false);
  const writeKeyboardActiveRef = useRef(false);
  const keyboardOpenRef = useRef(keyboardOpen);
  keyboardOpenRef.current = keyboardOpen;

  const focusWriteTextareaRef = useRef<(() => void) | null>(null);
  const blurWriteTextareaRef = useRef<(() => void) | null>(null);

  const handleWriteKeyboardActiveChange = useCallback((active: boolean) => {
    writeKeyboardActiveRef.current = active;
    setWriteKeyboardActive(active);
  }, []);

  // Pure GPU 120fps vertical bidirectional swipe motion values (ZERO React re-renders during drag!)
  const modeDragY = useMotionValue(0);
  const stageDragY = useTransform(modeDragY, (v) => v * 0.42);
  const stageDragOpacity = useTransform(modeDragY, [-96, 0, 96], [0.76, 1, 0.76]);
  const stageDragScale = useTransform(modeDragY, [-96, 0, 96], [0.985, 1, 0.985]);

  const lastSwipeDirRef = useRef<-1 | 1>(-1);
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

  // A13 Fan Shuffle Deck state ('primary' = Memo or Time-Elevated Todo; 'idea' = Idea)
  const [proposals, setProposals] = useState<DualProposals | null>(null);
  const [proposalOrigin, setProposalOrigin] = useState<CatchInputMode>('voice');
  const [activeSide, setActiveSide] = useState<DeckSide>('primary');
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
  const activeSideRef = useRef<DeckSide>('primary');
  const pendingAudioRef = useRef<Blob | null>(null);

  proposalsRef.current = proposals;
  activeSideRef.current = activeSide;
  pendingAudioRef.current = pendingAudioBlob;

  if (!voiceRef.current) {
    voiceRef.current = new VoiceCaptureEngine();
  }

  const hasProposals = proposals !== null && !recording;
  const isIdleStage = !hasProposals && !recording && !transcribing;
  const writeLayerActive = inputMode === 'write' && isIdleStage;
  const voiceLayerActive = !writeLayerActive;

  // Full-window 120fps GPU bidirectional swipe between Voice ("口述") & Write ("落纸")
  useEffect(() => {
    if (!isIdleStage) {
      modeDragY.set(0);
      return;
    }

    const isWriteKeyboardLocked = () =>
      inputModeRef.current === 'write' &&
      (writeKeyboardActiveRef.current || keyboardOpenRef.current);

    const dampMode = (dy: number) => {
      const sign = Math.sign(dy);
      const abs = Math.abs(dy);
      return sign * Math.min(96, Math.pow(abs, 0.88) * 1.08);
    };

    const isBlockedControl = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      if (target.closest('[role="dialog"], header, nav')) return true;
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
      if (isWriteKeyboardLocked()) return;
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
      if (isWriteKeyboardLocked()) {
        g.active = false;
        modeDragY.set(0);
        return;
      }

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
      }

      prevent?.();
      g.lastRawDy = dy;
      modeDragY.set(dampMode(dy));
    };

    const endModeGesture = () => {
      const g = modeGestureRef.current;
      if (!g.active) return;
      g.active = false;

      if (g.claimedVertical) {
        const dt = Math.max(16, performance.now() - g.startedAt);
        const velocity = g.lastRawDy / dt;
        const dy = g.lastRawDy;
        const curr = inputModeRef.current;

        const swallowClick = (ev: MouseEvent) => {
          ev.stopPropagation();
          ev.preventDefault();
        };
        window.addEventListener('click', swallowClick, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener('click', swallowClick, { capture: true }), 90);

        const passedThreshold = Math.abs(dy) > 32 || Math.abs(velocity) > 0.22;
        if (passedThreshold && !isWriteKeyboardLocked()) {
          const dir: -1 | 1 = dy < 0 ? -1 : 1;
          lastSwipeDirRef.current = dir;
          modeDragY.set(0);
          playCardShuffle(dir < 0 ? 'up' : 'down', settings.soundEnabled, settings.hapticsEnabled);
          onChangeInputMode(curr === 'voice' ? 'write' : 'voice');
          return;
        }
      }

      animate(modeDragY, 0, { type: 'spring', stiffness: 420, damping: 32, mass: 0.7 });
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
      if (isWriteKeyboardLocked()) return;
      if (e.target instanceof HTMLElement && e.target.closest('[role="dialog"]')) return;
      if (e.target instanceof HTMLElement && e.target.closest('textarea')) return;
      const now = Date.now();
      if (now - modeWheelLockRef.current < 480) return;
      if (Math.abs(e.deltaY) < 28) return;

      modeWheelLockRef.current = now;
      const dir: -1 | 1 = e.deltaY > 0 ? -1 : 1;
      lastSwipeDirRef.current = dir;
      playCardShuffle(dir < 0 ? 'up' : 'down', settings.soundEnabled, settings.hapticsEnabled);
      onChangeInputMode(inputModeRef.current === 'voice' ? 'write' : 'voice');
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
  }, [isIdleStage, modeDragY, settings.soundEnabled, settings.hapticsEnabled, onChangeInputMode]);

  // Full-window swipe-up (to Idea) & swipe-down (back to Primary Memo/Todo) on A13 Shuffle Deck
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
      const favorable = (activeSideRef.current === 'primary' && dy < 0) || (activeSideRef.current === 'idea' && dy > 0);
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
        const velocity = g.lastRawDy / dt;
        const dy = g.lastRawDy;
        const curr = activeSideRef.current;

        const swallowClick = (ev: MouseEvent) => {
          ev.stopPropagation();
          ev.preventDefault();
        };
        window.addEventListener('click', swallowClick, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener('click', swallowClick, { capture: true }), 80);

        if (curr === 'primary' && (dy < -32 || velocity < -0.24)) {
          playCardShuffle('up', settings.soundEnabled, settings.hapticsEnabled);
          setActiveSide('idea');
        } else if (curr === 'idea' && (dy > 32 || velocity > 0.24)) {
          playCardShuffle('down', settings.soundEnabled, settings.hapticsEnabled);
          setActiveSide('primary');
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

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      startGesture(e.clientX, e.clientY, e.target);
    };
    const onMouseMove = (e: MouseEvent) => {
      moveGesture(e.clientX, e.clientY, e.target);
    };
    const onMouseUp = () => endGesture();

    const onWheel = (e: WheelEvent) => {
      if (deckEditingRef.current) return;
      if (e.target instanceof HTMLElement && e.target.closest('[role="dialog"]')) return;
      const now = Date.now();
      if (now - wheelLockRef.current < 420) return;
      if (Math.abs(e.deltaY) < 22) return;
      if (activeSideRef.current === 'primary' && e.deltaY > 22) {
        wheelLockRef.current = now;
        playCardShuffle('up', settings.soundEnabled, settings.hapticsEnabled);
        setActiveSide('idea');
      } else if (activeSideRef.current === 'idea' && e.deltaY < -22) {
        wheelLockRef.current = now;
        playCardShuffle('down', settings.soundEnabled, settings.hapticsEnabled);
        setActiveSide('primary');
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

  // Switching directly to Box tab gently preserves the foregrounded A13 card
  useEffect(() => {
    pendingFlushRef.current = () => {
      if (proposalsRef.current) {
        const chosen =
          activeSideRef.current === 'idea' ? proposalsRef.current.idea : proposalsRef.current.primary;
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
    }, 2600);
  };

  const commitActiveCardToBox = () => {
    if (!proposalsRef.current || flushingToBox) return;
    const chosen =
      activeSideRef.current === 'idea' ? proposalsRef.current.idea : proposalsRef.current.primary;
    const blob = pendingAudioRef.current;

    setFlushingToBox(true);
    playPaperFold(settings.soundEnabled, settings.hapticsEnabled);

    window.setTimeout(async () => {
      playBoxCatch(settings.soundEnabled, settings.hapticsEnabled);
      await onCommitNotes([chosen], blob);
      const toastMsg =
        chosen.category === 'todo'
          ? '已将待办签收进纸盒'
          : chosen.category === 'idea'
            ? '已将灵感签收进纸盒'
            : '已将随记收进纸盒';
      showFoldedToast(toastMsg);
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
    setActiveSide(dual.recommended === 'idea' ? 'idea' : 'primary');
    playSlipPop(2, settings.soundEnabled, settings.hapticsEnabled);
  };

  const processCapturedAudio = async (
    audioBlob: Blob | null,
    mimeType: string,
    durationSec: number,
    fallbackTranscript: string
  ) => {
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
        pendingRetryAudioRef.current = { audioBlob, mimeType, durationSec, fallbackTranscript };
        setNeedsPasscodeRetry(true);
        setStatusNotice('需先填入专属暗号解锁云端转写（刚才这段原声已为你暂存，不会丢失）');
        return;
      }

      if (cloud.code !== 'NO_PROVIDER') {
        setStatusNotice(cloud.message);
      }
    }

    if (!fallbackTranscript && !audioBlob) {
      setStatusNotice('未识别到文字，可上下滑切「落纸」或点左下「演示说一句」体验');
      return;
    }

    const textToSave = fallbackTranscript || `一段 ${formatDuration(durationSec)} 的原声语音纸笺`;
    const dual = await onPrepareProposals(textToSave, audioBlob, durationSec);
    openProposalsDeck(dual, audioBlob, 'voice');
  };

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

  const handleSubmitWrite = async (rawText: string) => {
    const dual = await onPrepareProposals(rawText, null, 0);
    setWriteDraft('');
    openProposalsDeck(dual, null, 'write');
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
          openProposalsDeck(dual, null, 'voice');
        }, 520);
      }
    }, 105);
  };

  const handleUpdatePrimary = (patch: {
    content?: string;
    dueLabel?: string;
    dueAt?: number;
    clearDue?: boolean;
  }) => {
    setProposals((prev) => {
      if (!prev) return prev;
      const nextContent = patch.content ?? prev.primary.content;
      const clearing = Boolean(patch.clearDue);
      const nextDueLabel = clearing
        ? undefined
        : 'dueLabel' in patch
          ? patch.dueLabel
          : prev.primary.dueLabel;
      const nextDueAt = clearing
        ? undefined
        : 'dueAt' in patch
          ? patch.dueAt
          : prev.primary.dueAt;

      // 核心三态联动：有时间即自动升格为待办，清除时间即降回温和随记！
      const elevatedToTodo = Boolean(nextDueLabel);
      const nextCategory = elevatedToTodo ? 'todo' : 'memo';
      const nextTodos = elevatedToTodo
        ? extractTodosFromClause(nextContent)
        : [];

      return {
        ...prev,
        hasTimeTrigger: elevatedToTodo,
        primary: {
          ...prev.primary,
          category: nextCategory,
          content: nextContent,
          dueLabel: nextDueLabel,
          dueAt: nextDueAt,
          todos: nextTodos,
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

  const primaryTypeLabel = proposals?.primary.category === 'todo' ? '待办' : '随记';

  const writeRightSlot =
    inputMode === 'write' ? (
      <>
        {writeDraft.trim().length > 0 && (
          <button
            type="button"
            onClick={() => {
              setWriteDraft('');
              focusWriteTextareaRef.current?.();
            }}
            className="text-[11px] opacity-60 hover:opacity-100 cursor-pointer transition-opacity"
            style={{ color: skin.muted }}
          >
            清空
          </button>
        )}
        {writeDraft.trim().length > 0 && (
          <span className="text-[11px] tabular-nums opacity-55" style={{ color: skin.muted }}>
            {writeDraft.length} 字
          </span>
        )}
        {writeKeyboardActive && (
          <button
            type="button"
            onClick={() => blurWriteTextareaRef.current?.()}
            className="inline-flex items-center gap-0.5 text-[11px] px-2 py-0.5 rounded-full border cursor-pointer transition-opacity hover:opacity-100 opacity-80"
            style={{
              borderColor: skin.surfaceBorder,
              backgroundColor: skin.surface,
              color: skin.muted,
            }}
          >
            <ChevronDown className="w-3 h-3" />
            <span>收起</span>
          </button>
        )}
      </>
    ) : undefined;

  return (
    <div
      ref={deckRootRef}
      className="flex-1 flex flex-col min-h-0 px-6 pt-1.5 pb-4 relative overflow-hidden"
    >
      {/* Persistent Shared Top Editorial Eyebrow (NEVER unmounts across Voice <-> Write!) */}
      <div className="shrink-0 relative z-20">
        {isIdleStage ? (
          <EditorialModeRail
            mode={inputMode}
            inkColor={skin.ink}
            mutedColor={skin.muted}
            isDark={skin.isDark}
            dragY={modeDragY}
            rightSlot={writeRightSlot}
            onSelect={(next) => {
              if (next !== inputMode) {
                lastSwipeDirRef.current = next === 'write' ? -1 : 1;
                playCardShuffle(next === 'write' ? 'up' : 'down', settings.soundEnabled, settings.hapticsEnabled);
                onChangeInputMode(next);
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
                  : activeSide === 'primary'
                    ? 'CARD DECK · 上滑切换灵感'
                    : `CARD DECK · 下滑退回${primaryTypeLabel}`}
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
      </div>

      {/* Dual Pre-Warmed Persistent Stage Layers */}
      <motion.div
        className="relative flex-1 min-h-0 will-change-transform"
        style={{
          y: stageDragY,
          opacity: stageDragOpacity,
          scale: stageDragScale,
        }}
      >
        {/* LAYER 1: Voice Stage + A13 Shuffle Deck */}
        <motion.div
          aria-hidden={!voiceLayerActive}
          initial={false}
          animate={{
            opacity: voiceLayerActive ? 1 : 0,
            y: voiceLayerActive ? 0 : lastSwipeDirRef.current * 18,
            scale: voiceLayerActive ? 1 : 0.985,
          }}
          transition={{ duration: 0.21, ease: [0.22, 1, 0.36, 1] }}
          style={{
            pointerEvents: voiceLayerActive ? 'auto' : 'none',
            zIndex: voiceLayerActive ? 2 : 1,
          }}
          className="absolute inset-0 flex flex-col justify-between min-h-0 will-change-transform"
        >
          {/* Voice Headline / Live Transcript / Status Notice */}
          <div className="pt-2 shrink-0 relative z-10">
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
                    {liveHints.hasTime && (
                      <span
                        className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full border"
                        style={{
                          borderColor: skin.surfaceBorder,
                          backgroundColor: skin.accentSoft,
                          color: skin.ink,
                        }}
                      >
                        <EmblemIcon id={settings.todoEmblemId} size={13} darkSurface={skin.isDark} />
                        识别到时间 · 将存为待办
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
                  key={`hdr-deck-${activeSide}-${primaryTypeLabel}`}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2 }}
                >
                  <h1
                    className="font-editorial text-[24px] sm:text-[26px] leading-[1.32] font-medium tracking-[-0.015em]"
                    style={{ color: skin.ink }}
                  >
                    {activeSide === 'idea'
                      ? '留作一句灵感'
                      : proposals?.primary.category === 'todo'
                        ? '存为一张待办'
                        : '存为一条随记'}
                  </h1>
                </motion.div>
              ) : (
                <motion.div
                  key={`hdr-idle-${greeting.id}`}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                >
                  <LivingHeadline greeting={greeting} skin={skin} />
                </motion.div>
              )}
            </AnimatePresence>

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

          {/* Center-Lower Stage */}
          <div
            className={`flex-1 flex flex-col items-center relative min-h-0 ${
              hasProposals ? 'justify-center my-1' : 'justify-end pb-[clamp(22px,6.2dvh,64px)]'
            }`}
          >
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
                    activeSide={activeSide}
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
                    onChangeSide={setActiveSide}
                    onUpdatePrimary={handleUpdatePrimary}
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
                    paused={!voiceLayerActive || hasProposals}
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

          {/* Bottom Whisper-Quiet Row */}
          <div className="shrink-0 relative z-20 pt-1">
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
              <div
                className="flex items-center justify-between gap-3 text-[12px] min-h-[28px]"
                style={{ color: skin.muted }}
              >
                <div className="min-w-[80px]">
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
                      tabIndex={voiceLayerActive ? 0 : -1}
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
                  className="font-editorial text-[12px] tracking-[0.04em] inline-flex items-center gap-1.5 opacity-80"
                  style={{ color: skin.ink }}
                >
                  {recording ? <span>轻点或松手 · 成笺</span> : <span>轻点说话 · 上下滑落纸</span>}
                </div>

                <div className="min-w-[80px]" aria-hidden="true" />
              </div>
            )}
          </div>
        </motion.div>

        {/* LAYER 2: Write Stage (Pre-warmed, zero teardown) */}
        <motion.div
          aria-hidden={!writeLayerActive}
          initial={false}
          animate={{
            opacity: writeLayerActive ? 1 : 0,
            y: writeLayerActive ? 0 : lastSwipeDirRef.current * -18,
            scale: writeLayerActive ? 1 : 0.985,
          }}
          transition={{ duration: 0.21, ease: [0.22, 1, 0.36, 1] }}
          style={{
            pointerEvents: writeLayerActive ? 'auto' : 'none',
            zIndex: writeLayerActive ? 2 : 1,
          }}
          className="absolute inset-0 flex flex-col min-h-0 will-change-transform"
        >
          <WriteStageView
            active={writeLayerActive}
            greeting={greeting}
            settings={settings}
            draft={writeDraft}
            keyboardOpen={keyboardOpen}
            focusTextareaRef={focusWriteTextareaRef}
            blurTextareaRef={blurWriteTextareaRef}
            onKeyboardActiveChange={handleWriteKeyboardActiveChange}
            onDraftChange={setWriteDraft}
            onSubmitWrite={handleSubmitWrite}
          />
        </motion.div>
      </motion.div>

      {/* Ephemeral Just-Folded Toast */}
      <AnimatePresence>
        {justFoldedBanner && (
          <motion.button
            key="folded-toast"
            type="button"
            onClick={onOpenBox}
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="absolute left-6 right-6 bottom-12 z-30 py-2.5 px-4 rounded-2xl border flex items-center justify-between text-[12.5px] cursor-pointer shadow-[0_10px_28px_rgba(20,20,19,0.16)]"
            style={{
              backgroundColor: skin.ink,
              color: skin.bg,
              borderColor: skin.ink,
            }}
          >
            <span className="font-editorial">✦ {justFoldedBanner}</span>
            <span className="text-[11px] opacity-80">翻开纸盒 →</span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
};
