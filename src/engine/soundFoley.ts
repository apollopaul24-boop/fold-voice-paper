// Zero-asset Web Audio procedural micro-foley + Haptics engine for 折声 · Fold

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) audioCtx = new Ctor();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function vibratePattern(pattern: number | number[], enabled: boolean) {
  if (!enabled || typeof navigator === 'undefined') return;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore on browsers without Vibration API (e.g. iOS Safari)
  }
}

export function playPressThock(soundOn: boolean, hapticsOn: boolean) {
  vibratePattern(14, hapticsOn);
  if (!soundOn) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Warm muted analog tactile switch press
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(210, now);
  osc.frequency.exponentialRampToValueAtTime(72, now + 0.055);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.14, now + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.068);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.075);
}

export function playStartRecord(soundOn: boolean, hapticsOn: boolean) {
  vibratePattern([10, 26, 16], hapticsOn);
  if (!soundOn) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Gentle warm two-note marimba/wood ignition cue
  [440, 587.33].forEach((freq, idx) => {
    const t = now + idx * 0.055;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.075, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.18);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  });
}

export function playPaperFold(soundOn: boolean, hapticsOn: boolean) {
  vibratePattern([12, 24, 20], hapticsOn);
  if (!soundOn) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // 1) Crisp cotton-paper sliding fold rustle (filtered noise burst)
  const len = Math.floor(ctx.sampleRate * 0.24);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const env = Math.sin(u * Math.PI) * Math.pow(1 - u * 0.55, 1.3);
    data[i] = (Math.random() * 2 - 1) * env;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1400, now);
  bp.frequency.exponentialRampToValueAtTime(2400, now + 0.18);
  bp.Q.value = 1.4;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.11, now);
  src.connect(bp);
  bp.connect(ng);
  ng.connect(ctx.destination);
  src.start(now);

  // 2) Soft warm wax/desk settle tap at the end of the fold
  const osc = ctx.createOscillator();
  const og = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(175, now + 0.14);
  osc.frequency.exponentialRampToValueAtTime(84, now + 0.23);
  og.gain.setValueAtTime(0.001, now + 0.14);
  og.gain.linearRampToValueAtTime(0.11, now + 0.15);
  og.gain.exponentialRampToValueAtTime(0.0008, now + 0.26);
  osc.connect(og);
  og.connect(ctx.destination);
  osc.start(now + 0.14);
  osc.stop(now + 0.27);
}

export function playPencilStrike(soundOn: boolean, hapticsOn: boolean) {
  vibratePattern(10, hapticsOn);
  if (!soundOn) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Textured graphite/charcoal sweeping across thick cotton paper
  const len = Math.floor(ctx.sampleRate * 0.19);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const grain = 0.65 + 0.35 * Math.sin(i * 0.09);
    const env = Math.sin(u * Math.PI);
    data[i] = (Math.random() * 2 - 1) * env * grain;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const hp = ctx.createBiquadFilter();
  hp.type = 'bandpass';
  hp.frequency.setValueAtTime(2200, now);
  hp.frequency.linearRampToValueAtTime(3200, now + 0.18);
  hp.Q.value = 1.8;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.13, now);
  src.connect(hp);
  hp.connect(g);
  g.connect(ctx.destination);
  src.start(now);
}

export function playSkinTick(soundOn: boolean, hapticsOn: boolean) {
  vibratePattern(6, hapticsOn);
  if (!soundOn) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(620, now);
  osc.frequency.exponentialRampToValueAtTime(340, now + 0.032);
  g.gain.setValueAtTime(0.001, now);
  g.gain.linearRampToValueAtTime(0.05, now + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0008, now + 0.038);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.042);
}

export function playCancelSweep(soundOn: boolean, hapticsOn: boolean) {
  vibratePattern(8, hapticsOn);
  if (!soundOn) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(320, now);
  osc.frequency.exponentialRampToValueAtTime(160, now + 0.11);
  g.gain.setValueAtTime(0.055, now);
  g.gain.exponentialRampToValueAtTime(0.0008, now + 0.12);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.13);
}

// Crisp hand-cut paper slip sliding out to the margin on release (staggered notes for multi-split!)
export function playSlipPop(slipCount: number, soundOn: boolean, hapticsOn: boolean) {
  vibratePattern(slipCount > 1 ? [10, 38, 12] : 12, hapticsOn);
  if (!soundOn) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const count = Math.min(3, Math.max(1, slipCount));
  for (let idx = 0; idx < count; idx++) {
    const t = now + idx * 0.088;

    // 1) Crisp air-brush paper slide whoosh
    const len = Math.floor(ctx.sampleRate * 0.13);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.pow(Math.sin(u * Math.PI), 0.85) * (1 - u * 0.3);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1750 + idx * 240, t);
    bp.frequency.exponentialRampToValueAtTime(2800 + idx * 280, t + 0.11);
    bp.Q.value = 1.6;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.085, t);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(ctx.destination);
    src.start(t);

    // 2) Gentle ascending ceramic/paper-pop harmonic ping
    const freqs = [523.25, 659.25, 783.99];
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freqs[idx] * 0.92, t + 0.02);
    osc.frequency.exponentialRampToValueAtTime(freqs[idx], t + 0.075);
    og.gain.setValueAtTime(0.001, t + 0.02);
    og.gain.linearRampToValueAtTime(0.068, t + 0.032);
    og.gain.exponentialRampToValueAtTime(0.0008, t + 0.18);
    osc.connect(og);
    og.connect(ctx.destination);
    osc.start(t + 0.02);
    osc.stop(t + 0.19);
  }
}

