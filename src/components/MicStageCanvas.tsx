import React, { useEffect, useRef } from 'react';
import { drawMicSkin, type MicRipple } from '../engine/micSkins';
import type { MicSkinId } from '../types/fold';

interface MicStageCanvasProps {
  skinId: MicSkinId;
  recording: boolean;
  paused?: boolean;
  liveLevel: number;
  onPressStart: () => void;
  onTapToggle: () => void;
  onHoldRelease: () => void;
}

export const MicStageCanvas: React.FC<MicStageCanvasProps> = ({
  skinId,
  recording,
  paused = false,
  liveLevel,
  onPressStart,
  onTapToggle,
  onHoldRelease,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({
    skinId,
    recording,
    targetLevel: liveLevel,
    smoothLevel: 0,
    pressed: false,
    pressAmount: 0,
    rebound: 0,
    reboundVel: 0,
    ripples: [] as MicRipple[],
    lastSpikeTime: 0,
    writingProgress: 0,
  });

  const gestureRef = useRef({
    downAt: 0,
    downX: 0,
    downY: 0,
    isHoldMode: false,
    cancelledBySwipe: false,
    holdTimer: 0,
    wasRecordingOnDown: false,
  });

  // Sync latest React props into 60fps ref without recreating RAF loop
  useEffect(() => {
    stateRef.current.skinId = skinId;
    if (recording && !stateRef.current.recording) {
      stateRef.current.ripples.push({ age: 0, strength: 1.0 });
      stateRef.current.reboundVel = 0.28;
      stateRef.current.writingProgress = 0;
    }
    stateRef.current.recording = recording;
  }, [skinId, recording]);

  useEffect(() => {
    stateRef.current.targetLevel = liveLevel;
  }, [liveLevel]);

  // Spawn a subtle tactile ripple on skin switch so switching M11-M20 feels alive!
  useEffect(() => {
    stateRef.current.reboundVel = 0.22;
    stateRef.current.ripples.push({ age: 0, strength: 0.72 });
  }, [skinId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(240, Math.round(rect.width * dpr));
      const h = Math.max(240, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    resize();

    // Paint one crisp static frame even when paused so instant reveal has zero blank flash!
    if (paused) {
      drawMicSkin(ctx, canvas.width, canvas.height, {
        skinId: stateRef.current.skinId,
        time: 0,
        recording: false,
        level: 0,
        pressAmount: 0,
        rebound: 0,
        ripples: [],
        writingProgress: 0,
      });
      return;
    }

    let raf = 0;
    const startTs = performance.now();
    window.addEventListener('resize', resize);

    const frame = (now: number) => {
      const st = stateRef.current;
      const t = (now - startTs) / 1000;

      // Smooth audio level
      const goalLvl = st.recording ? st.targetLevel : 0;
      st.smoothLevel += (goalLvl - st.smoothLevel) * (goalLvl > st.smoothLevel ? 0.28 : 0.12);

      // Tactile press squash & spring rebound physics
      const goalPress = st.pressed ? 1 : 0;
      st.pressAmount += (goalPress - st.pressAmount) * 0.28;
      st.reboundVel += -st.rebound * 0.18;
      st.reboundVel *= 0.78;
      st.rebound += st.reboundVel;

      if (st.recording) {
        st.writingProgress = Math.min(1, st.writingProgress + 0.004 + st.smoothLevel * 0.012);
        if (st.smoothLevel > 0.36 && t - st.lastSpikeTime > 0.65) {
          st.ripples.push({ age: 0, strength: Math.min(1, st.smoothLevel * 1.15) });
          st.lastSpikeTime = t;
        }
      }

      // Advance ripples
      st.ripples.forEach((rp) => {
        rp.age += 0.018;
      });
      st.ripples = st.ripples.filter((rp) => rp.age < 1);

      drawMicSkin(ctx, canvas.width, canvas.height, {
        skinId: st.skinId,
        time: t,
        recording: st.recording,
        level: st.smoothLevel,
        pressAmount: st.pressAmount,
        rebound: st.rebound,
        ripples: st.ripples,
        writingProgress: st.writingProgress,
      });

      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [paused]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = stateRef.current;
    st.pressed = true;
    st.ripples.push({ age: 0, strength: 0.95 });
    onPressStart();

    const g = gestureRef.current;
    g.downAt = performance.now();
    g.downX = e.clientX;
    g.downY = e.clientY;
    g.isHoldMode = false;
    g.cancelledBySwipe = false;
    g.wasRecordingOnDown = st.recording;

    window.clearTimeout(g.holdTimer);
    if (!g.wasRecordingOnDown) {
      g.holdTimer = window.setTimeout(() => {
        if (stateRef.current.pressed && !stateRef.current.recording && !gestureRef.current.cancelledBySwipe) {
          g.isHoldMode = true;
          onTapToggle(); // Start recording smoothly while held!
        }
      }, 320);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = stateRef.current;
    const g = gestureRef.current;
    if (!st.pressed || st.recording || g.isHoldMode || g.cancelledBySwipe) return;

    const dx = e.clientX - g.downX;
    const dy = e.clientY - g.downY;
    // Yield gracefully to full-screen vertical swipe-to-write so thumb can swipe right over the mic!
    if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx) * 1.05) {
      g.cancelledBySwipe = true;
      st.pressed = false;
      window.clearTimeout(g.holdTimer);
    }
  };

  const handlePointerUp = () => {
    const st = stateRef.current;
    const g = gestureRef.current;
    window.clearTimeout(g.holdTimer);
    if (g.cancelledBySwipe) {
      g.cancelledBySwipe = false;
      st.pressed = false;
      return;
    }
    if (!st.pressed) return;
    st.pressed = false;
    st.reboundVel = 0.22;

    if (g.isHoldMode) {
      g.isHoldMode = false;
      onHoldRelease();
    } else {
      onTapToggle();
    }
  };

  const handlePointerCancel = () => {
    stateRef.current.pressed = false;
    gestureRef.current.cancelledBySwipe = false;
    window.clearTimeout(gestureRef.current.holdTimer);
  };

  return (
    <button
      type="button"
      data-mic-hero="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          onPressStart();
          onTapToggle();
        }
      }}
      aria-label={recording ? '结束录音并折笺' : '开始语音捕念'}
      className="relative flex items-center justify-center w-[min(268px,33dvh)] h-[min(268px,33dvh)] sm:w-[288px] sm:h-[288px] rounded-full cursor-pointer select-none touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D97757]/60"
    >
      <canvas ref={canvasRef} className="w-full h-full block pointer-events-none" />
    </button>
  );
};
