// Shared stateless transcription & dual-proposal core for Cloudflare Workers and Vite local dev middleware.
// Supports Google Gemini Flash (primary native multimodal audio) and SiliconFlow FunAudioLLM/SenseVoiceSmall (secondary slot).

export type CloudVoiceProvider = 'gemini' | 'sensevoice';
export type CloudRecommendedCategory = 'memo' | 'todo' | 'idea';

export interface ServerVoiceEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  SILICONFLOW_API_KEY?: string;
  SILICONFLOW_LLM_MODEL?: string;
  FOLD_ACCESS_PASSCODE?: string;
}

export interface VoiceHealthResponse {
  ok: boolean;
  requiresPasscode: boolean;
  passcodeValid: boolean;
  defaultProvider: CloudVoiceProvider | 'none';
  providers: {
    gemini: boolean;
    sensevoice: boolean;
  };
  geminiModel: string;
}

export interface TranscribeRequestPayload {
  audioBase64: string;
  mimeType: string;
  provider?: 'auto' | CloudVoiceProvider;
  durationSec?: number;
}

export interface TranscribeSuccessResult {
  ok: true;
  provider: CloudVoiceProvider;
  model: string;
  transcript: string;
  todoContent: string;
  dueLabel?: string;
  ideaTitle?: string;
  ideaContent: string;
  recommended: CloudRecommendedCategory;
}

export interface TranscribeErrorResult {
  ok: false;
  status: number;
  code: 'INVALID_PASSCODE' | 'BAD_REQUEST' | 'PAYLOAD_TOO_LARGE' | 'NO_PROVIDER' | 'UPSTREAM_ERROR';
  message: string;
}

export type TranscribeResult = TranscribeSuccessResult | TranscribeErrorResult;

// ~3.6 MB base64 cap (~2.7 MB binary audio)
const MAX_BASE64_CHARS = 3_600_000;

const RESTRAINED_SYSTEM_PROMPT = `你是中文闪念纸笺应用「折声 · Fold」的听写与克制整理助手。
请仔细聆听用户的原声录音（可能是普通话、轻声口语、或中英混说），严格遵循「克制忠实」原则输出一个 JSON 对象，不要输出任何额外说明或 Markdown 代码块：
1. transcript：高精度的原话转写，使用自然简体中文（保留用户原本夹杂的英文单词）和流畅标点。
2. dueLabel：检测原话是否包含**任何时间表达**——包括具体时间（如“明天上午十点”→“明天 10:00”、“周五下午”、“今晚 20:00”、“周末”）或相对口语时间（如“等一下”→“5分钟后”、“一会儿”→“5分钟后”、“十分钟后”、“半小时后”）；如果原话完全没提任何时间，必须填 null。
3. todoContent：正面卡（随记/待办）的克制整理文本——仅去除“嗯、呃、啊、那个、就是说”等口头禅，100% 保留用户原本的用词和意图。若含时间表达，整理成干脆的待办行动句；若不含时间，保留温和自然的随记语气，绝不编造未说过的步骤。
4. ideaContent：背面卡（灵感纸笺）文本——去除明显口头禅并理顺标点，**忠实保留用户自己的语气、意象和留白，绝不改写成油腻鸡汤、说教或公众号文风**。
5. ideaTitle：仅当 ideaContent 去掉标点后超过 16 个字时，提炼一个 4–10 字的克制编辑风短标题；如果是 16 字以内的短句，必须填 null（不要把短句重复写成标题）。
6. recommended：严格遵循三态规则——如果原话包含任何时间表达（dueLabel 非空）则填 "todo"；若不含时间且偏向感悟/观点/金句/创意填 "idea"；其余日常记录与零压力备忘一律填 "memo"。

严格输出 JSON 字段：
{"transcript": string, "todoContent": string, "dueLabel": string | null, "ideaTitle": string | null, "ideaContent": string, "recommended": "memo" | "todo" | "idea"}`;

