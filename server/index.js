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

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'no-referrer',
};

const SPA_ROUTES = new Set(['/', '/local', '/world']);
const PUBLIC_PREFIXES = ['/css/', '/js/'];

function safeStaticPath(urlPath) {
  let clean;
  try {
    clean = decodeURIComponent(urlPath.split('?')[0]);
  } catch {
    return { badRequest: true, path: null };
  }

  if (clean.includes('\0') || clean.includes('..') || clean.includes('\\')) {
    return { badRequest: false, path: null };
  }

  // Strict allowlist: only index.html, /css/*, and /js/* may be served statically
  const allowed =
    clean === '/index.html' ||
    PUBLIC_PREFIXES.some((prefix) => clean.startsWith(prefix));
  if (!allowed) {
    return { badRequest: false, path: null };
  }

  const rel = clean.replace(/^\/+/, '');
  const full = path.resolve(ROOT_DIR, rel);
  if (!full.startsWith(ROOT_DIR + path.sep)) {
    return { badRequest: false, path: null };
  }
  return { badRequest: false, path: full };
}

export function createWorldServer(opts = {}) {
  const trustProxy = opts.trustProxy ?? (process.env.TRUST_PROXY === 'true');
  const maxClients = opts.maxClients ?? (process.env.WORLD_MAX_CLIENTS ? Number(process.env.WORLD_MAX_CLIENTS) : 200);

  const engine = new WorldEngine({
    dataFile: opts.dataFile || process.env.WORLD_DATA_FILE || path.join(ROOT_DIR, 'data/world-tank.json'),
    feedCooldownMs: opts.feedCooldownMs ?? (process.env.WORLD_FEED_COOLDOWN_MS ? Number(process.env.WORLD_FEED_COOLDOWN_MS) : undefined),
    addCooldownMs: opts.addCooldownMs ?? (process.env.WORLD_ADD_COOLDOWN_MS ? Number(process.env.WORLD_ADD_COOLDOWN_MS) : undefined),
    broadcastMs: opts.broadcastMs,
  });

  const httpServer = http.createServer((req, res) => {
    const rawUrl = req.url || '/';
    const urlPath = rawUrl.split('?')[0].replace(/\/+$/, '') || '/';

    if (req.method === 'GET' && urlPath === '/api/world/status') {
      const status = engine.getStatusSummary();
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify(status));
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    let filePath;
    if (SPA_ROUTES.has(urlPath)) {
      filePath = path.join(ROOT_DIR, 'index.html');
    } else {
      const resolved = safeStaticPath(urlPath);
      if (resolved.badRequest) {
        res.writeHead(400, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad Request');
        return;
      }
      filePath = resolved.path;
    }

    let stat;
    try {
      if (!filePath) throw new Error('forbidden');
      stat = fs.statSync(filePath);
      if (!stat.isFile()) throw new Error('not-file');
    } catch {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': contentType,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=60',
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end();
    });
    stream.pipe(res);
  });

  const wsServer = attachWebSocketServer(
    httpServer,
    '/ws/world',
    (client) => engine.addClient(client),
    { trustProxy, maxClients },
  );

  const closeAll = () =>
    new Promise((resolve) => {
      engine.shutdown();
      wsServer.close();
      httpServer.close(() => resolve());
    });

  return { httpServer, wsServer, engine, closeAll };
}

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
