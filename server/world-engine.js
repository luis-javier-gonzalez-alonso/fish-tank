import fs from 'node:fs';
import path from 'node:path';
import { CONFIG, WORLD_DEFAULT_FEATURES } from '../js/config.js';
import { SPECIES } from '../js/species.js';
import { FOOD_TYPES } from '../js/foods.js';
import { Tank } from '../js/tank.js';
import { encodeTextFrame } from './ws.js';

export class WorldEngine {
  constructor(opts = {}) {
    this.dataFile = opts.dataFile || path.resolve(process.cwd(), 'data/world-tank.json');
    this.feedCooldownMs = opts.feedCooldownMs ?? CONFIG.WORLD_FEED_COOLDOWN_MS;
    this.addCooldownMs = opts.addCooldownMs ?? CONFIG.WORLD_ADD_COOLDOWN_MS;
    this.broadcastMs = opts.broadcastMs ?? CONFIG.WORLD_BROADCAST_MS;

    this.tank = new Tank(CONFIG.WORLD_COLS, CONFIG.WORLD_ROWS, {
      maxCreatures: CONFIG.WORLD_MAX_CREATURES,
      maxFoods: CONFIG.WORLD_MAX_FOODS,
      maxAlgae: CONFIG.WORLD_MAX_ALGAE,
      popCapScale: CONFIG.WORLD_MAX_CREATURES / CONFIG.MAX_CREATURES,
    });
    this.tank.features = { ...WORLD_DEFAULT_FEATURES };
    this.tank.speed = 1; // World Tank always runs at true real-time 1s/s

    this.clients = new Set();
    this.rateLimits = new Map(); // key (ip/clientId) -> { lastFeedMs, lastAddMs }
    this.lastActiveMs = Date.now();
    this.simTimer = null;
    this.broadcastTimer = null;
    this.saveCounter = 0;

    this.loadOrSeed();
  }

  loadOrSeed() {
    let loaded = false;
    try {
      if (fs.existsSync(this.dataFile)) {
        const raw = fs.readFileSync(this.dataFile, 'utf8');
        const parsed = JSON.parse(raw);
        loaded = this.tank.loadFromJSON(parsed);
        // Enforce World server policy regardless of saved local flags
        this.tank.features = { ...WORLD_DEFAULT_FEATURES };
        this.tank.speed = 1;
        this.lastActiveMs = Date.now();
      }
    } catch (err) {
      loaded = false;
    }

    if (!loaded) {
      this.seedWorldEcosystem();
      this.saveToDisk();
    }
  }

  seedWorldEcosystem() {
    this.tank.clearTank();
    this.tank.features = { ...WORLD_DEFAULT_FEATURES };
    this.tank.speed = 1;

    // Lush starter community for the shared World Tank (14 creatures spread across Front/Mid/Back depth planes)
    this.tank.addCreature('jellyfish', { stage: 1, x: this.tank.cols * 0.42, y: this.tank.rows * 0.38, z: 0, silent: true });
    this.tank.addCreature('jellyfish', { stage: 0, x: this.tank.cols * 0.62, y: this.tank.rows * 0.44, z: 2, silent: true });
    this.tank.addCreature('guppy', { stage: 1, x: this.tank.cols * 0.22, y: this.tank.rows * 0.30, z: 0, silent: true });
    this.tank.addCreature('guppy', { stage: 1, x: this.tank.cols * 0.25, y: this.tank.rows * 0.34, z: 1, silent: true });
    this.tank.addCreature('guppy', { stage: 0, x: this.tank.cols * 0.28, y: this.tank.rows * 0.32, z: 1, silent: true });
    this.tank.addCreature('guppy', { stage: 0, x: this.tank.cols * 0.30, y: this.tank.rows * 0.37, z: 2, silent: true });
    this.tank.addCreature('goldfish', { stage: 1, x: this.tank.cols * 0.74, y: this.tank.rows * 0.42, z: 0, silent: true });
    this.tank.addCreature('goldfish', { stage: 0, x: this.tank.cols * 0.78, y: this.tank.rows * 0.48, z: 1, silent: true });
    this.tank.addCreature('catfish', { stage: 1, x: this.tank.cols * 0.35, y: this.tank.rows - 3, z: 1, silent: true });
    this.tank.addCreature('catfish', { stage: 0, x: this.tank.cols * 0.55, y: this.tank.rows - 3, z: 2, silent: true });
    this.tank.addCreature('seahorse', { stage: 1, x: this.tank.cols * 0.16, y: this.tank.rows * 0.66, z: 0, silent: true });
    this.tank.addCreature('crab', { stage: 1, x: this.tank.cols * 0.68, y: this.tank.rows - 2.5, z: 0, silent: true });
    this.tank.addCreature('manta', { stage: 1, x: this.tank.cols * 0.50, y: this.tank.rows * 0.24, z: 2, silent: true });
    this.tank.addCreature('shark', { stage: 0, x: this.tank.cols * 0.84, y: this.tank.rows * 0.36, z: 1, silent: true });

    // Seed a few floor algae patches across depth layers so bottom dwellers start with a living bed
    const algaeSeeds = [
      [0.22, 0],
      [0.44, 1],
      [0.66, 2],
      [0.82, 1],
    ];
    for (const [frac, z] of algaeSeeds) {
      this.tank.dropFood('algae', this.tank.cols * frac, this.tank.rows - 2.1, { settled: true, z });
    }
    this.lastActiveMs = Date.now();
  }

