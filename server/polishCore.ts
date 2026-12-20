// Restrained AI text-polishing core shared by Cloudflare Workers (/api/polish) and Vite dev middleware.
// Strictly preserves the user's own voice — never turns personal notes into preachy essays.

import { checkPasscode, type ServerVoiceEnv } from './transcribeCore';

export type PolishAction = 'condense' | 'steps' | 'title';

export interface PolishRequestPayload {
  action: PolishAction;
  content: string;
  title?: string;
  category?: 'memo' | 'todo' | 'idea';
}

export interface PolishSuccessResult {
  ok: true;
  provider: 'gemini' | 'sensevoice';
  model: string;
  action: PolishAction;
  content?: string;
  title?: string;
  todos?: string[];
}

export interface PolishErrorResult {
  ok: false;
  status: number;
  code: 'INVALID_PASSCODE' | 'BAD_REQUEST' | 'NO_PROVIDER' | 'UPSTREAM_ERROR';
  message: string;
}

export type PolishResult = PolishSuccessResult | PolishErrorResult;

const MAX_TEXT_CHARS = 4000;

function buildPolishPrompt(action: PolishAction, content: string, currentTitle?: string): string {
  const header = `你是中文闪念纸笺应用「折声 · Fold」的克制润色助手。
严格原则：100% 忠实于用户原本的语气、细节和表达，绝不添油加醋、绝不写成鸡汤或公众号口吻。
只输出合法 JSON，不附带任何解释或 Markdown 代码块。`;

  if (action === 'condense') {
    return `${header}
任务：把用户的口语记录「凝练去口语」——删去“呃、那个、就是说、其实吧”等赘词并理顺句读，保留原汁原味的细节与节奏。
输出 JSON：{"content": string}
${currentTitle ? `现有标题：${currentTitle}\n` : ''}原文：${content}`;
  }

  if (action === 'steps') {
    return `${header}
任务：把用户的想法「拆成待办步骤」——提炼为 2 到 5 条短小可执行的具体步骤，只拆出用户真正提到的事项，绝不凭空编造未说过的工作。
输出 JSON：{"todos": string[]}
${currentTitle ? `现有标题：${currentTitle}\n` : ''}原文：${content}`;
  }

  return `${header}
任务：为这段纸笺「拟一个短标题」——4 到 12 个字，克制、有杂志编辑感、自然准确，不加书名号或引号（除非原文就有书名）。
输出 JSON：{"title": string}
${currentTitle ? `旧标题参考：${currentTitle}\n` : ''}正文：${content}`;
}

export function parsePolishJson(
  rawText: string,
  action: PolishAction
): { content?: string; title?: string; todos?: string[] } | null {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const s = cleaned.indexOf('{');
  const e = cleaned.lastIndexOf('}');
  if (s === -1 || e <= s) return null;

  try {
    const obj = JSON.parse(cleaned.slice(s, e + 1)) as Record<string, unknown>;
    if (action === 'condense') {
      const content = typeof obj.content === 'string' ? obj.content.trim() : '';
      return content ? { content } : null;
    }
    if (action === 'title') {
      const title = typeof obj.title === 'string' ? obj.title.trim().replace(/^[“"「]|[”"」]$/g, '') : '';
      return title ? { title: title.slice(0, 22) } : null;
    }
    if (action === 'steps') {
      const rawTodos = Array.isArray(obj.todos) ? obj.todos : [];
      const todos = rawTodos
        .filter((x): x is string => typeof x === 'string')
        .map((x) => x.replace(/^\d+[.、)\s]+/, '').trim())
        .filter((x) => x.length >= 2)
        .slice(0, 6);
      return todos.length > 0 ? { todos } : null;
    }
    return null;
  } catch {
    return null;
  }
}