export function timingSafeEqualStr(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

export function normalizeAudioMimeType(raw?: string): string {
  const base = (raw || 'audio/webm').split(';')[0].trim().toLowerCase();
  if (
    base === 'audio/webm' ||
    base === 'audio/mp4' ||
    base === 'audio/mpeg' ||
    base === 'audio/mp3' ||
    base === 'audio/ogg' ||
    base === 'audio/wav' ||
    base === 'audio/aac' ||
    base === 'audio/x-m4a' ||
    base === 'audio/m4a'
  ) {
    return base === 'audio/m4a' || base === 'audio/x-m4a' ? 'audio/mp4' : base;
  }
  return 'audio/webm';
}

function extensionForMime(mime: string): string {
  if (mime.includes('mp4') || mime.includes('aac')) return 'm4a';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  return 'webm';
}

export function checkPasscode(env: ServerVoiceEnv, supplied?: string | null): {
  requiresPasscode: boolean;
  passcodeValid: boolean;
} {
  const expected = (env.FOLD_ACCESS_PASSCODE || '').trim();
  if (!expected) {
    return { requiresPasscode: false, passcodeValid: true };
  }
  const cleanSupplied = (supplied || '').trim();
  return {
    requiresPasscode: true,
    passcodeValid: cleanSupplied.length > 0 && timingSafeEqualStr(expected, cleanSupplied),
  };
}

export function getVoiceHealth(env: ServerVoiceEnv, suppliedPasscode?: string | null): VoiceHealthResponse {
  const hasGemini = Boolean((env.GEMINI_API_KEY || '').trim());
  const hasSenseVoice = Boolean((env.SILICONFLOW_API_KEY || '').trim());
  const { requiresPasscode, passcodeValid } = checkPasscode(env, suppliedPasscode);
  const defaultProvider: CloudVoiceProvider | 'none' = hasGemini
    ? 'gemini'
    : hasSenseVoice
      ? 'sensevoice'
      : 'none';

  return {
    ok: true,
    requiresPasscode,
    passcodeValid,
    defaultProvider,
    providers: {
      gemini: hasGemini,
      sensevoice: hasSenseVoice,
    },
    geminiModel: (env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  };
}

export function parseStructuredModelJson(rawText: string): {
  transcript: string;
  todoContent: string;
  dueLabel?: string;
  ideaTitle?: string;
  ideaContent: string;
  recommended: CloudRecommendedCategory;
} | null {
  const trimmed = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const jsonStart = trimmed.indexOf('{');
  const jsonEnd = trimmed.lastIndexOf('}');
  if (jsonStart === -1 || jsonEnd <= jsonStart) return null;

  try {
    const obj = JSON.parse(trimmed.slice(jsonStart, jsonEnd + 1)) as Record<string, unknown>;
    const transcript = typeof obj.transcript === 'string' ? obj.transcript.trim() : '';
    const todoContent = typeof obj.todoContent === 'string' ? obj.todoContent.trim() : '';
    const ideaContent = typeof obj.ideaContent === 'string' ? obj.ideaContent.trim() : '';
    const baseText = transcript || ideaContent || todoContent;
    if (!baseText) return null;

    const finalIdeaContent = ideaContent || baseText;
    const strippedIdea = finalIdeaContent.replace(/[，,。！？!?；;“”"「」\s]/g, '');

    let ideaTitle =
      typeof obj.ideaTitle === 'string' && obj.ideaTitle.trim() && obj.ideaTitle.trim().toLowerCase() !== 'null'
        ? obj.ideaTitle.trim()
        : undefined;
    // Enforce restraint invariant: crisp short sentences (<=16 chars) should not duplicate a title
    if (strippedIdea.length <= 16) {
      ideaTitle = undefined;
    }

    const dueLabel =
      typeof obj.dueLabel === 'string' && obj.dueLabel.trim() && obj.dueLabel.trim().toLowerCase() !== 'null'
        ? obj.dueLabel.trim()
        : undefined;

    let recommended: CloudRecommendedCategory;
    if (dueLabel) {
      recommended = obj.recommended === 'idea' ? 'idea' : 'todo';
    } else if (obj.recommended === 'idea') {
      recommended = 'idea';
    } else if (obj.recommended === 'todo') {
      recommended = 'memo';
    } else {
      recommended = 'memo';
    }

    return {
      transcript: transcript || baseText,
      todoContent: todoContent || baseText,
      dueLabel,
      ideaTitle,
      ideaContent: finalIdeaContent,
      recommended,
    };
  } catch {
    return null;
  }
}

async function transcribeWithGemini(
  audioBase64: string,
  mimeType: string,
  env: ServerVoiceEnv,
  fetchImpl: typeof fetch
): Promise<TranscribeResult> {
  const apiKey = (env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return { ok: false, status: 503, code: 'NO_PROVIDER', message: '服务端尚未配置 GEMINI_API_KEY' };
  }

  const primaryModel = (env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
  const fallbacks = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.1-flash-lite'];
  const candidates = [primaryModel, ...fallbacks.filter((m) => m !== primaryModel)];

  let lastError = 'Gemini 接口暂不可用';

  for (const model of candidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const body = {
      systemInstruction: {
        parts: [{ text: RESTRAINED_SYSTEM_PROMPT }],
      },
      contents: [
        {
          role: 'user',
          parts: [
            {
              inline_data: {
                mime_type: mimeType,
                data: audioBase64,
              },
            },
            {
              text: '请仔细听这段原声，按要求直接输出 JSON。如果音频几乎完全静音或无人声，请把 transcript 设为空字符串 ""。',
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.15,
        responseMimeType: 'application/json',
      },
    };

    try {
      const resp = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        console.error(`[Fold Gemini] model=${model} status=${resp.status} body=${errText.slice(0, 300)}`);
        if (resp.status === 404 && candidates.length > 1) {
          lastError = `模型 ${model} 不可用，正在尝试备用模型`;
          continue;
        }
        if (resp.status === 429) {
          return {
            ok: false,
            status: 429,
            code: 'UPSTREAM_ERROR',
            message: 'Gemini 今日免费额度或每分钟频率已达上限，请稍后再试',
          };
        }
        if (resp.status === 401 || resp.status === 403) {
          return {
            ok: false,
            status: 502,
            code: 'UPSTREAM_ERROR',
            message: '服务端 GEMINI_API_KEY 无效或未开通权限，请检查环境变量',
          };
        }
        return {
          ok: false,
          status: 502,
          code: 'UPSTREAM_ERROR',
          message: `Gemini 转写返回异常（HTTP ${resp.status}）`,
        };
      }

      const data = (await resp.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '';
      const parsed = parseStructuredModelJson(rawText);

      if (!parsed) {
        return {
          ok: false,
          status: 422,
          code: 'BAD_REQUEST',
          message: '这段录音似乎太轻或未听清人声，请靠近麦克风再试一句',
        };
      }

      return {
        ok: true,
        provider: 'gemini',
        model,
        ...parsed,
      };
    } catch (err) {
      console.error(`[Fold Gemini] network error model=${model}:`, err);
      lastError = '连接 Gemini 服务超时或网络异常';
    }
  }

  return { ok: false, status: 502, code: 'UPSTREAM_ERROR', message: lastError };
}

function decodeBase64ToBytes(base64: string): Uint8Array {
  const binaryStr = atob(base64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return bytes;
}

async function transcribeWithSenseVoice(
  audioBase64: string,
  mimeType: string,
  env: ServerVoiceEnv,
  fetchImpl: typeof fetch
): Promise<TranscribeResult> {
  const apiKey = (env.SILICONFLOW_API_KEY || '').trim();
  if (!apiKey) {
    return { ok: false, status: 503, code: 'NO_PROVIDER', message: '服务端尚未配置 SILICONFLOW_API_KEY' };
  }

  try {
    const binary = decodeBase64ToBytes(audioBase64);
    const audioBlob = new Blob([binary.buffer as ArrayBuffer], { type: mimeType });
    const form = new FormData();
    form.append('file', audioBlob, `fold.${extensionForMime(mimeType)}`);
    form.append('model', 'FunAudioLLM/SenseVoiceSmall');

    const asrResp = await fetchImpl('https://api.siliconflow.cn/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
    });

    if (!asrResp.ok) {
      const errText = await asrResp.text().catch(() => '');
      console.error(`[Fold SenseVoice] status=${asrResp.status} body=${errText.slice(0, 300)}`);
      return {
        ok: false,
        status: 502,
        code: 'UPSTREAM_ERROR',
        message: `SenseVoice 转写返回异常（HTTP ${asrResp.status}）`,
      };
    }

    const asrData = (await asrResp.json()) as { text?: string };
    const transcript = (asrData.text || '').trim();
    if (!transcript) {
      return {
        ok: false,
        status: 422,
        code: 'BAD_REQUEST',
        message: '这段录音未识别到清晰人声，请再说一次',
      };
    }

    const llmModel = (env.SILICONFLOW_LLM_MODEL || 'Qwen/Qwen2.5-7B-Instruct').trim();
    try {
      const chatResp = await fetchImpl('https://api.siliconflow.cn/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: llmModel,
          temperature: 0.2,
          messages: [
            { role: 'system', content: RESTRAINED_SYSTEM_PROMPT },
            { role: 'user', content: `以下为语音听写原文，请按规则输出严格 JSON：\n${transcript}` },
          ],
        }),
      });
      if (chatResp.ok) {
        const chatData = (await chatResp.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = chatData.choices?.[0]?.message?.content || '';
        const parsed = parseStructuredModelJson(content);
        if (parsed) {
          return {
            ok: true,
            provider: 'sensevoice',
            model: `SenseVoiceSmall + ${llmModel}`,
            ...parsed,
            transcript,
          };
        }
      }
    } catch (err) {
      console.error('[Fold SenseVoice] optional LLM polish fallback:', err);
    }

    return {
      ok: true,
      provider: 'sensevoice',
      model: 'FunAudioLLM/SenseVoiceSmall',
      transcript,
      todoContent: transcript,
      ideaContent: transcript,
      recommended: 'memo',
    };
  } catch (err) {
    console.error('[Fold SenseVoice] error:', err);
    return { ok: false, status: 502, code: 'UPSTREAM_ERROR', message: '连接硅基流动服务超时或网络异常' };
  }
}

export async function handleTranscribeAudio(
  payload: Partial<TranscribeRequestPayload>,
  env: ServerVoiceEnv,
  suppliedPasscode?: string | null,
  fetchImpl: typeof fetch = fetch
): Promise<TranscribeResult> {
  const { requiresPasscode, passcodeValid } = checkPasscode(env, suppliedPasscode);
  if (requiresPasscode && !passcodeValid) {
    return {
      ok: false,
      status: 401,
      code: 'INVALID_PASSCODE',
      message: '专属暗号未填写或不正确，请打开右上角「画室 → 语音」填写暗号',
    };
  }

  const audioBase64 = typeof payload.audioBase64 === 'string' ? payload.audioBase64.trim() : '';
  if (!audioBase64 || audioBase64.length < 32) {
    return { ok: false, status: 400, code: 'BAD_REQUEST', message: '缺少有效音频内容' };
  }
  if (audioBase64.length > MAX_BASE64_CHARS) {
    return {
      ok: false,
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: '单条闪念音频超出长度上限，建议控制在 2 分钟以内',
    };
  }

  const mimeType = normalizeAudioMimeType(payload.mimeType);
  const hasGemini = Boolean((env.GEMINI_API_KEY || '').trim());
  const hasSenseVoice = Boolean((env.SILICONFLOW_API_KEY || '').trim());

  let chosen: CloudVoiceProvider | null = null;
  if (payload.provider === 'gemini') {
    chosen = hasGemini ? 'gemini' : null;
  } else if (payload.provider === 'sensevoice') {
    chosen = hasSenseVoice ? 'sensevoice' : null;
  } else {
    chosen = hasGemini ? 'gemini' : hasSenseVoice ? 'sensevoice' : null;
  }

  if (!chosen) {
    return {
      ok: false,
      status: 503,
      code: 'NO_PROVIDER',
      message: '云端语音引擎尚未配置 API Key（请在环境变量中填入 GEMINI_API_KEY 或 SILICONFLOW_API_KEY）',
    };
  }

  if (chosen === 'gemini') {
    return transcribeWithGemini(audioBase64, mimeType, env, fetchImpl);
  }
  return transcribeWithSenseVoice(audioBase64, mimeType, env, fetchImpl);
}
