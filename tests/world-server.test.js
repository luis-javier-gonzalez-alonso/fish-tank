import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { CONFIG } from '../js/config.js';
import { createWorldServer } from '../server/index.js';

function waitForMessage(ws, predicate, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Timed out waiting for WebSocket message'));
    }, timeoutMs);

    const onMsg = (ev) => {
      let data;
      try {
        data = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (predicate(data)) {
        cleanup();
        resolve(data);
      }
    };

    const cleanup = () => {
      clearTimeout(timer);
      ws.removeEventListener('message', onMsg);
    };

    ws.addEventListener('message', onMsg);
  });
}

function openWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages = [];
    ws.addEventListener('message', (ev) => {
      try {
        messages.push(JSON.parse(String(ev.data)));
      } catch {
        // Ignore
      }
    });
    ws.addEventListener('open', () => resolve({ ws, messages }));
    ws.addEventListener('error', (err) => reject(err));
  });
}

test('World server serves subpaths, blocks private paths, syncs multi-client actions, enforces cooldowns, and persists state', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fish-tank-world-'));
  const dataFile = path.join(tmpDir, 'world-tank.json');

  const srv1 = createWorldServer({
    dataFile,
    feedCooldownMs: 2500,
    addCooldownMs: 2500,
    broadcastMs: 120,
  });

  await new Promise((resolve) => srv1.httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = srv1.httpServer.address();
  const baseHttp = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}/ws/world`;

  try {
    // 1. Subpath routing & static asset security
    for (const route of ['/', '/local', '/world']) {
      const res = await fetch(`${baseHttp}${route}`);
      assert.equal(res.status, 200, `Route ${route} should return 200`);
      const html = await res.text();
      assert.ok(html.includes('id="tank-selector"'), `Route ${route} serves SPA index.html`);
    }

    const blockedPaths = [
      '/server/index.js',
      '/package.json',
      '/.gitignore',
      '/.git/HEAD',
      '/tests/simulation.test.js',
    ];
    for (const p of blockedPaths) {
      const res = await fetch(`${baseHttp}${p}`);
      assert.equal(res.status, 404, `Sensitive path ${p} must return 404`);
    }

    // Malformed percent-encoding must return 400 without crashing the server
    const malformed = await fetch(`${baseHttp}/%E0%A4%A`);
    assert.equal(malformed.status, 400, 'Malformed URI returns 400 Bad Request');

    // Public static assets & security headers work properly
    const cssRes = await fetch(`${baseHttp}/css/style.css`);
    assert.equal(cssRes.status, 200);
    assert.equal(cssRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(cssRes.headers.get('x-frame-options'), 'SAMEORIGIN');

    // Cross-origin WebSocket upgrade (CSWSH) must be rejected with 403
    const cswshStatus = await new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1',
        port,
        path: '/ws/world',
        headers: {
          Connection: 'Upgrade',
          Upgrade: 'websocket',
          'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
          'Sec-WebSocket-Version': '13',
          Origin: 'https://evil.example',
        },
      });
      req.on('response', (res) => resolve(res.statusCode));
      req.on('error', reject);
      req.end();
    });
    assert.equal(cswshStatus, 403, 'Cross-origin WebSocket upgrade rejected with 403');

    const statusRes = await fetch(`${baseHttp}/api/world/status`);
    assert.equal(statusRes.status, 200);
    const status = await statusRes.json();
    assert.equal(status.maxCreatures, CONFIG.WORLD_MAX_CREATURES);
    assert.equal(status.alive, 14, 'Fresh World Tank seeds 14 starter creatures');

    // 2. Connect two concurrent viewers
    const clientA = await openWs(wsUrl);
    const clientB = await openWs(wsUrl);

    try {
      const snapB = await waitForMessage(clientB.ws, (m) => m.type === 'snapshot' && m.viewers === 2);
      assert.equal(snapB.maxCreatures, CONFIG.WORLD_MAX_CREATURES);
      assert.equal(snapB.features.autoFeedSmart, false, 'World autofeed smart is off by default');
      assert.equal(snapB.features.autoFeedFlakes, false, 'World autofeed flakes is off by default');
      assert.equal(snapB.features.depthLayers, true, 'World depthLayers is enabled by default');
      assert.equal(snapB.features.avoidOverlap, true, 'World avoidOverlap is enabled by default');
      assert.ok(snapB.creatures.every((c) => Number.isFinite(c.z) && c.z >= 0 && c.z <= 2), 'World creatures include valid z depth');
      assert.ok(new Set(snapB.creatures.map((c) => Math.round(c.z))).size === 3, 'World starter creatures span all 3 depth layers');
      assert.ok(snapB.foods.every((f) => Number.isFinite(f.z) && f.z >= 0 && f.z <= 2), 'World foods include valid z depth');

      // Separate rate keys for testing two independent visitors on localhost
      const wsClients = [...srv1.engine.clients];
      assert.equal(wsClients[0].ip, '127.0.0.1');
      wsClients[0].rateKey = 'visitor-a';
      wsClients[1].rateKey = 'visitor-b';

      // 3. Visitor A feeds flakes -> Visitor B sees flakes immediately
      const feedSeenByB = waitForMessage(
        clientB.ws,
        (m) => m.type === 'snapshot' && m.event?.kind === 'feed' && m.foods.some((f) => f.type === 'flakes'),
      );
      clientA.ws.send(JSON.stringify({ type: 'feed', food: 'flakes' }));
      const afterFeed = await feedSeenByB;
      assert.ok(afterFeed.foods.filter((f) => f.type === 'flakes').length >= CONFIG.FLAKE_DROP_COUNT);

      // 4. Immediate repeat feed from Visitor A hits cooldown
      const cooldownRejected = waitForMessage(
        clientA.ws,
        (m) => m.type === 'cooldowns' && m.rejected === 'feed',
      );
      clientA.ws.send(JSON.stringify({ type: 'feed', food: 'minnows' }));
      const cdMsg = await cooldownRejected;
      assert.ok(cdMsg.feedRemainingMs > 0);

      // 5. Disallowed rename action is rejected
      const errPromise = waitForMessage(clientA.ws, (m) => m.type === 'error');
      clientA.ws.send(JSON.stringify({ type: 'rename', id: afterFeed.creatures[0].id, name: 'Hack' }));
      const errMsg = await errPromise;
      assert.ok(errMsg.message.includes('not permitted'));

      // 6. Visitor B adds a Seahorse -> Visitor A receives updated creature list
      const addSeenByA = waitForMessage(
        clientA.ws,
        (m) => m.type === 'snapshot' && m.event?.kind === 'add' && m.creatures.length === 15,
      );
      clientB.ws.send(JSON.stringify({ type: 'add_creature', species: 'seahorse' }));
      const afterAdd = await addSeenByA;
      assert.equal(afterAdd.creatures.length, 15);
      assert.ok(afterAdd.event.name && !/\d/.test(afterAdd.event.name));

      // Verify rate-limit map pruning clears expired entries
      srv1.engine.pruneRateLimits(Date.now() + 10000);
      assert.equal(srv1.engine.rateLimits.size, 0, 'Expired rate-limit entries are pruned');
    } finally {
      clientA.ws.close();
      clientB.ws.close();
    }
  } finally {
    await srv1.closeAll();
  }

  // 7. Persistence across server restart
  assert.ok(fs.existsSync(dataFile), 'World state persisted to disk');
  const srv2 = createWorldServer({ dataFile });
  try {
    const restoredStatus = srv2.engine.getStatusSummary();
    assert.equal(restoredStatus.total, 15, 'Restarted World server restores all 15 creatures from disk');
  } finally {
    await srv2.closeAll();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
