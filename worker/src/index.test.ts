import { describe, expect, it } from 'vitest';
import worker from './index';

describe('Cloudflare Worker (fold-voice-api)', () => {
  it('handles CORS preflight cleanly for GitHub Pages origin', async () => {
    const req = new Request('https://fold-voice-api.workers.dev/api/transcribe', {
      method: 'OPTIONS',
      headers: { Origin: 'https://apollopaul24-boop.github.io' },
    });
    const res = await worker.fetch(req, {});
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://apollopaul24-boop.github.io');
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('x-fold-passcode');
  });

  it('serves health status on /api/health with passcode verification', async () => {
    const req = new Request('https://fold-voice-api.workers.dev/api/health', {
      method: 'GET',
      headers: {
        Origin: 'https://apollopaul24-boop.github.io',
        'x-fold-passcode': 'mycode',
      },
    });
    const res = await worker.fetch(req, {
      GEMINI_API_KEY: 'gm-live',
      FOLD_ACCESS_PASSCODE: 'mycode',
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      ok: boolean;
      requiresPasscode: boolean;
      passcodeValid: boolean;
      providers: { gemini: boolean };
    };
    expect(data.ok).toBe(true);
    expect(data.requiresPasscode).toBe(true);
    expect(data.passcodeValid).toBe(true);
    expect(data.providers.gemini).toBe(true);
  });

  it('blocks /api/transcribe with 401 when passcode does not match', async () => {
    const req = new Request('https://fold-voice-api.workers.dev/api/transcribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-fold-passcode': 'wrong',
      },
      body: JSON.stringify({ audioBase64: 'A'.repeat(64), mimeType: 'audio/mp4' }),
    });
    const res = await worker.fetch(req, {
      GEMINI_API_KEY: 'gm-live',
      FOLD_ACCESS_PASSCODE: 'secret123',
    });
    expect(res.status).toBe(401);
    const data = (await res.json()) as { code: string };
    expect(data.code).toBe('INVALID_PASSCODE');
  });

  it('blocks /api/polish with 401 when passcode does not match and 400 on bad JSON', async () => {
    const deniedReq = new Request('https://fold-voice-api.workers.dev/api/polish', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-fold-passcode': 'wrong',
      },
      body: JSON.stringify({ action: 'title', content: '测试标题提炼' }),
    });
    const deniedRes = await worker.fetch(deniedReq, {
      GEMINI_API_KEY: 'gm-live',
      FOLD_ACCESS_PASSCODE: 'secret123',
    });
    expect(deniedRes.status).toBe(401);

    const badJsonReq = new Request('https://fold-voice-api.workers.dev/api/polish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    const badRes = await worker.fetch(badJsonReq, { GEMINI_API_KEY: 'gm-live' });
    expect(badRes.status).toBe(400);
  });
});
