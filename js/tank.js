import { CONFIG } from './config.js';
import { SPECIES } from './species.js';
import { createFood, updateFoods } from './foods.js';
import {
  createCreature,
  getSizeTier,
  getStageDef,
  updateCreatureBiology,
  updateCreatureMotionAndAI,
} from './creature.js';

export class Tank {
  constructor(cols = 96, rows = 34) {
    this.cols = cols;
    this.rows = rows;
    this.creatures = [];
    this.foods = [];
    this.bubbles = [];
    this.seaweeds = [];
    this.decor = [];
    this.events = [];
    this.elapsedSec = 0;
    this.lastTimestamp = Date.now();
    this.speed = CONFIG.DEFAULT_SPEED;
    this.dayNightMode = 'auto'; // 'auto' | 'day' | 'night'
    this.selectedCreatureId = null;

    this.rebuildScenery();
  }

  initStarterEcosystem() {
    this.creatures = [];
    this.foods = [];
    this.bubbles = [];
    this.events = [];
    this.elapsedSec = 0;
    this.lastTimestamp = Date.now();
    this.selectedCreatureId = null;

    // Preserve the iconic POC jellyfish (Adult) plus a lively starter mix
    this.addCreature('jellyfish', { stage: 1, name: 'Aurelia', x: this.cols * 0.5, y: this.rows * 0.42 });
    this.addCreature('guppy', { stage: 0, name: 'Pip', x: this.cols * 0.28, y: this.rows * 0.35 });
    this.addCreature('guppy', { stage: 0, name: 'Lumi', x: this.cols * 0.33, y: this.rows * 0.40 });
    this.addCreature('goldfish', { stage: 0, name: 'Sunny', x: this.cols * 0.72, y: this.rows * 0.46 });
    this.addCreature('catfish', { stage: 0, name: 'Whiskers', x: this.cols * 0.45, y: this.rows - 3.5 });

    this.logEvent('Welcome to your ASCII Fish Tank! Pick a food type below and click to feed.', 'info');
  }

  rebuildScenery() {
    // Distribute swaying seaweed proportionally across tank width
    const weedCount = Math.max(6, Math.min(18, Math.floor(this.cols / 11)));
    this.seaweeds = [];
    for (let i = 0; i < weedCount; i++) {
      const frac = (i + 0.5) / weedCount;
      const jitter = ((i * 37) % 5) - 2;
      const x = Math.max(3, Math.min(this.cols - 4, Math.round(frac * this.cols + jitter)));
      const height = 3 + (i % 4);
      this.seaweeds.push({ x, height, seed: i });
    }

    // Subtle floor rocks & small coral accents
    const decorCount = Math.max(3, Math.min(9, Math.floor(this.cols / 22)));
    this.decor = [];
    for (let i = 0; i < decorCount; i++) {
      const frac = (i + 0.35) / decorCount;
      const x = Math.max(5, Math.min(this.cols - 8, Math.round(frac * this.cols)));
      const kind = i % 2 === 0 ? 'rock' : 'coral';
      this.decor.push({ x, kind });
    }
  }

  resize(cols, rows) {
    if (cols === this.cols && rows === this.rows) return;
    const scaleX = cols / this.cols;
    const scaleY = rows / this.rows;
    this.cols = cols;
    this.rows = rows;

    for (const c of this.creatures) {
      c.x = Math.max(4, Math.min(cols - 5, c.x * scaleX));
      c.y = Math.max(3, Math.min(rows - 3, c.y * scaleY));
      c.targetX = Math.max(4, Math.min(cols - 5, c.targetX * scaleX));
      c.targetY = Math.max(3, Math.min(rows - 3, c.targetY * scaleY));
    }

    for (const f of this.foods) {
      f.x = Math.max(2, Math.min(cols - 3, f.x * scaleX));
      f.y = Math.max(2, Math.min(rows - 2.2, f.y * scaleY));
    }

    this.bubbles = this.bubbles.filter((b) => b.x >= 1 && b.x < cols - 1 && b.y >= 1 && b.y < rows - 1);
    this.rebuildScenery();
  }

