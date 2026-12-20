import {
  getVoiceHealth,
  handleTranscribeAudio,
  type ServerVoiceEnv,
  type TranscribeRequestPayload,
} from '../../server/transcribeCore';
import { handlePolishNote, type PolishRequestPayload } from '../../server/polishCore';

export interface WorkerEnv extends ServerVoiceEnv {
  ALLOWED_ORIGINS?: string;
}

const DEFAULT_ALLOWED_ORIGINS = [
  'https://apollopaul24-boop.github.io',
  'http://localhost:5190',
  'http://127.0.0.1:5190',
];

function resolveAllowedOrigin(origin: string | null, env: WorkerEnv): string {
  if (!origin) return '*';
  const extra = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowList = [...DEFAULT_ALLOWED_ORIGINS, ...extra];

  if (allowList.includes('*') || allowList.includes(origin)) {
    return origin;
  }
  // Allow private LAN preview origins (e.g. http://192.168.x.x:5190) during local testing
  if (/^https?:\/\/(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)[\d.]+(:\d+)?$/.test(origin)) {
    return origin;
  }
  return DEFAULT_ALLOWED_ORIGINS[0];
}

function buildCorsHeaders(origin: string | null, env: WorkerEnv): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': resolveAllowedOrigin(origin, env),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-fold-passcode',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
    'Cache-Control': 'no-store',
  };
}

function jsonResp(body: unknown, status: number, origin: string | null, env: WorkerEnv): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...buildCorsHeaders(origin, env),
    },
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const origin = request.headers.get('Origin');
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: buildCorsHeaders(origin, env),
      });
    }

    const passcode = request.headers.get('x-fold-passcode');

    if ((path === '/' || path === '/api/health') && request.method === 'GET') {
      const health = getVoiceHealth(env, passcode);
      return jsonResp(
        {
          service: 'fold-voice-api',
          ...health,
        },
        200,
        origin,
        env
      );
    }

    if (path === '/api/transcribe' && request.method === 'POST') {
      let body: Partial<TranscribeRequestPayload>;
      try {
        body = (await request.json()) as Partial<TranscribeRequestPayload>;
      } catch {
        return jsonResp(
          { ok: false, code: 'BAD_REQUEST', message: '请求体必须为合法 JSON' },
          400,
          origin,
          env
        );
      }

      const result = await handleTranscribeAudio(body, env, passcode);
      return jsonResp(result, result.ok ? 200 : result.status, origin, env);
    }

    if (path === '/api/polish' && request.method === 'POST') {
      let body: Partial<PolishRequestPayload>;
      try {
        body = (await request.json()) as Partial<PolishRequestPayload>;
      } catch {
        return jsonResp(
          { ok: false, code: 'BAD_REQUEST', message: '请求体必须为合法 JSON' },
          400,
          origin,
          env
        );
      }

      const result = await handlePolishNote(body, env, passcode);
      return jsonResp(result, result.ok ? 200 : result.status, origin, env);
    }

    return jsonResp(
      { ok: false, code: 'NOT_FOUND', message: `Unsupported route: ${request.method} ${path}` },
      404,
      origin,
      env
    );
  },
};