// Soft wooden box catch settle sound when slip lands inside Box
export function playBoxCatch(soundOn: boolean, hapticsOn: boolean) {
  vibratePattern([8, 22, 14], hapticsOn);
  if (!soundOn) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(240, now);
  osc.frequency.exponentialRampToValueAtTime(112, now + 0.085);
  g.gain.setValueAtTime(0.001, now);
  g.gain.linearRampToValueAtTime(0.11, now + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0008, now + 0.11);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.12);
}

// Subtle warm spotlight tone when tapping one slip to focus & dim the sibling
export function playSlipFocus(soundOn: boolean, hapticsOn: boolean) {
  vibratePattern(10, hapticsOn);
  if (!soundOn) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(480, now);
  osc.frequency.exponentialRampToValueAtTime(610, now + 0.075);
  g.gain.setValueAtTime(0.001, now);
  g.gain.linearRampToValueAtTime(0.062, now + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0008, now + 0.12);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.13);
}

// Crisp paper card settling into center stage after confirming "完成"
export function playSlipSettle(soundOn: boolean, hapticsOn: boolean) {
  vibratePattern([10, 28, 12], hapticsOn);
  if (!soundOn) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  [392, 523.25].forEach((freq, idx) => {
    const t = now + idx * 0.055;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.07, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.19);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  });
}

let lastKeystrokeSoundAt = 0;

// Whisper-quiet tactile pen / pencil / typewriter micro-foley on keystrokes (throttled cleanly)
export function playKeystrokeFoley(
  style: 'pen' | 'pencil' | 'typewriter',
  soundOn: boolean,
  hapticsOn: boolean
) {
  const perfNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (perfNow - lastKeystrokeSoundAt < 48) return;
  lastKeystrokeSoundAt = perfNow;

  if (hapticsOn) vibratePattern(4, true);
  if (!soundOn) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  if (style === 'typewriter') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(980 + Math.random() * 140, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.022);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.032, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.028);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.032);
    return;
  }

  if (style === 'pencil') {
    const len = Math.floor(ctx.sampleRate * 0.042);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      data[i] = (Math.random() * 2 - 1) * Math.sin(u * Math.PI);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400 + Math.random() * 350, now);
    bp.Q.value = 2.0;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.045, now);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    return;
  }

  // Warm fountain-nib soft cotton-paper tap
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(340 + Math.random() * 55, now);
  osc.frequency.exponentialRampToValueAtTime(165, now + 0.026);
  g.gain.setValueAtTime(0.001, now);
  g.gain.linearRampToValueAtTime(0.03, now + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0008, now + 0.032);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.036);
}

// Thick cotton card shuffle slide when swiping up (to Idea) or down (back to Todo) in A13 deck
export function playCardShuffle(direction: 'up' | 'down', soundOn: boolean, hapticsOn: boolean) {
  vibratePattern(direction === 'up' ? [8, 18, 12] : [10, 16, 8], hapticsOn);
  if (!soundOn) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // 1) Tactile thick card-stock friction brush
  const len = Math.floor(ctx.sampleRate * 0.14);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const env = Math.sin(u * Math.PI) * (1 - u * 0.25);
    data[i] = (Math.random() * 2 - 1) * env;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(direction === 'up' ? 1450 : 2100, now);
  bp.frequency.exponentialRampToValueAtTime(direction === 'up' ? 2550 : 1250, now + 0.13);
  bp.Q.value = 1.5;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.09, now);
  src.connect(bp);
  bp.connect(ng);
  ng.connect(ctx.destination);
  src.start(now);

  // 2) Subtle directional harmonic cue (rising light tone for Idea, settling warm tone for Todo)
  const osc = ctx.createOscillator();
  const og = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(direction === 'up' ? 420 : 480, now + 0.025);
  osc.frequency.exponentialRampToValueAtTime(direction === 'up' ? 580 : 340, now + 0.12);
  og.gain.setValueAtTime(0.001, now + 0.025);
  og.gain.linearRampToValueAtTime(0.055, now + 0.04);
  og.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
  osc.connect(og);
  og.connect(ctx.destination);
  osc.start(now + 0.025);
  osc.stop(now + 0.17);
}