  addCreature(speciesId, opts = {}) {
    if (this.creatures.length >= CONFIG.MAX_CREATURES) {
      this.logEvent(`Tank is at capacity (${CONFIG.MAX_CREATURES} creatures).`, 'warn');
      return null;
    }
    const creature = createCreature(speciesId, this, opts);
    this.creatures.push(creature);
    for (let i = 0; i < 3; i++) {
      this.spawnBubble(creature.x + (Math.random() - 0.5) * 3, creature.y);
    }
    if (!opts.silent) {
      const sp = SPECIES[creature.speciesId];
      this.logEvent(`Added ${creature.name} (${sp.name}) to the tank.`, 'info');
    }
    return creature;
  }

  removeCreatureById(id) {
    const idx = this.creatures.findIndex((c) => c.id === id);
    if (idx >= 0) {
      this.creatures.splice(idx, 1);
      if (this.selectedCreatureId === id) {
        this.selectedCreatureId = null;
      }
      return true;
    }
    return false;
  }

  clearDeadCreatures() {
    const before = this.creatures.length;
    this.creatures = this.creatures.filter((c) => c.alive);
    const removed = before - this.creatures.length;
    if (this.selectedCreatureId && !this.creatures.some((c) => c.id === this.selectedCreatureId)) {
      this.selectedCreatureId = null;
    }
    if (removed > 0) {
      this.logEvent(`Cleared ${removed} deceased creature${removed > 1 ? 's' : ''}.`, 'info');
    }
    return removed;
  }

  dropFood(typeId, x, y) {
    if (this.foods.length >= CONFIG.MAX_FOODS) {
      // Remove oldest food so clicking always feels responsive
      this.foods.shift();
    }
    const clampedX = Math.max(3, Math.min(this.cols - 4, x));
    const clampedY = Math.max(2, Math.min(this.rows - 2.3, y));

    // Flakes drop as a small pinch (2 pieces), others drop 1
    const count = typeId === 'flakes' ? 2 : 1;
    for (let i = 0; i < count; i++) {
      if (this.foods.length >= CONFIG.MAX_FOODS) break;
      const ox = i === 0 ? 0 : (Math.random() - 0.5) * 3;
      const oy = i === 0 ? 0 : (Math.random() - 0.5) * 1.2;
      const f = createFood(
        typeId,
        Math.max(3, Math.min(this.cols - 4, clampedX + ox)),
        Math.max(2, Math.min(this.rows - 2.3, clampedY + oy)),
        this.cols,
      );
      this.foods.push(f);
    }

    this.spawnBubble(clampedX, clampedY);
    this.spawnBubble(clampedX + (Math.random() - 0.5), clampedY - 0.6);
  }

  spawnBubble(x, y) {
    if (this.bubbles.length >= CONFIG.MAX_BUBBLES) return;
    this.bubbles.push({ x, y });
  }

  logEvent(text, level = 'info') {
    const day = Math.floor(this.elapsedSec / 86400);
    this.events.unshift({
      text,
      level,
      day,
      ts: Date.now(),
    });
    if (this.events.length > CONFIG.MAX_EVENTS) {
      this.events.length = CONFIG.MAX_EVENTS;
    }
  }

  getResolvedTheme(date = new Date()) {
    if (this.dayNightMode === 'day') return 'day';
    if (this.dayNightMode === 'night') return 'night';
    const hour = date.getHours() + date.getMinutes() / 60;
    if (hour >= 7.5 && hour < 17.5) return 'day';
    if ((hour >= 6 && hour < 7.5) || (hour >= 17.5 && hour < 19.5)) return 'twilight';
    return 'night';
  }

  step(realDtSec, tickCount) {
    if (this.speed === 0) return;

    const simDt = Math.max(0, Math.min(realDtSec, 2)) * this.speed;
    const aliveAny = this.creatures.some((c) => c.alive);
    if (aliveAny) {
      this.elapsedSec += simDt;
    }

    // Smooth visual speed boost at higher multipliers without glitchy teleporting
    const motionScale = this.speed <= 1 ? 1 : 1 + Math.log10(this.speed) * 0.45;

    // Update foods
    updateFoods(this, simDt, tickCount);

    // Update creature biology (hunger, starvation, growth)
    // Copy array because predation can remove prey during the motion loop
    for (const c of [...this.creatures]) {
      updateCreatureBiology(c, simDt, this);
    }

    // Update creature movement, foraging, desperation predation & fleeing
    for (const c of [...this.creatures]) {
      if (!this.creatures.includes(c)) continue; // Already eaten this tick
      updateCreatureMotionAndAI(c, motionScale, tickCount, this);
    }

    // Ambient bubbles
    if (Math.random() < Math.min(0.18, 0.06 + this.cols / 1400)) {
      this.spawnBubble(2 + Math.floor(Math.random() * (this.cols - 4)), this.rows - 2);
    }
    this.bubbles = this.bubbles.filter((b) => {
      b.y -= 0.22;
      b.x += Math.sin(tickCount * 0.18 + b.y) * 0.12;
      return b.y >= 1.2;
    });
  }

