import {
  CONFIG,
  DEFAULT_FEATURES,
  PERSONAL_FEATURE_KEYS,
  WORLD_DEFAULT_FEATURES,
  getLayerParallax,
  getVisualLayer,
  pickRandomDepthLayer,
} from './config.js';
import {
  buildScenery,
  getEffectiveHourFromSec,
  getNextCycleTargetFromSec,
  getResolvedThemeFromSec,
  hitTestCreatures,
} from './tank-utils.js';
import { loadPersonalFeatures, savePersonalFeatures } from './storage.js';

export class WorldTankClient {
  constructor(cols = 96, rows = 34) {
    this.isWorld = true;
    this.cols = cols;
    this.rows = rows;
    this.maxCreatures = CONFIG.WORLD_MAX_CREATURES;
    this.creatures = [];
    this.foods = [];
    this.bubbles = [];
    this.effects = [];
    this.seaweeds = [];
    this.decor = [];
    this.elapsedSec = 0;
    this.timeOfDaySec = 12 * 3600;
    this.visualTick = 0;
    this.speed = 1;
    this.selectedCreatureId = null;
    this.viewers = 0;
    this.connectionState = 'disconnected'; // 'disconnected' | 'connecting' | 'connected' | 'reconnecting'
    this.statusNotice = '';
    this.statusNoticeUntil = 0;

    this.serverFeatures = { ...WORLD_DEFAULT_FEATURES };
    this.personalFeatures = loadPersonalFeatures();
    this.features = { ...this.serverFeatures, ...this.personalFeatures };
    this.audio = null;

    this.feedReadyAtMs = 0;
    this.addReadyAtMs = 0;
    this.feedCooldownMs = CONFIG.WORLD_FEED_COOLDOWN_MS;
    this.addCooldownMs = CONFIG.WORLD_ADD_COOLDOWN_MS;

    this.ws = null;
    this.reconnectTimer = null;
    this.reconnectDelayMs = 1000;
    this.intentionalClose = false;
    this.bubblerAccum = 0;
    this.cursorX = -100;
    this.cursorY = -100;
    this.onStateChange = () => {};

    this.rebuildScenery();
  }

  setAudio(audioController) {
    this.audio = audioController;
  }

  isFeatureEnabled(key) {
    return Boolean(this.features[key]);
  }

  setFeature(key, enabled) {
    if (!PERSONAL_FEATURE_KEYS.includes(key)) return;
    this.personalFeatures[key] = Boolean(enabled);
    this.features[key] = Boolean(enabled);
    savePersonalFeatures(this.personalFeatures);
    if (key === 'ambientAudio' && this.audio) {
      this.audio.setEnabled(this.features[key]);
    }
  }

  resetFeaturesToDefaults() {
    for (const key of PERSONAL_FEATURE_KEYS) {
      this.personalFeatures[key] = DEFAULT_FEATURES[key];
      this.features[key] = DEFAULT_FEATURES[key];
    }
    savePersonalFeatures(this.personalFeatures);
    if (this.audio) {
      this.audio.setEnabled(this.features.ambientAudio);
    }
  }

  rebuildScenery() {
    const { seaweeds, decor } = buildScenery(this.cols);
    this.seaweeds = seaweeds;
    this.decor = decor;
  }

  resize(cols, rows) {
    if (cols === this.cols && rows === this.rows) return;
    this.cols = cols;
    this.rows = rows;
    for (const c of this.creatures) {
      c.targetX = c.xNorm * cols;
      c.targetY = c.yNorm * rows;
      c.x = c.targetX;
      c.y = c.targetY;
    }
    for (const f of this.foods) {
      f.targetX = f.xNorm * cols;
      f.targetY = f.yNorm * rows;
      f.x = f.targetX;
      f.y = f.targetY;
    }
    this.bubbles = this.bubbles.filter((b) => b.x >= 1 && b.x < cols - 1 && b.y >= 1 && b.y < rows - 1);
    this.effects = this.effects.filter((ef) => ef.x >= 1 && ef.x < cols - 1 && ef.y >= 1 && ef.y < rows - 1);
    this.rebuildScenery();
  }

