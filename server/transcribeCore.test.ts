import { describe, expect, it } from 'vitest';
import {
  checkPasscode,
  getVoiceHealth,
  handleTranscribeAudio,
  normalizeAudioMimeType,
  parseStructuredModelJson,
} from './transcribeCore';

const SAMPLE_B64 = Buffer.from('fake-opus-audio-bytes-for-unit-test-1234567890').toString('base64');

describe('transcribeCore (Cloud Serverless Voice Backend)', () => {
  it('normalizes browser codec-qualified audio MIME types cleanly for Gemini', () => {
    expect(normalizeAudioMimeType('audio/webm;codecs=opus')).toBe('audio/webm');
    expect(normalizeAudioMimeType('audio/mp4; codecs=mp4a.40.2')).toBe('audio/mp4');
    expect(normalizeAudioMimeType('audio/x-m4a')).toBe('audio/mp4');
    expect(normalizeAudioMimeType(undefined)).toBe('audio/webm');
  });

  it('enforces personal passcode lock when FOLD_ACCESS_PASSCODE is configured', async () => {
    const env = { GEMINI_API_KEY: 'test-key', FOLD_ACCESS_PASSCODE: 'fold2026' };
    expect(checkPasscode(env, '')).toEqual({ requiresPasscode: true, passcodeValid: false });
    expect(checkPasscode(env, 'wrong')).toEqual({ requiresPasscode: true, passcodeValid: false });
    expect(checkPasscode(env, 'fold2026')).toEqual({ requiresPasscode: true, passcodeValid: true });

    const denied = await handleTranscribeAudio({ audioBase64: SAMPLE_B64, mimeType: 'audio/webm' }, env, 'wrong');
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.status).toBe(401);
      expect(denied.code).toBe('INVALID_PASSCODE');
    }
  });

  it('reports configured voice providers accurately in health check', () => {
    const health = getVoiceHealth(
      { GEMINI_API_KEY: 'gm-key', SILICONFLOW_API_KEY: 'sf-key', FOLD_ACCESS_PASSCODE: '1234' },
      '1234'
    );
    expect(health.ok).toBe(true);
    expect(health.requiresPasscode).toBe(true);
    expect(health.passcodeValid).toBe(true);
    expect(health.defaultProvider).toBe('gemini');
    expect(health.providers).toEqual({ gemini: true, sensevoice: true });
  });

  it('parses tri-state structured JSON: memo when untimed, todo when timed, idea for reflections', () => {
    const shortParsed = parseStructuredModelJson(`\`\`\`json
      {
        "transcript": "大风刮过的时候，整条街安静了。",
        "todoContent": "大风刮过的时候，整条街安静了",
        "dueLabel": null,
        "ideaTitle": "大风刮过",
        "ideaContent": "大风刮过的时候，整条街安静了。",
        "recommended": "idea"
      }
    \`\`\``);
    expect(shortParsed).not.toBeNull();
    expect(shortParsed?.ideaTitle).toBeUndefined();
    expect(shortParsed?.recommended).toBe('idea');

    const untimedMemo = parseStructuredModelJson(
      JSON.stringify({
        transcript: '楼下新开的咖啡店拿铁味道挺干净',
        todoContent: '楼下新开的咖啡店拿铁味道挺干净',
        dueLabel: null,
        ideaTitle: null,
        ideaContent: '楼下新开的咖啡店拿铁味道挺干净。',
        recommended: 'todo', // no time cue -> gently normalized to 'memo'
      })
    );
    expect(untimedMemo?.dueLabel).toBeUndefined();
    expect(untimedMemo?.recommended).toBe('memo');

    const timedTodo = parseStructuredModelJson(
      JSON.stringify({
        transcript: '明天上午十点记得给房东转水电费，顺便去干洗店把大衣取回来，别又拖到周末。',
        todoContent: '给房东转水电费，顺便去干洗店取大衣',
        dueLabel: '明天 10:00',
        ideaTitle: '别再把小事拖到周末',
        ideaContent: '明天上午十点记得给房东转水电费，顺便去干洗店把大衣取回来，别又拖到周末。',
        recommended: 'todo',
      })
    );
    expect(timedTodo?.dueLabel).toBe('明天 10:00');
    expect(timedTodo?.ideaTitle).toBe('别再把小事拖到周末');
    expect(timedTodo?.recommended).toBe('todo');
  });

  it('transcribes via Gemini Flash and falls back cleanly on 404 model alias', async () => {
    const calledUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('gemini-3.5-flash-lite')) {
        return new Response('model not found', { status: 404 });
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      transcript: '明天下午三点买杯瑞幸生椰拿铁',
                      todoContent: '买杯瑞幸生椰拿铁',
                      dueLabel: '明天 15:00',
                      ideaTitle: null,
                      ideaContent: '明天下午三点买杯瑞幸生椰拿铁',
                      recommended: 'todo',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const res = await handleTranscribeAudio(
      { audioBase64: SAMPLE_B64, mimeType: 'audio/webm;codecs=opus', provider: 'gemini' },
      { GEMINI_API_KEY: 'gm-test', FOLD_ACCESS_PASSCODE: 'abc' },
      'abc',
      mockFetch
    );

    expect(calledUrls.length).toBe(2);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.provider).toBe('gemini');
      expect(res.model).toBe('gemini-flash-lite-latest');
      expect(res.dueLabel).toBe('明天 15:00');
      expect(res.todoContent).toBe('买杯瑞幸生椰拿铁');
      expect(res.recommended).toBe('todo');
    }
  });

  it('supports SiliconFlow SenseVoiceSmall secondary slot with optional Qwen polish', async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/audio/transcriptions')) {
        return new Response(JSON.stringify({ text: '今晚散步觉得路灯下的影子特别温柔' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  transcript: '今晚散步觉得路灯下的影子特别温柔',
                  todoContent: '今晚去散步',
                  dueLabel: '今晚',
                  ideaTitle: null,
                  ideaContent: '今晚散步觉得路灯下的影子特别温柔。',
                  recommended: 'idea',
                }),
              },
            },
          ],
        }),
        { status: 200 }
      );
    };

    const res = await handleTranscribeAudio(
      { audioBase64: SAMPLE_B64, mimeType: 'audio/mp4', provider: 'sensevoice' },
      { SILICONFLOW_API_KEY: 'sf-test' },
      undefined,
      mockFetch
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.provider).toBe('sensevoice');
      expect(res.recommended).toBe('idea');
      expect(res.transcript).toBe('今晚散步觉得路灯下的影子特别温柔');
    }
  });

  it('rejects oversized base64 audio payloads cleanly with 413', async () => {
    const huge = 'A'.repeat(3_700_000);
    const res = await handleTranscribeAudio({ audioBase64: huge, mimeType: 'audio/webm' }, { GEMINI_API_KEY: 'k' });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(413);
      expect(res.code).toBe('PAYLOAD_TOO_LARGE');
    }
  });
});
