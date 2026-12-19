import { getVoiceHealth } from '../server/transcribeCore';

export async function GET(request: Request): Promise<Response> {
  try {
    const passcode = request.headers.get('x-fold-passcode');
    const health = getVoiceHealth(process.env, passcode);
    return Response.json(health, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('[api/health] unexpected error:', err);
    return Response.json({ ok: false, message: 'Health check failed' }, { status: 500 });
  }
}
