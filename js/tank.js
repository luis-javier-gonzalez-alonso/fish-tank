import { CONFIG, DEFAULT_FEATURES, getVisualPaceScale } from './config.js';
import { SPECIES } from './species.js';
import {
  FOOD_TYPES,
  createFood,
  getAlgaeLightFactor,
  rollAlgaeSpreadSec,
  tryReproduceAlgae,
  updateFoods,
} from './foods.js';
import {
  createCreature,
  getSizeTier,
  getStageDef,
  selectMajorityPrey,
  updateCreatureBiology,
  updateCreatureMotionAndAI,
  updateNaturalBreeding,
} from './creature.js';

function getLocalTimeOfDaySec(date = new Date()) {
  return date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds();
}

export class Tank {
  constructor(cols = 96, rows = 34, limits = {}) {
    this.cols = cols;
    this.rows = rows;
    this.maxCreatures = limits.maxCreatures ?? CONFIG.MAX_CREATURES;
    this.maxFoods = limits.maxFoods ?? CONFIG.MAX_FOODS;
    this.maxAlgae = limits.maxAlgae ?? CONFIG.MAX_ALGAE;
    this.popCapScale = limits.popCapScale ?? (this.maxCreatures / CONFIG.MAX_CREATURES);
    this.creatures = [];
    this.foods = [];
    this.bubbles = [];
    this.effects = []; // Ephemeral visual micro-particles (ripples, pops, hearts, stars)
    this.seaweeds = [];
    this.decor = [];
    this.elapsedSec = 0;
    this.speed = CONFIG.DEFAULT_SPEED;
    this.timeOfDaySec = getLocalTimeOfDaySec(); // Advances automatically with simulation time
    this.visualTick = 0; // Continuous animation clock scaled by pace (drives seaweed, waves, tentacles, bubbles)
    this.bubblerAccum = 0;
    this.selectedCreatureId = null;
    this.features = { ...DEFAULT_FEATURES };
    this.audio = null;

    // Interactive cursor & newcomer curiosity state
    this.cursorX = -100;
    this.cursorY = -100;
    this.cursorActiveUntil = 0;
    this.recentNewcomerId = null;
    this.recentNewcomerTimer = 0;

    // Auto-feeder cooldown timers per food type (in simulation seconds)
    this.autoFeedCooldowns = { flakes: 0, minnows: 0, algae: 0 };

    this.rebuildScenery();
  }

  setAudio(audioController) {
    this.audio = audioController;
  }

  isFeatureEnabled(key) {
    return Boolean(this.features[key]);
  }

  setFeature(key, enabled) {
    if (!(key in DEFAULT_FEATURES)) return;
    this.features[key] = Boolean(enabled);
    if (key === 'ambientAudio' && this.audio) {
      this.audio.setEnabled(this.features[key]);
    }
  }

  resetFeaturesToDefaults() {
    this.features = { ...DEFAULT_FEATURES };
    if (this.audio) {
      this.audio.setEnabled(this.features.ambientAudio);
    }
  }

  clearTank() {
    this.creatures = [];
    this.foods = [];
    this.bubbles = [];
    this.effects = [];
    this.elapsedSec = 0;
    this.selectedCreatureId = null;
    this.recentNewcomerId = null;
    this.recentNewcomerTimer = 0;
    this.autoFeedCooldowns = { flakes: 0, minnows: 0, algae: 0 };
  }

  initStarterEcosystem() {
    this.clearTank();

    this.addCreature('jellyfish', { stage: 1, name: 'Aurelia', x: this.cols * 0.5, y: this.rows * 0.42, silent: true });
    this.addCreature('guppy', { stage: 0, name: 'Pip', x: this.cols * 0.28, y: this.rows * 0.35, silent: true });
    this.addCreature('guppy', { stage: 0, name: 'Lumi', x: this.cols * 0.33, y: this.rows * 0.40, silent: true });
    this.addCreature('goldfish', { stage: 0, name: 'Sunny', x: this.cols * 0.72, y: this.rows * 0.46, silent: true });
    this.addCreature('catfish', { stage: 0, name: 'Whiskers', x: this.cols * 0.45, y: this.rows - 3.5, silent: true });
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
      c.y = Math.max(3, Math.min(rows - 2.2, c.y * scaleY));
      c.targetX = Math.max(4, Math.min(cols - 5, c.targetX * scaleX));
      c.targetY = Math.max(3, Math.min(rows - 2.2, c.targetY * scaleY));
    }