  simulateOffline(elapsedRealSec) {
    const capped = Math.min(Math.max(0, elapsedRealSec), CONFIG.MAX_OFFLINE_CATCHUP_SEC);
    if (capped < 30) return null;

    const startAlive = this.creatures.filter((c) => c.alive).length;
    const startStages = new Map(this.creatures.map((c) => [c.id, c.stage]));
    let eatenCount = 0;
    let starvedCount = 0;

    let remaining = capped;
    const step = CONFIG.OFFLINE_STEP_SEC;

    while (remaining > 0) {
      const dt = Math.min(step, remaining);
      remaining -= dt;

      const aliveList = this.creatures.filter((c) => c.alive);
      if (aliveList.length === 0) break;

      this.elapsedSec += dt;

      // Consume any leftover foods first
      for (const c of aliveList) {
        const sp = SPECIES[c.speciesId];
        const st = getStageDef(c);
        if (c.hunger < st.maxHunger * 0.9) {
          const foodIdx = this.foods.findIndex((f) => sp.diet.includes(f.type));
          if (foodIdx >= 0) {
            const f = this.foods.splice(foodIdx, 1)[0];
            c.hunger = Math.min(st.maxHunger, c.hunger + (f.type === 'minnows' ? 4 : 3));
          }
        }
      }

      // Expire old foods
      for (let i = this.foods.length - 1; i >= 0; i--) {
        this.foods[i].ageSec += dt;
        if (this.foods[i].ageSec >= CONFIG.FOOD_LIFETIME_SEC) {
          this.foods.splice(i, 1);
        }
      }

      // Biology update (hunger + growth)
      for (const c of [...this.creatures]) {
        const wasAlive = c.alive;
        updateCreatureBiology(c, dt, this);
        if (wasAlive && !c.alive) starvedCount++;
      }

      // Desperation predation while away (only if starving hard & no preferred food)
      for (const hunter of [...this.creatures]) {
        if (!hunter.alive || !this.creatures.includes(hunter)) continue;
        const sp = SPECIES[hunter.speciesId];
        const st = getStageDef(hunter);
        const hungerRatio = hunter.hunger / st.maxHunger;
        if (
          hunter.stage >= sp.minHuntStage &&
          sp.desperationThreshold > 0 &&
          hungerRatio <= sp.desperationThreshold &&
          !this.foods.some((f) => sp.diet.includes(f.type))
        ) {
          const hunterTier = st.sizeTier;
          const prey = this.creatures.find(
            (other) => other.alive && other.id !== hunter.id && getSizeTier(other) < hunterTier,
          );
          if (prey && Math.random() < 0.08) {
            const preyTier = getSizeTier(prey);
            const preySp = SPECIES[prey.speciesId];
            hunter.hunger = Math.min(st.maxHunger, hunter.hunger + preyTier * 5.5 + 4.5);
            hunter.eatenCount += 1;
            eatenCount++;
            this.logEvent(
              `While away: ${hunter.name} (${sp.name}) ate ${prey.name} (${preySp.name}) out of starvation.`,
              'danger',
            );
            this.removeCreatureById(prey.id);
          }
        }
      }
    }

    let grewCount = 0;
    for (const c of this.creatures) {
      const prev = startStages.get(c.id);
      if (prev !== undefined && c.stage > prev) grewCount++;
    }

    const hours = (capped / 3600).toFixed(1);
    const parts = [`Away ${hours}h`];
    if (grewCount > 0) parts.push(`${grewCount} grew`);
    if (eatenCount > 0) parts.push(`${eatenCount} eaten`);
    if (starvedCount > 0) parts.push(`${starvedCount} starved`);
    if (grewCount === 0 && eatenCount === 0 && starvedCount === 0 && startAlive > 0) {
      parts.push('everyone survived');
    }
    const summary = parts.join(' · ');
    this.logEvent(summary, eatenCount > 0 || starvedCount > 0 ? 'warn' : 'info');
    return summary;
  }

