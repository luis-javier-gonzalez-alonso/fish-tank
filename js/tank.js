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
    this.elapsedSec = 0;
    this.lastTimestamp = Date.now();
    this.speed = CONFIG.DEFAULT_SPEED;
    this.cycleOffsetHours = 0; // Ongoing auto-cycle offset in hours
    this.selectedCreatureId = null;

    this.rebuildScenery();
  }

  initStarterEcosystem() {
    this.creatures = [];
    this.foods = [];
    this.bubbles = [];
    this.elapsedSec = 0;
    this.lastTimestamp = Date.now();
    this.selectedCreatureId = null;

    // Preserve the iconic POC jellyfish (Adult) plus a lively starter mix
    this.addCreature('jellyfish', { stage: 1, name: 'Aurelia', x: this.cols * 0.5, y: this.rows * 0.42 });
    this.addCreature('guppy', { stage: 0, name: 'Pip', x: this.cols * 0.28, y: this.rows * 0.35 });
    this.addCreature('guppy', { stage: 0, name: 'Lumi', x: this.cols * 0.33, y: this.rows * 0.40 });
    this.addCreature('goldfish', { stage: 0, name: 'Sunny', x: this.cols * 0.72, y: this.rows * 0.46 });
    this.addCreature('catfish', { stage: 0, name: 'Whiskers', x: this.cols * 0.45, y: this.rows - 3.5 });
  }

  rebuildScenery() {
    const weedCount = Math.max(6, Math.min(18, Math.floor(this.cols / 11)));
    this.seaweeds = [];
    for (let i = 0; i < weedCount; i++) {
      const frac = (i + 0.5) / weedCount;
      const jitter = ((i * 37) % 5) - 2;
      const x = Math.max(3, Math.min(this.cols - 4, Math.round(frac * this.cols + jitter)));
      const height = 3 + (i % 4);
      this.seaweeds.push({ x, height, seed: i });
    }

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
      return null;
    }
    const creature = createCreature(speciesId, this, opts);
    this.creatures.push(creature);
    for (let i = 0; i < 3; i++) {
      this.spawnBubble(creature.x + (Math.random() - 0.5) * 3, creature.y);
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
    if (this.selectedCreatureId && !this.creatures.some((c) => c.id === this.selectedCreatureId)) {
      this.selectedCreatureId = null;
    }
    return before - this.creatures.length;
  }

  dropFood(typeId, x, y) {
    if (this.foods.length >= CONFIG.MAX_FOODS) {
      this.foods.shift();
    }
    const clampedX = Math.max(3, Math.min(this.cols - 4, x));
    const clampedY = Math.max(2, Math.min(this.rows - 2.3, y));
    const f = createFood(typeId, clampedX, clampedY, this.cols);
    this.foods.push(f);
    this.spawnBubble(clampedX, clampedY);
    return f;
  }

  // Smart food placement based on food physics & current creature positions
  addSmartFood(typeId) {
    const alive = this.creatures.filter((c) => c.alive);
    const eaters = alive
      .filter((c) => SPECIES[c.speciesId].diet.includes(typeId))
      .sort((a, b) => a.hunger / getStageDef(a).maxHunger - b.hunger / getStageDef(b).maxHunger);

    const clampX = (val) => Math.max(5, Math.min(this.cols - 6, val));
    const clampY = (val) => Math.max(2, Math.min(this.rows - 2.4, val));

    if (typeId === 'flakes') {
      // Sprinkle a pinch of 3 flakes near the water surface above hungry surface feeders
      const target = eaters[0];
      const baseX = target
        ? clampX(target.x + (Math.random() - 0.5) * 12)
        : 8 + Math.random() * Math.max(10, this.cols - 16);
      for (let i = 0; i < 3; i++) {
        const fx = clampX(baseX + (Math.random() - 0.5) * 10);
        const fy = clampY(1.8 + Math.random() * 1.4);
        this.dropFood('flakes', fx, fy);
      }
      return;
    }

    if (typeId === 'pellets') {
      // Drop 2 meat pellets near the top-upper water ahead of hungry carnivores/omnivores
      const target = eaters[0];
      const baseX = target
        ? clampX(target.x + target.dir * 5 + (Math.random() - 0.5) * 8)
        : 10 + Math.random() * Math.max(10, this.cols - 20);
      for (let i = 0; i < 2; i++) {
        const fx = clampX(baseX + (i === 0 ? -2 : 2) + (Math.random() - 0.5) * 4);
        const fy = clampY(2.2 + Math.random() * 1.5);
        this.dropFood('pellets', fx, fy);
      }
      return;
    }

    if (typeId === 'algae') {
      // Drop 2 algae wafers from upper-mid water so they sink toward bottom feeders or open sand
      const bottomEaters = eaters.filter((c) => c.speciesId === 'catfish');
      const target = bottomEaters[0] || eaters[0];
      const baseX = target
        ? clampX(target.x + (Math.random() - 0.5) * 14)
        : 10 + Math.random() * Math.max(10, this.cols - 20);
      for (let i = 0; i < 2; i++) {
        const fx = clampX(baseX + (i === 0 ? -3 : 3) + (Math.random() - 0.5) * 5);
        const fy = clampY(3.0 + Math.random() * 2.0);
        this.dropFood('algae', fx, fy);
      }
      return;
    }

    if (typeId === 'minnows') {
      // Release 2 live minnows in open mid-water, away from immediate predator mouths
      const predators = alive.filter(
        (c) => c.speciesId === 'jellyfish' || c.speciesId === 'shark' || getSizeTier(c) >= 3,
      );

      for (let i = 0; i < 2; i++) {
        let bestX = 8 + Math.random() * Math.max(10, this.cols - 16);
        let bestY = this.rows * (0.25 + Math.random() * 0.45);
        let bestScore = -1;

        for (let attempt = 0; attempt < 8; attempt++) {
          const cx = 6 + Math.random() * Math.max(8, this.cols - 12);
          const cy = this.rows * (0.22 + Math.random() * 0.52);
          let minPredDist = Infinity;
          for (const p of predators) {
            const d = Math.hypot(cx - p.x, cy - p.y);
            if (d < minPredDist) minPredDist = d;
          }
          // Prefer open water at least ~14 cells away from jaws
          const score = Math.min(minPredDist, 26);
          if (score > bestScore) {
            bestScore = score;
            bestX = cx;
            bestY = cy;
          }
        }

        const f = this.dropFood('minnows', clampX(bestX), clampY(bestY));
        f.dir = bestX > this.cols / 2 ? -1 : 1;
      }
      return;
    }

    this.dropFood(typeId, this.cols * 0.5, 3);
  }

  spawnBubble(x, y) {
    if (this.bubbles.length >= CONFIG.MAX_BUBBLES) return;
    this.bubbles.push({ x, y });
  }

  // Kept as no-op for clean internal hook compatibility
  logEvent() {}

  getEffectiveHour(date = new Date()) {
    const localHour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
    return (((localHour + this.cycleOffsetHours) % 24) + 24) % 24;
  }

  getResolvedTheme(date = new Date()) {
    const hour = this.getEffectiveHour(date);
    if (hour >= 7.5 && hour < 17.5) return 'day';
    if ((hour >= 6 && hour < 7.5) || (hour >= 17.5 && hour < 19.5)) return 'twilight';
    return 'night';
  }

  getNextCycleTarget(date = new Date()) {
    const theme = this.getResolvedTheme(date);
    const hour = this.getEffectiveHour(date);
    if (theme === 'day') return { theme: 'night', label: 'Night', targetHour: 22 };
    if (theme === 'night') return { theme: 'day', label: 'Day', targetHour: 11 };
    // During twilight: dawn transitions to Day, dusk transitions to Night
    if (hour < 12) return { theme: 'day', label: 'Day', targetHour: 11 };
    return { theme: 'night', label: 'Night', targetHour: 22 };
  }

  advanceToNextCycle(date = new Date()) {
    const target = this.getNextCycleTarget(date);
    const localHour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
    this.cycleOffsetHours = (((target.targetHour - localHour) % 24) + 24) % 24;
    return target;
  }

  step(realDtSec, tickCount) {
    if (this.speed === 0) return;

    const simDt = Math.max(0, Math.min(realDtSec, 2)) * this.speed;
    const aliveAny = this.creatures.some((c) => c.alive);
    if (aliveAny) {
      this.elapsedSec += simDt;
    }

    const motionScale = this.speed <= 1 ? 1 : 1 + Math.log10(this.speed) * 0.45;

    updateFoods(this, simDt, tickCount);

    for (const c of [...this.creatures]) {
      updateCreatureBiology(c, simDt, this);
    }

    for (const c of [...this.creatures]) {
      if (!this.creatures.includes(c)) continue;
      updateCreatureMotionAndAI(c, motionScale, tickCount, this);
    }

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

    let remaining = capped;
    const step = CONFIG.OFFLINE_STEP_SEC;

    while (remaining > 0) {
      const dt = Math.min(step, remaining);
      remaining -= dt;

      const aliveList = this.creatures.filter((c) => c.alive);
      if (aliveList.length === 0) break;

      this.elapsedSec += dt;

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

      for (let i = this.foods.length - 1; i >= 0; i--) {
        this.foods[i].ageSec += dt;
        if (this.foods[i].ageSec >= CONFIG.FOOD_LIFETIME_SEC) {
          this.foods.splice(i, 1);
        }
      }

      for (const c of [...this.creatures]) {
        updateCreatureBiology(c, dt, this);
      }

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
            hunter.hunger = Math.min(st.maxHunger, hunter.hunger + preyTier * 5.5 + 4.5);
            hunter.eatenCount += 1;
            this.removeCreatureById(prey.id);
          }
        }
      }
    }

    return true;
  }

  hitTestCreature(gx, gy) {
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
      version: 2,
      savedAt: Date.now(),
      elapsedSec: +this.elapsedSec.toFixed(1),
      speed: this.speed,
      cycleOffsetHours: +this.cycleOffsetHours.toFixed(4),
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
    };
  }

  loadFromJSON(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.creatures)) {
      return false;
    }
    this.elapsedSec = Number.isFinite(data.elapsedSec) ? Math.max(0, data.elapsedSec) : 0;
    this.speed = CONFIG.SPEEDS.includes(data.speed) ? data.speed : CONFIG.DEFAULT_SPEED;
    this.cycleOffsetHours = Number.isFinite(data.cycleOffsetHours) ? data.cycleOffsetHours : 0;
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
