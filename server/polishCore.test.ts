import { describe, expect, it } from 'vitest';
import { handlePolishNote, parsePolishJson } from './polishCore';

describe('polishCore (/api/polish Restrained AI Polish Backend)', () => {
  it('parses structured polish responses cleanly across condense, steps, and title actions', () => {
    expect(parsePolishJson('```json\n{"content":"把三个核心问题写在纸上聊透就行。"}\n```', 'condense')).toEqual({
      content: '把三个核心问题写在纸上聊透就行。',
    });

    expect(parsePolishJson('{"title":"“周末老街三件小事”"}', 'title')).toEqual({
      title: '周末老街三件小事',
    });

    expect(
      parsePolishJson('{"todos":["1. 给房东转水电费","2、取冬天大衣","3) 买肉桂卷"]}', 'steps')
    ).toEqual({
      todos: ['给房东转水电费', '取冬天大衣', '买肉桂卷'],
    });
  });

  it('enforces passcode protection when FOLD_ACCESS_PASSCODE is configured', async () => {
    const res = await handlePolishNote(
      { action: 'condense', content: '测试一下去口语' },
      { GEMINI_API_KEY: 'gm-test', FOLD_ACCESS_PASSCODE: 'fold88' },
      'wrong'
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(401);
      expect(res.code).toBe('INVALID_PASSCODE');
    }
  });

  it('calls Gemini Flash-Lite and falls back gracefully on 404 model alias', async () => {
    const urls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      urls.push(url);
      if (url.includes('gemini-3.5-flash-lite')) {
        return new Response('not found', { status: 404 });
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: '{"content":"开会不必堆砌冗长 PPT，把三个核心问题落在纸上聊透更高效。"}' }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const res = await handlePolishNote(
      { action: 'condense', content: '呃那个我觉得开会不用做那么多 PPT，把三个核心问题写纸上聊透就行' },
      { GEMINI_API_KEY: 'gm-live', FOLD_ACCESS_PASSCODE: 'pass' },
      'pass',
      mockFetch
    );

    expect(urls.length).toBe(2);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.provider).toBe('gemini');
      expect(res.model).toBe('gemini-flash-lite-latest');
      expect(res.content).toContain('三个核心问题');
    }
  });
});