async function polishWithGemini(
  payload: PolishRequestPayload,
  env: ServerVoiceEnv,
  fetchImpl: typeof fetch
): Promise<PolishResult> {
  const apiKey = (env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return { ok: false, status: 503, code: 'NO_PROVIDER', message: '服务端尚未配置 GEMINI_API_KEY' };
  }

  const primaryModel = (env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
  const fallbacks = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.1-flash-lite'];
  const candidates = [primaryModel, ...fallbacks.filter((m) => m !== primaryModel)];
  const prompt = buildPolishPrompt(payload.action, payload.content, payload.title);

  let lastErr = 'Gemini 轻修暂不可用';

  for (const model of candidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    try {
      const signal =
        typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(8000)
          : undefined;
      const resp = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.25,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!resp.ok) {
        if (resp.status === 404 && candidates.length > 1) {
          lastErr = `模型 ${model} 不可用，正在尝试备用模型`;
          continue;
        }
        if (resp.status === 429) {
          return { ok: false, status: 429, code: 'UPSTREAM_ERROR', message: '今日 Gemini 免费频率已达上限，请稍后再试' };
        }
        return { ok: false, status: 502, code: 'UPSTREAM_ERROR', message: `Gemini 轻修返回异常（HTTP ${resp.status}）` };
      }

      const data = (await resp.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '';
      const parsed = parsePolishJson(rawText, payload.action);
      if (!parsed) {
        lastErr = '轻修结果解析失败';
        continue;
      }

      return {
        ok: true,
        provider: 'gemini',
        model,
        action: payload.action,
        ...parsed,
      };
    } catch {
      lastErr = '连接 Gemini 服务超时或网络异常';
    }
  }

  return { ok: false, status: 502, code: 'UPSTREAM_ERROR', message: lastErr };
}

async function polishWithSiliconFlow(
  payload: PolishRequestPayload,
  env: ServerVoiceEnv,
  fetchImpl: typeof fetch
): Promise<PolishResult> {
  const apiKey = (env.SILICONFLOW_API_KEY || '').trim();
  if (!apiKey) {
    return { ok: false, status: 503, code: 'NO_PROVIDER', message: '服务端尚未配置 SILICONFLOW_API_KEY' };
  }
  const model = (env.SILICONFLOW_LLM_MODEL || 'Qwen/Qwen2.5-7B-Instruct').trim();
  try {
    const resp = await fetchImpl('https://api.siliconflow.cn/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.25,
        messages: [{ role: 'user', content: buildPolishPrompt(payload.action, payload.content, payload.title) }],
      }),
    });
    if (!resp.ok) {
      return { ok: false, status: 502, code: 'UPSTREAM_ERROR', message: `轻修模型返回异常（HTTP ${resp.status}）` };
    }
    const data = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const rawText = data.choices?.[0]?.message?.content || '';
    const parsed = parsePolishJson(rawText, payload.action);
    if (!parsed) {
      return { ok: false, status: 502, code: 'UPSTREAM_ERROR', message: '轻修结果解析失败' };
    }
    return {
      ok: true,
      provider: 'sensevoice',
      model,
      action: payload.action,
      ...parsed,
    };
  } catch {
    return { ok: false, status: 502, code: 'UPSTREAM_ERROR', message: '轻修服务网络异常' };
  }
}

export async function handlePolishNote(
  payload: Partial<PolishRequestPayload>,
  env: ServerVoiceEnv,
  suppliedPasscode?: string | null,
  fetchImpl: typeof fetch = fetch
): Promise<PolishResult> {
  const { requiresPasscode, passcodeValid } = checkPasscode(env, suppliedPasscode);
  if (requiresPasscode && !passcodeValid) {
    return {
      ok: false,
      status: 401,
      code: 'INVALID_PASSCODE',
      message: '专属暗号未填写或不正确，请打开右上角「画室 → 语音」填写暗号',
    };
  }

  const action = payload.action;
  if (action !== 'condense' && action !== 'steps' && action !== 'title') {
    return { ok: false, status: 400, code: 'BAD_REQUEST', message: '不支持的轻修动作' };
  }

  const content = typeof payload.content === 'string' ? payload.content.trim() : '';
  if (!content) {
    return { ok: false, status: 400, code: 'BAD_REQUEST', message: '纸笺内容为空，请先写或说几句' };
  }
  if (content.length > MAX_TEXT_CHARS) {
    return { ok: false, status: 400, code: 'BAD_REQUEST', message: '单次轻修字数请控制在 4000 字以内' };
  }

  const normalized: PolishRequestPayload = {
    action,
    content,
    title: typeof payload.title === 'string' ? payload.title.trim() : undefined,
    category: payload.category,
  };

  if ((env.GEMINI_API_KEY || '').trim()) {
    return polishWithGemini(normalized, env, fetchImpl);
  }
  if ((env.SILICONFLOW_API_KEY || '').trim()) {
    return polishWithSiliconFlow(normalized, env, fetchImpl);
  }
  return { ok: false, status: 503, code: 'NO_PROVIDER', message: '云端轻修尚未配置 API Key' };
}
