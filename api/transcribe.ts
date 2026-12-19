import { handleTranscribeAudio, type TranscribeRequestPayload } from '../server/transcribeCore';

export async function POST(request: Request): Promise<Response> {
  try {
    const passcode = request.headers.get('x-fold-passcode');
    let body: Partial<TranscribeRequestPayload>;
    try {
      body = (await request.json()) as Partial<TranscribeRequestPayload>;
    } catch {
      return Response.json(
        { ok: false, code: 'BAD_REQUEST', message: '请求体必须为合法 JSON' },
        { status: 400 }
      );
    }

    const result = await handleTranscribeAudio(body, process.env, passcode);
    if (!result.ok) {
      return Response.json(result, {
        status: result.status,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    return Response.json(result, {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    console.error('[api/transcribe] unexpected error:', err);
    return Response.json(
      { ok: false, code: 'UPSTREAM_ERROR', message: '云端转写发生意外错误，请稍后重试' },
      { status: 500 }
    );
  }
}
