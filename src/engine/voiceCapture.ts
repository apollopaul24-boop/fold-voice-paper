// Real-time Web Speech API + MediaRecorder + Web Audio AnalyserNode voice engine

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  [index: number]: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export interface VoiceSessionResult {
  transcript: string;
  audioBlob: Blob | null;
  mimeType: string;
  durationSec: number;
}

export interface VoiceCaptureCallbacks {
  onTranscript: (text: string) => void;
  onLevel: (level: number) => void;
  onStatusNote?: (msg: string) => void;
}

export class VoiceCaptureEngine {
  private recognition: SpeechRecognitionLike | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private mediaStream: MediaStream | null = null;
  private analyserCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private chunks: BlobPart[] = [];
  private recordedMimeType = 'audio/webm';
  private levelRaf = 0;
  private startedAt = 0;
  private finalSegments: string[] = [];
  private latestTranscript = '';
  private active = false;
  private simulatedOnly = false;
  private simTimer = 0;

  async start(cb: VoiceCaptureCallbacks): Promise<{ hasRealMic: boolean; hasSpeechRec: boolean }> {
    this.stopImmediate();
    this.active = true;
    this.startedAt = Date.now();
    this.finalSegments = [];
    this.latestTranscript = '';
    this.chunks = [];
    this.simulatedOnly = false;

    let hasRealMic = false;
    let hasSpeechRec = false;

    // 1. Try real Microphone stream + MediaRecorder + Live Volume Analyser
    try {
      if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
        this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        hasRealMic = true;

        const AudioCtxCtor =
          window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtxCtor) {
          this.analyserCtx = new AudioCtxCtor();
          const source = this.analyserCtx.createMediaStreamSource(this.mediaStream);
          this.analyser = this.analyserCtx.createAnalyser();
          this.analyser.fftSize = 256;
          this.analyser.smoothingTimeConstant = 0.78;
          source.connect(this.analyser);
          this.pumpRealLevel(cb.onLevel);
        }

        if (typeof MediaRecorder !== 'undefined') {
          const preferredTypes = [
            'audio/webm;codecs=opus',
            'audio/mp4',
            'audio/webm',
            'audio/ogg;codecs=opus',
            '',
          ];
          const mime = preferredTypes.find((t) => !t || MediaRecorder.isTypeSupported(t)) ?? '';
          this.recordedMimeType = mime || 'audio/webm';
          this.mediaRecorder = mime
            ? new MediaRecorder(this.mediaStream, { mimeType: mime })
            : new MediaRecorder(this.mediaStream);
          this.mediaRecorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) this.chunks.push(ev.data);
          };
          this.mediaRecorder.start(200);
        }
      }
    } catch {
      hasRealMic = false;
      this.simulatedOnly = true;
      cb.onStatusNote?.('当前网址未启用 HTTPS 或未授麦克风权限，可先点「演示说一句」或上滑「落纸」体验；上线 Vercel HTTPS 后即可随时真机录音');
      this.pumpSoftDemoLevel(cb.onLevel);
    }

    // 2. Try native browser Web Speech Recognition (zh-CN)
    const SpeechCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;

    if (SpeechCtor && hasRealMic) {
      try {
        const rec = new SpeechCtor();
        rec.lang = 'zh-CN';
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (ev) => {
          if (!this.active) return;
          let interim = '';
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const r = ev.results[i];
            const piece = r[0]?.transcript ?? '';
            if (r.isFinal) {
              this.finalSegments.push(piece);
            } else {
              interim += piece;
            }
          }
          this.latestTranscript = `${this.finalSegments.join('')}${interim}`.trim();
          cb.onTranscript(this.latestTranscript);
        };
        rec.onerror = () => {
          // Keep audio recording alive even if speech recognition hiccups
        };
        rec.onend = () => {
          // Restart silently if user is still recording
          if (this.active) {
            try {
              rec.start();
            } catch {
              // ignore
            }
          }
        };
        rec.start();
        this.recognition = rec;
        hasSpeechRec = true;
      } catch {
        hasSpeechRec = false;
      }
    }

    return { hasRealMic, hasSpeechRec };
  }

  private pumpRealLevel(onLevel: (v: number) => void) {
    if (!this.analyser) return;
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    const loop = () => {
      if (!this.active || !this.analyser) return;
      this.analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const n = (data[i] - 128) / 128;
        sum += n * n;
      }
      const rms = Math.sqrt(sum / data.length);
      const norm = Math.min(1, Math.max(0.06, rms * 4.8));
      onLevel(norm);
      this.levelRaf = requestAnimationFrame(loop);
    };
    this.levelRaf = requestAnimationFrame(loop);
  }

  private pumpSoftDemoLevel(onLevel: (v: number) => void) {
    let phase = 0;
    const loop = () => {
      if (!this.active || !this.simulatedOnly) return;
      phase += 0.08;
      const v = 0.24 + Math.abs(Math.sin(phase) * Math.cos(phase * 0.63)) * 0.56;
      onLevel(v);
      this.levelRaf = requestAnimationFrame(loop);
    };
    this.levelRaf = requestAnimationFrame(loop);
  }

  async stop(): Promise<VoiceSessionResult> {
    const durationSec = Math.max(1, Math.round((Date.now() - this.startedAt) / 1000));
    this.active = false;
    cancelAnimationFrame(this.levelRaf);
    window.clearInterval(this.simTimer);

    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.recognition = null;
    }

    let audioBlob: Blob | null = null;
    let finalMime = this.recordedMimeType || 'audio/webm';
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      audioBlob = await new Promise<Blob | null>((resolve) => {
        const mr = this.mediaRecorder!;
        mr.onstop = () => {
          if (this.chunks.length > 0) {
            finalMime = mr.mimeType || this.recordedMimeType || 'audio/webm';
            resolve(new Blob(this.chunks, { type: finalMime }));
          } else {
            resolve(null);
          }
        };
        try {
          mr.stop();
        } catch {
          resolve(null);
        }
      });
    }
    this.mediaRecorder = null;

    this.cleanupStreams();
    return {
      transcript: this.latestTranscript.trim(),
      audioBlob,
      mimeType: finalMime,
      durationSec,
    };
  }

  cancel() {
    this.stopImmediate();
  }

  private stopImmediate() {
    this.active = false;
    cancelAnimationFrame(this.levelRaf);
    window.clearInterval(this.simTimer);
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // ignore
      }
    }
    this.mediaRecorder = null;
    this.cleanupStreams();
  }

  private cleanupStreams() {
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((tr) => tr.stop());
      this.mediaStream = null;
    }
    if (this.analyserCtx) {
      this.analyserCtx.close().catch(() => {});
      this.analyserCtx = null;
      this.analyser = null;
    }
  }
}