  saveToDisk() {
    try {
      const dir = path.dirname(this.dataFile);
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${this.dataFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.tank.toJSON()), 'utf8');
      fs.renameSync(tmp, this.dataFile);
    } catch {
      // Non-fatal in read-only environments
    }
  }

  catchUpIfIdle() {
    const now = Date.now();
    const idleSec = (now - this.lastActiveMs) / 1000;
    if (idleSec >= 30) {
      this.tank.simulateOffline(idleSec);
      this.lastActiveMs = now;
      this.saveToDisk();
    } else if (!this.simTimer) {
      this.tank.timeOfDaySec = (this.tank.timeOfDaySec + Math.max(0, idleSec)) % 86400;
      this.lastActiveMs = now;
    }
  }

  startLoop() {
    if (this.simTimer) return;
    this.catchUpIfIdle();
    let prevMs = Date.now();

    this.simTimer = setInterval(() => {
      const now = Date.now();
      const dt = Math.min((now - prevMs) / 1000, 0.25);
      prevMs = now;
      this.lastActiveMs = now;
      this.tank.step(dt);

      this.saveCounter += 1;
      if (this.saveCounter >= 100) {
        // Persist every ~5 seconds while active and prune stale rate-limit records
        this.saveCounter = 0;
        this.pruneRateLimits(now);
        this.saveToDisk();
      }
    }, CONFIG.TICK_MS);

    this.broadcastTimer = setInterval(() => {
      this.broadcastSnapshot();
    }, this.broadcastMs);
  }

  stopLoop() {
    if (this.simTimer) {
      clearInterval(this.simTimer);
      this.simTimer = null;
    }
    if (this.broadcastTimer) {
      clearInterval(this.broadcastTimer);
      this.broadcastTimer = null;
    }
    this.saveToDisk();
  }

  getStatusSummary() {
    if (!this.simTimer) {
      this.catchUpIfIdle();
    }
    const alive = this.tank.creatures.filter((c) => c.alive).length;
    return {
      alive,
      total: this.tank.creatures.length,
      maxCreatures: this.tank.maxCreatures,
      days: Math.floor(this.tank.elapsedSec / 86400),
      viewers: this.clients.size,
      theme: this.tank.getResolvedTheme(),
    };
  }

  buildSnapshot(event = null) {
    const cols = Math.max(1, this.tank.cols);
    const rows = Math.max(1, this.tank.rows);
    return {
      type: 'snapshot',
      serverTimeMs: Date.now(),
      elapsedSec: +this.tank.elapsedSec.toFixed(1),
      timeOfDaySec: +this.tank.timeOfDaySec.toFixed(1),
      visualTick: +this.tank.visualTick.toFixed(2),
      viewers: this.clients.size,
      maxCreatures: this.tank.maxCreatures,
      features: { ...this.tank.features },
      event,
      creatures: this.tank.creatures.map((c) => ({
        id: c.id,
        name: c.name,
        speciesId: c.speciesId,
        trait: c.trait,
        stage: c.stage,
        xNorm: +(c.x / cols).toFixed(4),
        yNorm: +(c.y / rows).toFixed(4),
        z: +(c.z ?? 0).toFixed(2),
        vxNorm: +(c.vx / cols).toFixed(5),
        vyNorm: +(c.vy / rows).toFixed(5),
        dir: c.dir,
        hunger: +c.hunger.toFixed(3),
        ageSec: +c.ageSec.toFixed(1),
        maxLifespanSec: Number.isFinite(c.maxLifespanSec) ? Math.round(c.maxLifespanSec) : null,
        deadAgeSec: +c.deadAgeSec.toFixed(1),
        stageAgeSec: +c.stageAgeSec.toFixed(1),
        nextStageSec: Number.isFinite(c.nextStageSec) ? Math.round(c.nextStageSec) : null,
        alive: c.alive,
        state: c.state,
        pulseTimer: +c.pulseTimer.toFixed(1),
        resonating: Boolean(c.resonating),
        emote: c.emote || null,
        eatenCount: c.eatenCount,
        causeOfDeath: c.causeOfDeath || null,
      })),
      foods: this.tank.foods.map((f) => ({
        id: f.id,
        type: f.type,
        xNorm: +(f.x / cols).toFixed(4),
        yNorm: +(f.y / rows).toFixed(4),
        z: +(f.z ?? 0).toFixed(2),
        dir: f.dir,
        symbolIndex: f.symbolIndex,
        settled: f.settled,
        entering: f.entering,
      })),
    };
  }

  pruneRateLimits(now = Date.now()) {
    const ttl = Math.max(this.feedCooldownMs, this.addCooldownMs);
    for (const [key, rec] of this.rateLimits) {
      if (now - rec.lastFeedMs > ttl && now - rec.lastAddMs > ttl) {
        this.rateLimits.delete(key);
      }
    }
  }

  broadcastSnapshot(event = null) {
    if (this.clients.size === 0) return;
    // Serialize and frame once for all connected viewers
    const frame = encodeTextFrame(this.buildSnapshot(event));
    for (const client of this.clients) {
      client.sendRaw(frame);
    }
  }

  getRateKey(client) {
    // Use IP when real remote address exists; include client id fallback for local tests if needed
    return client.rateKey || client.ip || client.id;
  }

  getCooldownState(client) {
    const key = this.getRateKey(client);
    const rec = this.rateLimits.get(key) || { lastFeedMs: 0, lastAddMs: 0 };
    const now = Date.now();
    return {
      feedRemainingMs: Math.max(0, this.feedCooldownMs - (now - rec.lastFeedMs)),
      addRemainingMs: Math.max(0, this.addCooldownMs - (now - rec.lastAddMs)),
      feedCooldownMs: this.feedCooldownMs,
      addCooldownMs: this.addCooldownMs,
    };
  }

  addClient(client) {
    this.clients.add(client);
    if (this.clients.size === 1) {
      this.startLoop();
    }

    // Send initial authoritative state + visitor's current cooldowns
    client.sendJSON(this.buildSnapshot());
    client.sendJSON({ type: 'cooldowns', ...this.getCooldownState(client) });

    // Notify other viewers of updated online count
    if (this.clients.size > 1) {
      this.broadcastSnapshot();
    }

    client.on('message', (raw) => this.handleClientMessage(client, raw));
    client.on('close', () => this.removeClient(client));
  }

  removeClient(client) {
    if (!this.clients.delete(client)) return;
    if (this.clients.size === 0) {
      this.stopLoop();
    } else {
      this.broadcastSnapshot();
    }
  }

  handleClientMessage(client, rawText) {
    let msg;
    try {
      msg = JSON.parse(rawText);
    } catch {
      client.sendJSON({ type: 'error', message: 'Invalid JSON payload.' });
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    const now = Date.now();
    const key = this.getRateKey(client);
    const rec = this.rateLimits.get(key) || { lastFeedMs: 0, lastAddMs: 0 };

    if (msg.type === 'feed') {
      const foodId = msg.food;
      if (!FOOD_TYPES[foodId]) {
        client.sendJSON({ type: 'error', message: 'Unknown food type.' });
        return;
      }
      const remaining = this.feedCooldownMs - (now - rec.lastFeedMs);
      if (remaining > 0) {
        client.sendJSON({
          type: 'cooldowns',
          ...this.getCooldownState(client),
          rejected: 'feed',
        });
        return;
      }

      rec.lastFeedMs = now;
      this.rateLimits.set(key, rec);
      this.tank.addSmartFood(foodId);
      this.saveToDisk();
      client.sendJSON({ type: 'cooldowns', ...this.getCooldownState(client) });
      this.broadcastSnapshot({ kind: 'feed', food: foodId });
      return;
    }

    if (msg.type === 'add_creature') {
      const speciesId = msg.species;
      if (!SPECIES[speciesId]) {
        client.sendJSON({ type: 'error', message: 'Unknown species.' });
        return;
      }
      if (this.tank.creatures.length >= this.tank.maxCreatures) {
        client.sendJSON({
          type: 'error',
          message: `World tank is at capacity (${this.tank.maxCreatures} creatures).`,
        });
        return;
      }
      const remaining = this.addCooldownMs - (now - rec.lastAddMs);
      if (remaining > 0) {
        client.sendJSON({
          type: 'cooldowns',
          ...this.getCooldownState(client),
          rejected: 'add_creature',
        });
        return;
      }

      const created = this.tank.addCreature(speciesId, { stage: 0 });
      if (!created) return;

      rec.lastAddMs = now;
      this.rateLimits.set(key, rec);
      this.saveToDisk();
      client.sendJSON({
        type: 'cooldowns',
        ...this.getCooldownState(client),
        addedId: created.id,
      });
      this.broadcastSnapshot({
        kind: 'add',
        species: speciesId,
        name: created.name,
        xNorm: +(created.x / Math.max(1, this.tank.cols)).toFixed(4),
        yNorm: +(created.y / Math.max(1, this.tank.rows)).toFixed(4),
        z: +(created.z ?? 0).toFixed(2),
      });
      return;
    }

    client.sendJSON({ type: 'error', message: 'Action not permitted in World Tank.' });
  }

  shutdown() {
    this.stopLoop();
  }
}