  getWsUrl() {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws/world`;
  }

  connect() {
    this.intentionalClose = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.connectionState = this.connectionState === 'disconnected' ? 'connecting' : 'reconnecting';
    this.onStateChange();

    let ws;
    try {
      ws = new WebSocket(this.getWsUrl());
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      this.connectionState = 'connected';
      this.reconnectDelayMs = 1000;
      this.onStateChange();
    });

    ws.addEventListener('message', (ev) => {
      if (this.ws !== ws) return;
      try {
        const msg = JSON.parse(ev.data);
        this.handleServerMessage(msg);
      } catch {
        // Ignore malformed frame
      }
    });

    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.intentionalClose) {
        this.connectionState = 'disconnected';
        this.onStateChange();
        return;
      }
      this.scheduleReconnect();
    });

    ws.addEventListener('error', () => {
      // Close event handles reconnect
    });
  }

  disconnect() {
    this.intentionalClose = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'Switched to local');
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.connectionState = 'disconnected';
    this.onStateChange();
  }

  scheduleReconnect() {
    this.connectionState = 'reconnecting';
    this.onStateChange();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    const delay = this.reconnectDelayMs;
    this.reconnectDelayMs = Math.min(8000, this.reconnectDelayMs * 1.7);
    this.reconnectTimer = setTimeout(() => {
      if (!this.intentionalClose) this.connect();
    }, delay);
  }

  setNotice(text, durationMs = 2600) {
    this.statusNotice = text;
    this.statusNoticeUntil = Date.now() + durationMs;
    this.onStateChange();
  }

  getActiveNotice() {
    return Date.now() < this.statusNoticeUntil ? this.statusNotice : '';
  }

  getFeedRemainingMs() {
    return Math.max(0, this.feedReadyAtMs - Date.now());
  }

  getAddRemainingMs() {
    return Math.max(0, this.addReadyAtMs - Date.now());
  }

  sendIntent(payload) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      this.setNotice('Reconnecting to World Tank…');
      return false;
    }
    this.ws.send(JSON.stringify(payload));
    return true;
  }

  addSmartFood(foodId) {
    const rem = this.getFeedRemainingMs();
    if (rem > 0) {
      this.setNotice(`Feed ready in ${Math.ceil(rem / 1000)}s`);
      return false;
    }
    return this.sendIntent({ type: 'feed', food: foodId });
  }

  addCreature(speciesId) {
    const rem = this.getAddRemainingMs();
    if (rem > 0) {
      this.setNotice(`Add creature ready in ${Math.ceil(rem / 1000)}s`);
      return null;
    }
    if (this.creatures.length >= this.maxCreatures) {
      this.setNotice(`World Tank is full (${this.maxCreatures} creatures)`);
      return null;
    }
    this.sendIntent({ type: 'add_creature', species: speciesId });
    return null;
  }

  handleServerMessage(msg) {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'cooldowns') {
      const now = Date.now();
      this.feedReadyAtMs = now + (msg.feedRemainingMs || 0);
      this.addReadyAtMs = now + (msg.addRemainingMs || 0);
      if (msg.feedCooldownMs) this.feedCooldownMs = msg.feedCooldownMs;
      if (msg.addCooldownMs) this.addCooldownMs = msg.addCooldownMs;
      if (msg.addedId) {
        this.selectedCreatureId = msg.addedId;
      }
      if (msg.rejected === 'feed') {
        this.setNotice(`Feed ready in ${Math.ceil((msg.feedRemainingMs || 0) / 1000)}s`);
      } else if (msg.rejected === 'add_creature') {
        this.setNotice(`Add creature ready in ${Math.ceil((msg.addRemainingMs || 0) / 1000)}s`);
      }
      this.onStateChange();
      return;
    }

    if (msg.type === 'error') {
      if (msg.message) this.setNotice(msg.message, 3200);
      return;
    }

    if (msg.type === 'snapshot') {
      this.applySnapshot(msg);
    }
  }

  applySnapshot(snap) {
    this.elapsedSec = Number.isFinite(snap.elapsedSec) ? snap.elapsedSec : this.elapsedSec;
    this.timeOfDaySec = Number.isFinite(snap.timeOfDaySec) ? snap.timeOfDaySec : this.timeOfDaySec;
    this.viewers = Number.isFinite(snap.viewers) ? snap.viewers : this.viewers;
    this.maxCreatures = Number.isFinite(snap.maxCreatures) ? snap.maxCreatures : CONFIG.WORLD_MAX_CREATURES;

    if (snap.features && typeof snap.features === 'object') {
      this.serverFeatures = { ...WORLD_DEFAULT_FEATURES, ...snap.features };
      this.features = { ...this.serverFeatures, ...this.personalFeatures };
    }

    const prevCreatures = new Map(this.creatures.map((c) => [c.id, c]));
    this.creatures = (snap.creatures || []).map((raw) => {
      const existing = prevCreatures.get(raw.id);
      const tx = raw.xNorm * this.cols;
      const ty = raw.yNorm * this.rows;
      const tz = Number.isFinite(raw.z) ? Math.max(0, Math.min(2, raw.z)) : 0;
      const vx = (raw.vxNorm || 0) * this.cols;
      const vy = (raw.vyNorm || 0) * this.rows;

      return {
        id: raw.id,
        name: raw.name,
        speciesId: raw.speciesId,
        trait: raw.trait || 'Curious',
        stage: raw.stage,
        xNorm: raw.xNorm,
        yNorm: raw.yNorm,
        x: existing ? existing.x : tx,
        y: existing ? existing.y : ty,
        z: existing ? existing.z : tz,
        targetX: tx,
        targetY: ty,
        targetZ: tz,
        vx,
        vy,
        dir: raw.dir,
        hunger: raw.hunger,
        ageSec: raw.ageSec,
        maxLifespanSec: raw.maxLifespanSec === null ? Infinity : raw.maxLifespanSec,
        deadAgeSec: raw.deadAgeSec || 0,
        stageAgeSec: raw.stageAgeSec,
        nextStageSec: raw.nextStageSec === null ? Infinity : raw.nextStageSec,
        alive: raw.alive,
        state: raw.state,
        pulseTimer: raw.pulseTimer || 0,
        resonating: Boolean(raw.resonating),
        emote: raw.emote || null,
        eatenCount: raw.eatenCount || 0,
        causeOfDeath: raw.causeOfDeath || null,
        phase: existing ? existing.phase : Math.random() * Math.PI * 2,
      };
    });

    if (this.selectedCreatureId && !this.creatures.some((c) => c.id === this.selectedCreatureId)) {
      this.selectedCreatureId = null;
    }

    const prevFoods = new Map(this.foods.map((f) => [f.id, f]));
    this.foods = (snap.foods || []).map((raw) => {
      const existing = prevFoods.get(raw.id);
      const tx = raw.xNorm * this.cols;
      const ty = raw.yNorm * this.rows;
      const tz = Number.isFinite(raw.z) ? Math.max(0, Math.min(2, raw.z)) : 0;
      return {
        id: raw.id,
        type: raw.type,
        xNorm: raw.xNorm,
        yNorm: raw.yNorm,
        x: existing ? existing.x : tx,
        y: existing ? existing.y : ty,
        z: existing ? existing.z : tz,
        targetX: tx,
        targetY: ty,
        targetZ: tz,
        dir: raw.dir,
        symbolIndex: raw.symbolIndex || 0,
        settled: Boolean(raw.settled),
        entering: Boolean(raw.entering),
      };
    });

    // Subtle visual reaction when any visitor feeds or adds a creature
    if (snap.event) {
      if (snap.event.kind === 'feed') {
        if (this.audio && this.isFeatureEnabled('ambientAudio')) {
          this.audio.playBubble(1.1);
        }
        this.spawnEffect(this.cols * (0.25 + Math.random() * 0.5), 2, '~', 'wv', 14);
      } else if (snap.event.kind === 'add' && Number.isFinite(snap.event.xNorm)) {
        const ax = snap.event.xNorm * this.cols;
        const ay = snap.event.yNorm * this.rows;
        const az = Number.isFinite(snap.event.z) ? snap.event.z : 0;
        for (let i = 0; i < 4; i++) {
          this.spawnBubble(ax + (Math.random() - 0.5) * 4, ay, az);
        }
        this.spawnEffect(ax, Math.max(2, ay - 2), '★', 'g', 20, az);
      }
    }

    this.onStateChange();
  }

  step(realDtSec) {
    const dt = Math.max(0, Math.min(realDtSec, 0.25));
    this.visualTick += 1;
    this.timeOfDaySec = (this.timeOfDaySec + dt) % 86400;

    // Smoothly interpolate mirrored creatures & foods between 4 Hz server snapshots
    // (snap directly if jumped > 25 cells, e.g., after waking a sleeping laptop)
    for (let i = 0; i < this.creatures.length; i++) {
      const c = this.creatures[i];
      const dx = c.targetX - c.x;
      const dy = c.targetY - c.y;
      if (Math.hypot(dx, dy) > 25) {
        c.x = c.targetX;
        c.y = c.targetY;
        c.z = c.targetZ;
      } else {
        c.x += dx * 0.30 + c.vx * 0.12;
        c.y += dy * 0.30 + c.vy * 0.12;
        c.z += (c.targetZ - c.z) * 0.28;
      }
      if (c.pulseTimer > 0) c.pulseTimer = Math.max(0, c.pulseTimer - 1);
    }

    for (let i = 0; i < this.foods.length; i++) {
      const f = this.foods[i];
      const dx = f.targetX - f.x;
      const dy = f.targetY - f.y;
      if (Math.hypot(dx, dy) > 25) {
        f.x = f.targetX;
        f.y = f.targetY;
        f.z = f.targetZ;
      } else {
        f.x += dx * 0.32;
        f.y += dy * 0.32;
        f.z += (f.targetZ - f.z) * 0.30;
      }
    }

    const depthEnabled = this.isFeatureEnabled('depthLayers');

    // Local ambient bubbles & rock air-stone bubbler
    if (this.isFeatureEnabled('livingAtmosphere') && this.decor.length > 0) {
      this.bubblerAccum += 1;
      if (this.bubblerAccum >= 9) {
        this.bubblerAccum -= 9;
        const rock =
          this.decor.find((d) => d.kind === 'rock' && d.z === 0) ||
          this.decor.find((d) => d.kind === 'rock') ||
          this.decor[0];
        this.spawnBubble(rock.x + 3 + (Math.random() - 0.5) * 1.4, this.rows - 3, 0);
        if (this.audio && this.isFeatureEnabled('ambientAudio') && Math.random() < 0.08) {
          this.audio.playBubble(0.85);
        }
      }
    }

    if (Math.random() < Math.min(0.18, 0.06 + this.cols / 1400)) {
      this.spawnBubble(2 + Math.floor(Math.random() * (this.cols - 4)), this.rows - 2);
    }

    const vt = this.visualTick;
    this.bubbles = this.bubbles.filter((b) => {
      const parallax = getLayerParallax(getVisualLayer(b, depthEnabled));
      b.y -= 0.22 * parallax;
      b.x += Math.sin(vt * 0.18 + b.y) * 0.12 * parallax;
      return b.y >= 1.2;
    });

    for (let i = this.effects.length - 1; i >= 0; i--) {
      const ef = this.effects[i];
      ef.life -= 1;
      if (ef.ch === '♥' || ef.ch === '★') ef.y -= 0.06;
      if (ef.life <= 0) this.effects.splice(i, 1);
    }
  }

  setCursorPosition(gx, gy) {
    if (!this.isFeatureEnabled('cursorInteraction')) return;
    const moved = Math.hypot(gx - this.cursorX, gy - this.cursorY);
    this.cursorX = gx;
    this.cursorY = gy;
    if (moved > 2.4 && gy >= 1.5 && gy <= this.rows - 2.2) {
      this.spawnEffect(gx, gy, Math.random() < 0.5 ? '~' : '·', 'wv', 10);
    }
  }

  clearCursor() {
    this.cursorX = -100;
    this.cursorY = -100;
  }

  spawnBubble(x, y, z = null) {
    if (this.bubbles.length >= CONFIG.MAX_BUBBLES) return;
    const depthEnabled = this.isFeatureEnabled('depthLayers');
    const bz = Number.isFinite(z)
      ? Math.max(0, Math.min(2, z))
      : (depthEnabled ? pickRandomDepthLayer() : 0);
    this.bubbles.push({ x, y, z: bz });
  }

  spawnEffect(x, y, ch, cls, life = 14, z = 0) {
    if (this.effects.length >= CONFIG.MAX_EFFECTS) this.effects.shift();
    this.effects.push({ x, y, ch, cls, life, z: Number.isFinite(z) ? z : 0 });
  }

  getEffectiveHour() {
    return getEffectiveHourFromSec(this.timeOfDaySec);
  }

  getResolvedTheme() {
    return getResolvedThemeFromSec(this.timeOfDaySec);
  }

  getNextCycleTarget() {
    return getNextCycleTargetFromSec(this.timeOfDaySec);
  }

  hitTestCreature(gx, gy) {
    return hitTestCreatures(this.creatures, gx, gy, this.isFeatureEnabled('depthLayers'));
  }
}