  hitTestCreature(gx, gy) {
    // Check from front to back (smaller creatures first if overlapping so they're clickable)
    const sorted = [...this.creatures].sort((a, b) => getSizeTier(a) - getSizeTier(b));
    for (const c of sorted) {
      const st = getStageDef(c);
      const rx = Math.max(3, st.halfW + 1);
      const ry = Math.max(2, st.halfH + 1);
      if (Math.abs(gx - c.x) <= rx && Math.abs(gy - c.y) <= ry) {
        return c;
      }
    }
    return null;
  }

  toJSON() {
    return {
      version: 1,
      savedAt: Date.now(),
      elapsedSec: +this.elapsedSec.toFixed(1),
      speed: this.speed,
      dayNightMode: this.dayNightMode,
      selectedCreatureId: this.selectedCreatureId,
      creatures: this.creatures.map((c) => ({
        id: c.id,
        name: c.name,
        speciesId: c.speciesId,
        stage: c.stage,
        x: +c.x.toFixed(2),
        y: +c.y.toFixed(2),
        dir: c.dir,
        hunger: +c.hunger.toFixed(4),
        ageSec: +c.ageSec.toFixed(1),
        stageAgeSec: +c.stageAgeSec.toFixed(1),
        nextStageSec: Number.isFinite(c.nextStageSec) ? c.nextStageSec : null,
        alive: c.alive,
        eatenCount: c.eatenCount,
        causeOfDeath: c.causeOfDeath,
      })),
      foods: this.foods.map((f) => ({
        type: f.type,
        x: +f.x.toFixed(2),
        y: +f.y.toFixed(2),
        dir: f.dir,
        ageSec: +f.ageSec.toFixed(1),
      })),
      events: this.events.slice(0, 12),
    };
  }

  loadFromJSON(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.creatures)) {
      return false;
    }
    this.elapsedSec = Number.isFinite(data.elapsedSec) ? Math.max(0, data.elapsedSec) : 0;
    this.speed = CONFIG.SPEEDS.includes(data.speed) ? data.speed : CONFIG.DEFAULT_SPEED;
    this.dayNightMode = ['auto', 'day', 'night'].includes(data.dayNightMode) ? data.dayNightMode : 'auto';
    this.selectedCreatureId = data.selectedCreatureId || null;

    this.creatures = data.creatures
      .filter((raw) => raw && SPECIES[raw.speciesId])
      .slice(0, CONFIG.MAX_CREATURES)
      .map((raw) =>
        createCreature(raw.speciesId, this, {
          id: raw.id,
          name: raw.name,
          stage: raw.stage,
          x: Math.max(4, Math.min(this.cols - 5, Number.isFinite(raw.x) ? raw.x : this.cols * 0.5)),
          y: Math.max(3, Math.min(this.rows - 3, Number.isFinite(raw.y) ? raw.y : this.rows * 0.5)),
          hunger: Number.isFinite(raw.hunger) ? raw.hunger : undefined,
          ageSec: Number.isFinite(raw.ageSec) ? Math.max(0, raw.ageSec) : 0,
          stageAgeSec: Number.isFinite(raw.stageAgeSec) ? Math.max(0, raw.stageAgeSec) : 0,
          nextStageSec: raw.nextStageSec === null ? Infinity : raw.nextStageSec,
          alive: raw.alive !== false,
          eatenCount: raw.eatenCount || 0,
          causeOfDeath: raw.causeOfDeath || null,
          silent: true,
        }),
      );

    this.foods = Array.isArray(data.foods)
      ? data.foods
          .filter((f) => f && f.type)
          .slice(0, CONFIG.MAX_FOODS)
          .map((raw) => {
            const f = createFood(
              raw.type,
              Math.max(3, Math.min(this.cols - 4, Number.isFinite(raw.x) ? raw.x : this.cols * 0.5)),
              Math.max(2, Math.min(this.rows - 2.3, Number.isFinite(raw.y) ? raw.y : 5)),
              this.cols,
            );
            f.dir = raw.dir === -1 ? -1 : 1;
            f.ageSec = Number.isFinite(raw.ageSec) ? raw.ageSec : 0;
            return f;
          })
      : [];

    this.events = Array.isArray(data.events) ? data.events.slice(0, CONFIG.MAX_EVENTS) : [];

    if (Number.isFinite(data.savedAt)) {
      const offlineSec = (Date.now() - data.savedAt) / 1000;
      if (offlineSec > 30) {
        this.simulateOffline(offlineSec);
      }
    }

    this.lastTimestamp = Date.now();
    return true;
  }
}
