import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { getVoiceHealth, handleTranscribeAudio, type TranscribeRequestPayload } from './server/transcribeCore';
import { handlePolishNote, type PolishRequestPayload } from './server/polishCore';

function foldLocalApiPlugin(mode: string): Plugin {
  return {
    name: 'fold-local-api-middleware',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split('?')[0];
        if (url !== '/api/health' && url !== '/api/transcribe' && url !== '/api/polish') {
          if (url === '/api/polish' && req.method === 'POST') {
          try {
            const chunks: Buffer[] = [];
            for await (const chunk of req) {
              chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
            }
            const rawBody = Buffer.concat(chunks).toString('utf-8');
            const parsed = JSON.parse(rawBody) as Partial<PolishRequestPayload>;
            const result = await handlePolishNote(parsed, mergedEnv, passcode);
            res.statusCode = result.ok ? 200 : result.status;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.end(JSON.stringify(result));
          } catch (err) {
            console.error('[vite /api/polish] error:', err);
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ ok: false, code: 'BAD_REQUEST', message: '请求体解析失败' }));
          }
          return;
        }

        return next();
        }

        // Hot-read latest .env / .env.local so user can drop a key in without even restarting Vite!
        const fileEnv = loadEnv(mode, process.cwd(), '');
        const mergedEnv = {
          ...fileEnv,
          ...process.env,
        };
        const passcodeHeader = req.headers['x-fold-passcode'];
        const passcode = Array.isArray(passcodeHeader) ? passcodeHeader[0] : passcodeHeader;

        if (url === '/api/health' && req.method === 'GET') {
          const health = getVoiceHealth(mergedEnv, passcode);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(health));
          return;
        }

        if (url === '/api/transcribe' && req.method === 'POST') {
          try {
            const chunks: Buffer[] = [];
            for await (const chunk of req) {
              chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
            }
            const rawBody = Buffer.concat(chunks).toString('utf-8');
            const parsed = JSON.parse(rawBody) as Partial<TranscribeRequestPayload>;
            const result = await handleTranscribeAudio(parsed, mergedEnv, passcode);
            res.statusCode = result.ok ? 200 : result.status;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.end(JSON.stringify(result));
          } catch (err) {
            console.error('[vite /api/transcribe] error:', err);
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ ok: false, code: 'BAD_REQUEST', message: '请求体解析失败' }));
          }
          return;
        }

        if (url === '/api/polish' && req.method === 'POST') {
          try {
            const chunks: Buffer[] = [];
            for await (const chunk of req) {
              chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
            }
            const rawBody = Buffer.concat(chunks).toString('utf-8');
            const parsed = JSON.parse(rawBody) as Partial<PolishRequestPayload>;
            const result = await handlePolishNote(parsed, mergedEnv, passcode);
            res.statusCode = result.ok ? 200 : result.status;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.end(JSON.stringify(result));
          } catch (err) {
            console.error('[vite /api/polish] error:', err);
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ ok: false, code: 'BAD_REQUEST', message: '请求体解析失败' }));
          }
          return;
        }

        return next();
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react(), tailwindcss(), foldLocalApiPlugin(mode)],
}));