    for (const f of this.foods) {
      if (f.entering) {
        f.entryTargetX = Math.max(5, Math.min(cols - 6, f.entryTargetX * scaleX));
        f.entryTargetY = Math.max(2.5, Math.min(rows - 2.3, f.entryTargetY * scaleY));
      } else {
        f.x = Math.max(2, Math.min(cols - 3, f.x * scaleX));
      }
      f.y = f.type === 'algae' && f.settled ? rows - 2.1 : Math.max(2, Math.min(rows - 2.2, f.y * scaleY));
    }

    this.bubbles = this.bubbles.filter((b) => b.x >= 1 && b.x < cols - 1 && b.y >= 1 && b.y < rows - 1);
    this.effects = this.effects.filter((ef) => ef.x >= 1 && ef.x < cols - 1 && ef.y >= 1 && ef.y < rows - 1);
    this.rebuildScenery();
  }

  addCreature(speciesId, opts = {}) {
    if (this.creatures.length >= this.maxCreatures) {
      return null;
    }
    const creature = createCreature(speciesId, this, opts);
    this.creatures.push(creature);
    for (let i = 0; i < 3; i++) {
      this.spawnBubble(creature.x + (Math.random() - 0.5) * 3, creature.y);
    }
    if (!opts.silent) {
      this.recentNewcomerId = creature.id;
      this.recentNewcomerTimer = 140; // ~7 seconds of curiosity from existing fish
    }
    return creature;
  }

  renameCreature(id, newName) {
    const c = this.creatures.find((cr) => cr.id === id);
    if (!c) return false;
    const trimmed = String(newName || '').trim().slice(0, 22);
    if (!trimmed) return false;
    c.name = trimmed;
    return true;
  }

  removeCreatureById(id) {
    const idx = this.creatures.findIndex((c) => c.id === id);
    if (idx >= 0) {
      this.creatures.splice(idx, 1);
      if (this.selectedCreatureId === id) {
        this.selectedCreatureId = null;
      }
      if (this.recentNewcomerId === id) {
        this.recentNewcomerId = null;
        this.recentNewcomerTimer = 0;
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

  dropFood(typeId, x, y, opts = {}) {
    if (this.foods.length >= this.maxFoods) {
      const expIdx = this.foods.findIndex((item) => FOOD_TYPES[item.type]?.expires);
      if (expIdx >= 0) {
        this.foods.splice(expIdx, 1);
      } else {
        this.foods.shift();
      }
    }
    const finalX = opts.entering ? x : Math.max(3, Math.min(this.cols - 4, x));
    const finalY = Math.max(2, Math.min(this.rows - 2.3, y));
    const f = createFood(typeId, finalX, finalY, this.cols, opts);
    this.foods.push(f);
    if (!opts.entering) {
      this.spawnBubble(finalX, finalY);
    } else {
      this.spawnBubble(Math.max(1, Math.min(this.cols - 2, finalX)), finalY);
    }
    return f;
  }

  addSmartFood(typeId, customCount = null) {
    const alive = this.creatures.filter((c) => c.alive);
    const eaters = alive
      .filter((c) => SPECIES[c.speciesId].diet.includes(typeId))
      .sort((a, b) => a.hunger / getStageDef(a).maxHunger - b.hunger / getStageDef(b).maxHunger);

    const clampX = (val) => Math.max(5, Math.min(this.cols - 6, val));
    const clampY = (val) => Math.max(2, Math.min(this.rows - 2.4, val));

    if (this.audio && this.isFeatureEnabled('ambientAudio')) {
      this.audio.playBubble(1.1);
    }

    if (typeId === 'flakes') {
      // Scatter a generous random pinch of flakes across the water surface
      const count = customCount ?? CONFIG.FLAKE_DROP_COUNT;
      const span = Math.max(10, this.cols - 12);
      for (let i = 0; i < count; i++) {
        const fx = clampX(6 + Math.random() * span);
        const fy = clampY(1.6 + Math.random() * 1.8);
        this.dropFood('flakes', fx, fy);
      }
      return;
    }

    if (typeId === 'algae') {
      const bottomEaters = eaters.filter((c) => c.speciesId === 'catfish' || c.speciesId === 'crab');
      const target = bottomEaters[0] || eaters[0];
      const baseX = target
        ? clampX(target.x + (Math.random() - 0.5) * 14)
        : 10 + Math.random() * Math.max(10, this.cols - 20);
      const count = customCount ?? 2;
      for (let i = 0; i < count; i++) {
        const offset = (i - (count - 1) / 2) * 4;
        const fx = clampX(baseX + offset + (Math.random() - 0.5) * 4);
        const fy = clampY(3.0 + Math.random() * 2.0);
        this.dropFood('algae', fx, fy);
      }
      return;
    }

    if (typeId === 'minnows') {
      const predators = alive.filter(
        (c) => c.speciesId === 'jellyfish' || c.speciesId === 'shark' || getSizeTier(c) >= 3,
      );
      const count = customCount ?? 2;

      for (let i = 0; i < count; i++) {
        let bestX = 8 + Math.random() * Math.max(10, this.cols - 16);
        let bestY = this.rows * (0.25 + Math.random() * 0.45);
        let bestScore = -1;

        for (let attempt = 0; attempt < 8; attempt++) {
          const cx = 7 + Math.random() * Math.max(8, this.cols - 14);
          const cy = this.rows * (0.22 + Math.random() * 0.52);
          let minPredDist = Infinity;
          for (const p of predators) {
            const d = Math.hypot(cx - p.x, cy - p.y);
            if (d < minPredDist) minPredDist = d;
          }
          const score = Math.min(minPredDist, 26);
          if (score > bestScore) {
            bestScore = score;
            bestX = cx;
            bestY = cy;
          }
        }

        const targetX = clampX(bestX);
        const targetY = clampY(bestY);
        const enterFromLeft = targetX < this.cols / 2;
        const startX = enterFromLeft ? -1 - i * 2.5 : this.cols + i * 2.5;
        const startY = clampY(targetY + (Math.random() - 0.5) * 3);

        this.dropFood('minnows', startX, startY, {
          dir: enterFromLeft ? 1 : -1,
          entering: true,
          entryTargetX: targetX,
          entryTargetY: targetY,
        });
      }
      return;
    }

    this.dropFood(typeId, this.cols * 0.5, 3);
  }

  setCursorPosition(gx, gy) {
    if (!this.isFeatureEnabled('cursorInteraction')) return;
    const moved = Math.hypot(gx - this.cursorX, gy - this.cursorY);
    this.cursorX = gx;
    this.cursorY = gy;
    this.cursorActiveUntil = Date.now() + 900;

    if (moved > 2.2 && gy >= 1.5 && gy <= this.rows - 2.2) {
      this.spawnEffect(gx, gy, Math.random() < 0.5 ? '~' : '·', 'wv', 10);
    }
  }

  clearCursor() {
    this.cursorActiveUntil = 0;
  }

  isCursorActive() {
    return Date.now() < this.cursorActiveUntil;
  }

  spawnBubble(x, y) {
    if (this.bubbles.length >= CONFIG.MAX_BUBBLES) return;
    this.bubbles.push({ x, y });
  }

  spawnEffect(x, y, ch, cls, life = 14) {
    if (this.effects.length >= CONFIG.MAX_EFFECTS) {
      this.effects.shift();
    }
    this.effects.push({ x, y, ch, cls, life });
  }

  onBubblePop() {
    if (this.audio && this.isFeatureEnabled('ambientAudio')) {
      this.audio.playBubble(1.35);
    }
  }

  getEffectiveHour() {
    return (((this.timeOfDaySec / 3600) % 24) + 24) % 24;
  }

  getResolvedTheme() {
    const hour = this.getEffectiveHour();
    if (hour >= 7.5 && hour < 17.5) return 'day';
    if ((hour >= 6 && hour < 7.5) || (hour >= 17.5 && hour < 19.5)) return 'twilight';
    return 'night';
  }

  getNextCycleTarget() {
    const theme = this.getResolvedTheme();
    const hour = this.getEffectiveHour();
    if (theme === 'day') return { theme: 'night', label: 'Night', targetHour: 22 };
    if (theme === 'night') return { theme: 'day', label: 'Day', targetHour: 11 };
    if (hour < 12) return { theme: 'day', label: 'Day', targetHour: 11 };
    return { theme: 'night', label: 'Night', targetHour: 22 };
  }

  advanceToNextCycle() {
    const target = this.getNextCycleTarget();
    this.timeOfDaySec = target.targetHour * 3600;
    return target;
  }

  updateAutoFeeders(dt, isOffline = false) {
    for (const key of Object.keys(this.autoFeedCooldowns)) {
      if (this.autoFeedCooldowns[key] > 0) {
        this.autoFeedCooldowns[key] = Math.max(0, this.autoFeedCooldowns[key] - dt);
      }
    }

    const smartOn = this.isFeatureEnabled('autoFeedSmart');
    const flakesOn = this.isFeatureEnabled('autoFeedFlakes');
    if (!smartOn && !flakesOn) return;

    const alive = this.creatures.filter((c) => c.alive);
    if (alive.length === 0) return;

    const triggerFood = (typeId, hungryCount = 1) => {
      if (this.autoFeedCooldowns[typeId] > 0) return;
      this.autoFeedCooldowns[typeId] = CONFIG.AUTOFEED_COOLDOWN_SEC;
      const amount = typeId === 'flakes' ? CONFIG.FLAKE_DROP_COUNT : (hungryCount >= 2 ? 3 : 2);
      if (isOffline) {
        for (let i = 0; i < amount; i++) {
          this.dropFood(
            typeId,
            6 + Math.random() * Math.max(10, this.cols - 12),
            typeId === 'algae' ? this.rows - 2.1 : 4 + Math.random() * Math.max(4, this.rows - 10),
            { settled: typeId === 'algae' },
          );
        }
      } else {
        this.addSmartFood(typeId, amount);
      }
    };

    const countFoodType = (typeId) => this.foods.filter((f) => f.type === typeId).length;
    const hungryForType = (typeId) =>
      alive.filter((c) => {
        const sp = SPECIES[c.speciesId];
        if (!sp.diet.includes(typeId)) return false;
        const st = getStageDef(c);
        return c.hunger / st.maxHunger <= CONFIG.AUTOFEED_HUNGER_THRESHOLD;
      });

    if (smartOn) {
      // Prioritize each creature's primary diet first (algae for bottom dwellers, minnows for predators, flakes for surface feeders)
      const ordered = ['algae', 'minnows', 'flakes'];
      for (const typeId of ordered) {
        const minReserve = typeId === 'flakes' ? 1 : 0;
        if (countFoodType(typeId) > minReserve) continue;

        const needThis = alive.filter((c) => {
          const sp = SPECIES[c.speciesId];
          if (sp.diet[0] !== typeId) return false;
          const st = getStageDef(c);
          if (c.hunger / st.maxHunger > CONFIG.AUTOFEED_HUNGER_THRESHOLD) return false;
          return !sp.diet.some((d) => countFoodType(d) > (d === 'flakes' ? 1 : 0));
        });

        if (needThis.length > 0) {
          triggerFood(typeId, needThis.length);
        }
      }
    } else if (flakesOn) {
      const hungryFlakeEaters = hungryForType('flakes');
      if (countFoodType('flakes') <= 1 && hungryFlakeEaters.length > 0) {
        triggerFood('flakes', hungryFlakeEaters.length);
      }
    }
  }

  stepCoarseBiology(dt) {
    this.timeOfDaySec = (this.timeOfDaySec + dt) % 86400;

    if (this.creatures.length === 0) {
      // Still expire/reproduce foods even if tank is empty
      this.stepCoarseFoods(dt);
      return;
    }

    const aliveList = this.creatures.filter((c) => c.alive);
    if (aliveList.length > 0) {
      this.elapsedSec += dt;
      this.updateAutoFeeders(dt, true);

      // Hungriest creatures eat available preferred food first
      const byHunger = [...aliveList].sort(
        (a, b) => a.hunger / getStageDef(a).maxHunger - b.hunger / getStageDef(b).maxHunger,
      );
      for (const c of byHunger) {
        const sp = SPECIES[c.speciesId];
        const st = getStageDef(c);
        if (c.hunger < st.maxHunger * 0.88) {
          const foodIdx = this.foods.findIndex((f) => sp.diet.includes(f.type));
          if (foodIdx >= 0) {
            const f = this.foods.splice(foodIdx, 1)[0];
            const foodDef = FOOD_TYPES[f.type];
            c.hunger = Math.min(st.maxHunger, c.hunger + (foodDef ? foodDef.nutrition : 2.5));
            c.eatenCount += 1;
            c.wasHunting = false;
          }
        }
      }
    }

    this.stepCoarseFoods(dt);

    for (const c of [...this.creatures]) {
      if (!this.creatures.includes(c)) continue;
      updateCreatureBiology(c, dt, this);
    }

    if (aliveList.length > 0) {
      updateNaturalBreeding(this, dt, true);
    }

    // Scavenger cleanup of sunken dead fish during coarse steps
    if (this.isFeatureEnabled('autoCleanDead')) {
      const scavengers = this.creatures.filter((c) => c.alive && SPECIES[c.speciesId]?.isScavenger);
      if (scavengers.length > 0) {
        for (const dead of [...this.creatures]) {
          if (dead.alive || dead.deadAgeSec < CONFIG.DEAD_FLOAT_SEC) continue;
          const scav = scavengers.find((s) => s.hunger < getStageDef(s).maxHunger * 0.9);
          if (scav && Math.random() < Math.min(0.5, dt / 600)) {
            scav.hunger = Math.min(getStageDef(scav).maxHunger, scav.hunger + 3.5);
            scav.eatenCount += 1;
            this.removeCreatureById(dead.id);
          }
        }
      }
    }

    // Desperation predation (majority species priority)
    const huntProb = Math.min(0.45, dt / 750);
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
        const prey = selectMajorityPrey(hunter, this);
        if (prey && Math.random() < huntProb) {
          const preyTier = getSizeTier(prey);
          hunter.hunger = Math.min(st.maxHunger, hunter.hunger + preyTier * 5.5 + 4.5);
          hunter.eatenCount += 1;
          hunter.wasHunting = false;
          this.removeCreatureById(prey.id);
        }
      }
    }
  }

  stepCoarseFoods(dt) {
    const lightFactor = getAlgaeLightFactor(this.getResolvedTheme());
    for (let i = this.foods.length - 1; i >= 0; i--) {
      const f = this.foods[i];
      const def = FOOD_TYPES[f.type];
      f.ageSec += dt;
      const lifetime = def?.lifetimeSec ?? CONFIG.FLAKE_LIFETIME_SEC;
      if (def?.expires && f.ageSec >= lifetime) {
        this.foods.splice(i, 1);
        continue;
      }
      if (f.type === 'minnows' && f.entering) {
        f.x = f.entryTargetX;
        f.y = f.entryTargetY;
        f.entering = false;
      }
      if (f.type === 'algae') {
        f.settled = true;
        f.y = this.rows - 2.1;
        if (this.isFeatureEnabled('algaeReproduction')) {
          f.spreadAgeSec += dt * lightFactor;
          if (f.spreadAgeSec >= f.nextSpreadSec) {
            f.spreadAgeSec = 0;
            f.nextSpreadSec = rollAlgaeSpreadSec();
            tryReproduceAlgae(f, this);
          }
        }
      }
    }
  }

  step(realDtSec, tickCount) {
    if (this.speed === 0) return;

    const simDt = Math.max(0, Math.min(realDtSec, 2)) * this.speed;
    const paceScale = getVisualPaceScale(this.speed);

    if (this.recentNewcomerTimer > 0) {
      this.recentNewcomerTimer = Math.max(0, this.recentNewcomerTimer - paceScale);
      if (this.recentNewcomerTimer <= 0) this.recentNewcomerId = null;
    }

    // Substep visual movement cleanly (1..4 smooth sub-iterations) so fish, food, bubbles & seaweed all speed up fluidly
    const visualSubsteps = Math.max(1, Math.round(paceScale));
    const subMove = paceScale / visualSubsteps;

    if (this.speed >= 3600) {
      // High-speed simulation (1h/s, 12h/s): substep biology cleanly so ecosystem stays accurate & stable
      let remaining = simDt;
      const maxSub = CONFIG.HIGH_SPEED_SUBSTEP_SEC;
      while (remaining > 0) {
        const subDt = Math.min(maxSub, remaining);
        remaining -= subDt;
        this.stepCoarseBiology(subDt);
      }

      for (let s = 0; s < visualSubsteps; s++) {
        this.visualTick += subMove;
        updateFoods(this, 0, this.visualTick, subMove);
        for (const c of [...this.creatures]) {
          if (!this.creatures.includes(c)) continue;
          updateCreatureMotionAndAI(c, subMove, this.visualTick, this);
        }
        this.stepBubblesAndEffects(subMove);
      }
    } else {
      // Standard & medium-fast spatial simulation (1s/s, 1m/s, 10m/s)
      this.timeOfDaySec = (this.timeOfDaySec + simDt) % 86400;
      const aliveAny = this.creatures.some((c) => c.alive);
      if (aliveAny) {
        this.elapsedSec += simDt;
      }

      this.updateAutoFeeders(simDt, false);

      const subDt = simDt / visualSubsteps;
      for (let s = 0; s < visualSubsteps; s++) {
        this.visualTick += subMove;
        updateFoods(this, subDt, this.visualTick, subMove);

        for (const c of [...this.creatures]) {
          if (!this.creatures.includes(c)) continue;
          updateCreatureBiology(c, subDt, this);
        }

        updateNaturalBreeding(this, subDt, false);

        for (const c of [...this.creatures]) {
          if (!this.creatures.includes(c)) continue;
          updateCreatureMotionAndAI(c, subMove, this.visualTick, this);
        }

        this.stepBubblesAndEffects(subMove);
      }
    }
  }

  stepBubblesAndEffects(stepScale) {
    // Air-stone rock bubbler stream scaled by visual pace
    if (this.isFeatureEnabled('livingAtmosphere') && this.decor.length > 0) {
      this.bubblerAccum += stepScale;
      if (this.bubblerAccum >= 9) {
        this.bubblerAccum -= 9;
        const rock = this.decor.find((d) => d.kind === 'rock') || this.decor[0];
        this.spawnBubble(rock.x + 3 + (Math.random() - 0.5) * 1.4, this.rows - 3);
        if (this.audio && this.isFeatureEnabled('ambientAudio') && Math.random() < 0.08) {
          this.audio.playBubble(0.85);
        }
      }
    }

    // Ambient floor bubbles
    if (Math.random() < Math.min(0.25, (0.06 + this.cols / 1400) * stepScale)) {
      this.spawnBubble(2 + Math.floor(Math.random() * (this.cols - 4)), this.rows - 2);
    }

    const vt = this.visualTick;
    this.bubbles = this.bubbles.filter((b) => {
      b.y -= 0.22 * stepScale;
      b.x += Math.sin(vt * 0.18 + b.y) * 0.12 * stepScale;
      return b.y >= 1.2;
    });

    // Update ephemeral visual micro-effects
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const ef = this.effects[i];
      ef.life -= stepScale;
      if (ef.ch === '♥' || ef.ch === '★') {
        ef.y -= 0.06 * stepScale;
      }
      if (ef.life <= 0) {
        this.effects.splice(i, 1);
      }
    }
  }

  simulateOffline(elapsedRealSec) {
    const capped = Math.min(Math.max(0, elapsedRealSec), CONFIG.MAX_OFFLINE_CATCHUP_SEC);
    if (capped < 30) return null;

    let remaining = capped;
    const step = CONFIG.OFFLINE_STEP_SEC;

    while (remaining > 0) {
      const dt = Math.min(step, remaining);
      remaining -= dt;
      if (this.creatures.length === 0 && this.foods.length === 0) {
        this.timeOfDaySec = (this.timeOfDaySec + remaining + dt) % 86400;
        break;
      }
      this.stepCoarseBiology(dt);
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
      version: 3,
      savedAt: Date.now(),
      savedCols: this.cols,
      savedRows: this.rows,
      elapsedSec: +this.elapsedSec.toFixed(1),
      speed: this.speed,
      timeOfDaySec: +this.timeOfDaySec.toFixed(1),
      selectedCreatureId: this.selectedCreatureId,
      features: { ...this.features },
      creatures: this.creatures.map((c) => ({
        id: c.id,
        name: c.name,
        speciesId: c.speciesId,
        trait: c.trait,
        stage: c.stage,
        xNorm: +(c.x / Math.max(1, this.cols)).toFixed(4),
        yNorm: +(c.y / Math.max(1, this.rows)).toFixed(4),
        dir: c.dir,
        hunger: +c.hunger.toFixed(4),
        ageSec: +c.ageSec.toFixed(1),
        maxLifespanSec: Number.isFinite(c.maxLifespanSec) ? Math.round(c.maxLifespanSec) : null,
        deadAgeSec: +c.deadAgeSec.toFixed(1),
        stageAgeSec: +c.stageAgeSec.toFixed(1),
        nextStageSec: Number.isFinite(c.nextStageSec) ? c.nextStageSec : null,
        breedCooldownSec: +c.breedCooldownSec.toFixed(1),
        alive: c.alive,
        eatenCount: c.eatenCount,
        causeOfDeath: c.causeOfDeath,
      })),
      foods: this.foods.map((f) => ({
        type: f.type,
        xNorm: +(f.x / Math.max(1, this.cols)).toFixed(4),
        yNorm: +(f.y / Math.max(1, this.rows)).toFixed(4),
        dir: f.dir,
        ageSec: +f.ageSec.toFixed(1),
        settled: f.settled,
        spreadAgeSec: +f.spreadAgeSec.toFixed(1),
        nextSpreadSec: Number.isFinite(f.nextSpreadSec) ? f.nextSpreadSec : null,
        entering: f.entering,
        entryTargetXNorm: +(f.entryTargetX / Math.max(1, this.cols)).toFixed(4),
        entryTargetYNorm: +(f.entryTargetY / Math.max(1, this.rows)).toFixed(4),
      })),
    };
  }

  loadFromJSON(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.creatures)) {
      return false;
    }

    this.elapsedSec = Number.isFinite(data.elapsedSec) ? Math.max(0, data.elapsedSec) : 0;
    this.speed = CONFIG.SPEEDS.includes(data.speed) ? data.speed : CONFIG.DEFAULT_SPEED;
    if (Number.isFinite(data.timeOfDaySec)) {
      this.timeOfDaySec = ((data.timeOfDaySec % 86400) + 86400) % 86400;
    } else if (Number.isFinite(data.cycleOffsetHours)) {
      this.timeOfDaySec = (((getLocalTimeOfDaySec() + data.cycleOffsetHours * 3600) % 86400) + 86400) % 86400;
    } else {
      this.timeOfDaySec = getLocalTimeOfDaySec();
    }
    this.selectedCreatureId = data.selectedCreatureId || null;

    // Merge saved feature flags with defaults cleanly
    this.features = { ...DEFAULT_FEATURES };
    if (data.features && typeof data.features === 'object') {
      for (const key of Object.keys(DEFAULT_FEATURES)) {
        if (typeof data.features[key] === 'boolean') {
          this.features[key] = data.features[key];
        }
      }
    }
    // Never auto-start audio on page load without user interaction
    this.features.ambientAudio = false;

    const resolveX = (raw, minPad, maxPad) => {
      if (Number.isFinite(raw.xNorm)) {
        return Math.max(minPad, Math.min(this.cols - maxPad, raw.xNorm * this.cols));
      }
      if (Number.isFinite(raw.x)) {
        const scale = Number.isFinite(data.savedCols) && data.savedCols > 0 ? this.cols / data.savedCols : 1;
        return Math.max(minPad, Math.min(this.cols - maxPad, raw.x * scale));
      }
      return this.cols * 0.5;
    };

    const resolveY = (raw, minPad, maxPad) => {
      if (Number.isFinite(raw.yNorm)) {
        return Math.max(minPad, Math.min(this.rows - maxPad, raw.yNorm * this.rows));
      }
      if (Number.isFinite(raw.y)) {
        const scale = Number.isFinite(data.savedRows) && data.savedRows > 0 ? this.rows / data.savedRows : 1;
        return Math.max(minPad, Math.min(this.rows - maxPad, raw.y * scale));
      }
      return this.rows * 0.5;
    };

    this.creatures = [];
    for (const raw of data.creatures) {
      if (!raw || !SPECIES[raw.speciesId] || this.creatures.length >= this.maxCreatures) continue;
      const c = createCreature(raw.speciesId, this, {
        id: raw.id,
        name: raw.name,
        trait: raw.trait,
        stage: raw.stage,
        x: resolveX(raw, 4, 5),
        y: resolveY(raw, 3, 2.3),
        dir: raw.dir === -1 ? -1 : raw.dir === 1 ? 1 : undefined,
        hunger: Number.isFinite(raw.hunger) ? raw.hunger : undefined,
        ageSec: Number.isFinite(raw.ageSec) ? Math.max(0, raw.ageSec) : 0,
        maxLifespanSec: Number.isFinite(raw.maxLifespanSec) ? Math.max(86400, raw.maxLifespanSec) : undefined,
        deadAgeSec: Number.isFinite(raw.deadAgeSec) ? Math.max(0, raw.deadAgeSec) : 0,
        stageAgeSec: Number.isFinite(raw.stageAgeSec) ? Math.max(0, raw.stageAgeSec) : 0,
        nextStageSec: raw.nextStageSec === null ? Infinity : raw.nextStageSec,
        breedCooldownSec: Number.isFinite(raw.breedCooldownSec) ? Math.max(0, raw.breedCooldownSec) : undefined,
        alive: raw.alive !== false,
        eatenCount: raw.eatenCount || 0,
        causeOfDeath: raw.causeOfDeath || null,
      });
      this.creatures.push(c);
    }

    this.foods = Array.isArray(data.foods)
      ? data.foods
          .filter((f) => f && f.type && FOOD_TYPES[f.type])
          .slice(0, this.maxFoods)
          .map((raw) => {
            const entering = Boolean(raw.entering);
            const fx = entering
              ? (Number.isFinite(raw.xNorm) ? raw.xNorm * this.cols : (Number.isFinite(raw.x) ? raw.x : 0))
              : resolveX(raw, 3, 4);
            const fy = raw.type === 'algae' && raw.settled ? this.rows - 2.1 : resolveY(raw, 2, 2.3);
            const tx = Number.isFinite(raw.entryTargetXNorm)
              ? Math.max(5, Math.min(this.cols - 6, raw.entryTargetXNorm * this.cols))
              : (Number.isFinite(raw.entryTargetX) ? raw.entryTargetX : fx);
            const ty = Number.isFinite(raw.entryTargetYNorm)
              ? Math.max(2.5, Math.min(this.rows - 2.3, raw.entryTargetYNorm * this.rows))
              : (Number.isFinite(raw.entryTargetY) ? raw.entryTargetY : fy);

            return createFood(raw.type, fx, fy, this.cols, {
              dir: raw.dir === -1 ? -1 : 1,
              ageSec: Number.isFinite(raw.ageSec) ? raw.ageSec : 0,
              settled: Boolean(raw.settled),
              spreadAgeSec: Number.isFinite(raw.spreadAgeSec) ? raw.spreadAgeSec : 0,
              nextSpreadSec: Number.isFinite(raw.nextSpreadSec) ? raw.nextSpreadSec : undefined,
              entering,
              entryTargetX: tx,
              entryTargetY: ty,
            });
          })
      : [];

    if (Number.isFinite(data.savedAt)) {
      const offlineSec = (Date.now() - data.savedAt) / 1000;
      if (offlineSec > 30) {
        this.simulateOffline(offlineSec);
      }
    }

    return true;
  }
}
