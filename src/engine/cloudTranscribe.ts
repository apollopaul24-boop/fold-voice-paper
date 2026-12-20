import { extractTimeTrigger, extractTodosFromClause } from './thoughtOrganizer';
import type { DualProposals, FoldSettings, NoteCategory, VoiceEngineChoice } from '../types/fold';

export interface CloudVoiceHealth {
  reachable: boolean;
  requiresPasscode: boolean;
  passcodeValid: boolean;
  defaultProvider: 'gemini' | 'sensevoice' | 'none';
  providers: {
    gemini: boolean;
    sensevoice: boolean;
  };
  geminiModel: string;
}

export interface CloudTranscribeSuccess {
  ok: true;
  provider: 'gemini' | 'sensevoice';
  model: string;
  transcript: string;
  todoContent: string;
  dueLabel?: string;
  ideaTitle?: string;
  ideaContent: string;
  recommended: NoteCategory;
}

export interface CloudTranscribeFailure {
  ok: false;
  code: 'INVALID_PASSCODE' | 'NO_PROVIDER' | 'PAYLOAD_TOO_LARGE' | 'BAD_REQUEST' | 'UPSTREAM_ERROR' | 'NETWORK';
  message: string;
}

export type CloudTranscribeResponse = CloudTranscribeSuccess | CloudTranscribeFailure;

function makeId(prefix = 'n') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('音频编码失败'));
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

const DEFAULT_BUILD_API_BASE = (
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL || ''
)
  .trim()
  .replace(/\/+$/, '');

export function resolveApiBaseUrl(overrideUrl?: string): string {
  const custom = (overrideUrl || '').trim().replace(/\/+$/, '');
  return custom || DEFAULT_BUILD_API_BASE;
}

export async function fetchVoiceHealth(passcode?: string, apiBaseUrl?: string): Promise<CloudVoiceHealth> {
  try {
    const headers: Record<string, string> = {};
    if (passcode?.trim()) {
      headers['x-fold-passcode'] = passcode.trim();
    }
    const base = resolveApiBaseUrl(apiBaseUrl);
    const resp = await fetch(`${base}/api/health`, {
      method: 'GET',
      headers,
      cache: 'no-store',
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    const data = (await resp.json()) as Partial<CloudVoiceHealth>;
    return {
      reachable: true,
      requiresPasscode: Boolean(data.requiresPasscode),
      passcodeValid: data.passcodeValid !== false,
      defaultProvider: data.defaultProvider ?? 'none',
      providers: {
        gemini: Boolean(data.providers?.gemini),
        sensevoice: Boolean(data.providers?.sensevoice),
      },
      geminiModel: data.geminiModel || 'gemini-3.5-flash-lite',
    };
  } catch {
    return {
      reachable: false,
      requiresPasscode: false,
      passcodeValid: true,
      defaultProvider: 'none',
      providers: { gemini: false, sensevoice: false },
      geminiModel: 'gemini-3.5-flash-lite',
    };
  }
}

export async function transcribeAudioCloud(params: {
  audioBlob: Blob;
  mimeType: string;
  durationSec: number;
  preferredEngine: VoiceEngineChoice;
  passcode?: string;
  apiBaseUrl?: string;
}): Promise<CloudTranscribeResponse> {
  if (params.preferredEngine === 'local') {
    return { ok: false, code: 'NO_PROVIDER', message: '当前设置为仅本地模式' };
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 28000);

  try {
    const audioBase64 = await blobToBase64(params.audioBlob);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (params.passcode?.trim()) {
      headers['x-fold-passcode'] = params.passcode.trim();
    }

    const base = resolveApiBaseUrl(params.apiBaseUrl);
    const resp = await fetch(`${base}/api/transcribe`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        audioBase64,
        mimeType: params.mimeType || params.audioBlob.type || 'audio/webm',
        durationSec: params.durationSec,
        provider: params.preferredEngine,
      }),
    });

    const data = (await resp.json().catch(() => null)) as
      | (CloudTranscribeSuccess & { code?: string; message?: string })
      | { ok: false; code?: CloudTranscribeFailure['code']; message?: string }
      | null;

    if (!resp.ok || !data || !data.ok) {
      return {
        ok: false,
        code: (data && 'code' in data && data.code ? data.code : resp.status === 401 ? 'INVALID_PASSCODE' : 'UPSTREAM_ERROR') as CloudTranscribeFailure['code'],
        message: (data && 'message' in data && data.message) || `云端转写请求失败（HTTP ${resp.status}）`,
      };
    }

    return data;
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      code: 'NETWORK',
      message: aborted ? '云端转写响应超时，已切回本地整理' : '云端转写暂未连通，已自动回退本地模式',
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export function buildDualProposalsFromCloud(
  cloud: CloudTranscribeSuccess,
  settings: FoldSettings,
  audioId?: string,
  durationSec?: number
): DualProposals {
  const now = Date.now();
  const primaryText = cloud.todoContent || cloud.transcript;
  const ideaContent = cloud.ideaContent || cloud.transcript;

  // 在设备本机时区下，优先结合原文与云端 dueLabel 解析精确目标时间戳 dueAt
  const fromTranscript = extractTimeTrigger(cloud.transcript, now);
  const fromCloudLabel = cloud.dueLabel ? extractTimeTrigger(cloud.dueLabel, now) : undefined;
  const resolvedTime = fromTranscript ?? fromCloudLabel ?? (cloud.dueLabel ? { dueLabel: cloud.dueLabel } : undefined);

  const hasTimeTrigger = Boolean(resolvedTime);
  const primaryCategory: NoteCategory = hasTimeTrigger ? 'todo' : 'memo';
  const todos = hasTimeTrigger ? extractTodosFromClause(primaryText) : [];
  const recommended: NoteCategory = hasTimeTrigger
    ? 'todo'
    : cloud.recommended === 'idea'
      ? 'idea'
      : 'memo';

  return {
    hasTimeTrigger,
    recommended,
    primary: {
      id: makeId(hasTimeTrigger ? 'todo' : 'memo'),
      createdAt: now,
      category: primaryCategory,
      dueLabel: resolvedTime?.dueLabel,
      dueAt: resolvedTime?.dueAt,
      content: primaryText,
      rawTranscript: cloud.transcript,
      todos,
      audioId,
      audioDurationSec: durationSec,
      polishedBy: 'ai',
      skinUsed: settings.skinId,
    },
    idea: {
      id: makeId('idea'),
      createdAt: now,
      category: 'idea',
      title: cloud.ideaTitle,
      content: ideaContent,
      rawTranscript: cloud.transcript,
      todos: [],
      audioId,
      audioDurationSec: durationSec,
      polishedBy: 'ai',
      skinUsed: settings.skinId,
    },
  };
}
