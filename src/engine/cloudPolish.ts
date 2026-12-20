import { resolveApiBaseUrl } from './cloudTranscribe';
import { buildIdeaTitle, cleanSpokenChinese, extractTodosFromClause } from './thoughtOrganizer';
import type { FoldNote, FoldSettings } from '../types/fold';

export type PolishAction = 'condense' | 'steps' | 'title';

export interface PolishPreview {
  action: PolishAction;
  source: 'cloud' | 'local';
  modelLabel: string;
  content?: string;
  title?: string;
  todos?: string[];
  note?: string;
}

/**
 * 离线/本地克制轻修兜底，确保无网或未填暗号时依然可以流畅预览前后对照
 */
export function buildLocalPolishPreview(
  action: PolishAction,
  content: string,
  existingTitle?: string
): PolishPreview {
  const cleaned = cleanSpokenChinese(content)
    .replace(/(?:我觉得|其实|大概|差不多|应该就是|然后就)[，,\s]*/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (action === 'condense') {
    const polished = cleaned
      .replace(/[，,]+$/g, '')
      .replace(/([，,])\1+/g, '$1');
    const finalContent =
      polished && polished !== content.trim()
        ? polished
        : cleanSpokenChinese(content);
    return {
      action,
      source: 'local',
      modelLabel: '本地克制精修',
      content: finalContent,
    };
  }

  if (action === 'steps') {
    const rawClauses = cleanSpokenChinese(content)
      .split(/[。！？!?；;\n]+/)
      .flatMap((seg) => extractTodosFromClause(seg).map((t) => t.text))
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);
    const deduped = Array.from(new Set(rawClauses)).slice(0, 6);
    return {
      action,
      source: 'local',
      modelLabel: '本地步骤拆解',
      todos: deduped.length > 0 ? deduped : [cleanSpokenChinese(content).slice(0, 28)],
    };
  }

  // action === 'title'
  const candidate =
    buildIdeaTitle(cleanSpokenChinese(content)) ||
    cleanSpokenChinese(content)
      .replace(/[。！？!?，,；;].*$/, '')
      .trim()
      .slice(0, 12) ||
    existingTitle ||
    '一页轻记';
  return {
    action,
    source: 'local',
    modelLabel: '本地短标题',
    title: candidate,
  };
}

/**
 * 优先请求云端 /api/polish（走免费高速 Gemini Flash-Lite），
 * 仅返回预览结果，绝不覆盖原文；离线或超时则平滑降级本地预览。
 */
export async function requestNotePolish(
  action: PolishAction,
  note: FoldNote,
  settings: FoldSettings
): Promise<PolishPreview> {
  const sourceText =
    note.category === 'todo' && note.todos.length > 0 && !note.content.trim()
      ? note.todos.map((t) => t.text).join('；')
      : note.content.trim() || note.title?.trim() || '';

  if (!sourceText) {
    return buildLocalPolishPreview(action, '写下一句再轻修吧', note.title);
  }

  if (settings.voiceEngine === 'local') {
    return buildLocalPolishPreview(action, sourceText, note.title);
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10000);
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (settings.accessPasscode.trim()) {
      headers['x-fold-passcode'] = settings.accessPasscode.trim();
    }
    const base = resolveApiBaseUrl(settings.cloudApiBaseUrl);
    const resp = await fetch(`${base}/api/polish`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        action,
        content: sourceText,
        title: note.title,
        category: note.category,
      }),
    });

    const data = (await resp.json().catch(() => null)) as
      | {
          ok: true;
          provider: string;
          model: string;
          content?: string;
          title?: string;
          todos?: string[];
        }
      | { ok: false; code?: string; message?: string }
      | null;

    if (resp.ok && data && data.ok) {
      return {
        action,
        source: 'cloud',
        modelLabel: `AI 轻修 · ${data.model}`,
        content: data.content,
        title: data.title,
        todos: data.todos,
      };
    }

    const fallback = buildLocalPolishPreview(action, sourceText, note.title);
    return {
      ...fallback,
      note: data && !data.ok && data.code === 'INVALID_PASSCODE' ? '未连云端暗号，已用本地预览' : undefined,
    };
  } catch {
    return buildLocalPolishPreview(action, sourceText, note.title);
  } finally {
    window.clearTimeout(timer);
  }
}
