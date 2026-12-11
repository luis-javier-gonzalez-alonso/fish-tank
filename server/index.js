import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachWebSocketServer } from './ws.js';
import { WorldEngine } from './world-engine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const SPA_ROUTES = new Set(['/', '/local', '/world']);

function safeStaticPath(urlPath) {
  const clean = decodeURIComponent(urlPath.split('?')[0]);
  if (clean.includes('..') || clean.startsWith('/server') || clean.startsWith('/data') || clean.startsWith('/tests')) {
    return null;
  }
  const rel = clean.replace(/^\/+/, '');
  if (!rel) return path.join(ROOT_DIR, 'index.html');
  const full = path.resolve(ROOT_DIR, rel);
  if (!full.startsWith(ROOT_DIR + path.sep)) return null;
  return full;
}

export function createWorldServer(opts = {}) {
  const engine = new WorldEngine({
    dataFile: opts.dataFile || process.env.WORLD_DATA_FILE || path.join(ROOT_DIR, 'data/world-tank.json'),
    feedCooldownMs: opts.feedCooldownMs ?? (process.env.WORLD_FEED_COOLDOWN_MS ? Number(process.env.WORLD_FEED_COOLDOWN_MS) : undefined),
    addCooldownMs: opts.addCooldownMs ?? (process.env.WORLD_ADD_COOLDOWN_MS ? Number(process.env.WORLD_ADD_COOLDOWN_MS) : undefined),
    broadcastMs: opts.broadcastMs,
  });

  const httpServer = http.createServer((req, res) => {
    const rawUrl = req.url || '/';
    const urlPath = rawUrl.split('?')[0].replace(/\/+$/, '') || '/';

    // World status endpoint for the Tank Selector landing screen
    if (req.method === 'GET' && urlPath === '/api/world/status') {
      const status = engine.getStatusSummary();
      const body = JSON.stringify(status);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(body);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    // SPA routes (/, /local, /world) all serve index.html
    const filePath = SPA_ROUTES.has(urlPath)
      ? path.join(ROOT_DIR, 'index.html')
      : safeStaticPath(urlPath);

    if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=60',
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    fs.createReadStream(filePath).pipe(res);
  });

  const wsServer = attachWebSocketServer(httpServer, '/ws/world', (client) => {
    engine.addClient(client);
  });

  const closeAll = () =>
    new Promise((resolve) => {
      engine.shutdown();
      wsServer.close();
      httpServer.close(() => resolve());
    });

  return { httpServer, wsServer, engine, closeAll };
}

// Run directly via `node server/index.js` or `npm start`
const isEntry = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isEntry) {
  const port = Number(process.env.PORT || 8765);
  const host = process.env.HOST || '0.0.0.0';
  const { httpServer, closeAll } = createWorldServer();

  httpServer.listen(port, host, () => {
    console.log(`ASCII Fish Tank server listening on http://localhost:${port}`);
    console.log(`  Selector:   http://localhost:${port}/`);
    console.log(`  Local Tank: http://localhost:${port}/local`);
    console.log(`  World Tank: http://localhost:${port}/world`);
  });

  const shutdown = async () => {
    await closeAll();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
