import {
  CONFIG,
  CREATURE_NAMES,
  TRAITS,
  getLayerParallax,
  getVisualLayer,
  pickRandomDepthLayer,
} from './config.js';
import { SPECIES } from './species.js';
import { FOOD_TYPES } from './foods.js';

let nextCreatureSeq = 1;

export function getStageDef(creature) {
  const sp = SPECIES[creature.speciesId];
  return sp.stages[Math.min(creature.stage, sp.stages.length - 1)];
}

export function getSizeTier(creature) {
  return getStageDef(creature).sizeTier;
}

export function getVisualStageDef(creature, layer = 0) {
  const sp = SPECIES[creature.speciesId];
  const visStage = creature.stage - layer;
  if (visStage >= 0) {
    return sp.stages[Math.min(visStage, sp.stages.length - 1)];
  }
  if (sp.id === 'jellyfish') {
    return visStage === -1
      ? { halfW: 3, halfH: 2, customRenderer: 'jellyfish' }
      : { halfW: 2, halfH: 1, customRenderer: 'jellyfish' };
  }
  return visStage === -1 ? (sp.micro || sp.stages[0]) : (sp.distant || sp.micro || sp.stages[0]);
}

function rollNextStageSec(speciesId, stage) {
  const sp = SPECIES[speciesId];
  const st = sp.stages[stage];
  if (!st || !Number.isFinite(st.growthBaseSec)) return Infinity;
  const jitter = 1 + (Math.random() * 2 - 1) * CONFIG.GROWTH_JITTER;
  return Math.max(60, Math.round(st.growthBaseSec * jitter));
}

function rollMaxLifespanSec(speciesId) {
  const sp = SPECIES[speciesId];
  const baseSec = (sp?.lifespanDays ?? 7) * 86400;
  const jitter = 1 + (Math.random() * 2 - 1) * CONFIG.LIFESPAN_JITTER;
  return Math.max(86400, Math.round(baseSec * jitter));
}

function rollBreedCooldownSec(speciesId) {
  const sp = SPECIES[speciesId];
  const baseSec = (sp?.breed?.cooldownHours ?? 24) * 3600;
  const jitter = 1 + (Math.random() * 2 - 1) * CONFIG.BREED_COOLDOWN_JITTER;
  return Math.max(3600, Math.round(baseSec * jitter));
}

function pickName(speciesId, existingNames) {
  const pool = CREATURE_NAMES[speciesId] || ['Fin'];
  const unused = pool.filter((n) => !existingNames.has(n));
  if (unused.length > 0) {
    return unused[Math.floor(Math.random() * unused.length)];
  }
  const base = pool[Math.floor(Math.random() * pool.length)];
  let suffix = 2;
  while (existingNames.has(`${base} ${suffix}`)) suffix++;
  return `${base} ${suffix}`;
}

function pickTrait(optsTrait) {
  if (optsTrait && TRAITS.includes(optsTrait)) return optsTrait;
  return TRAITS[Math.floor(Math.random() * TRAITS.length)];
}

export function createCreature(speciesId, tank, opts = {}) {
  const sp = SPECIES[speciesId] || SPECIES.guppy;
  const stage = Math.max(0, Math.min(sp.stages.length - 1, opts.stage ?? 0));
  const stageDef = sp.stages[stage];
  const existingNames = new Set((tank.creatures || []).map((c) => c.name));

  const minY = Math.max(3, Math.floor(tank.rows * sp.depthRange[0]));
  const maxY = Math.min(tank.rows - 2.3, Math.floor(tank.rows * sp.depthRange[1]));
  const x = opts.x ?? (10 + Math.random() * Math.max(10, tank.cols - 20));
  const y = opts.y ?? (minY + Math.random() * Math.max(1.5, maxY - minY));
  const depthEnabled = typeof tank?.isFeatureEnabled === 'function' ? tank.isFeatureEnabled('depthLayers') : false;
  const z = Number.isFinite(opts.z)
    ? Math.max(0, Math.min(2, opts.z))
    : (depthEnabled ? pickRandomDepthLayer() : 0);
  const initialHunger = opts.hunger ?? stageDef.maxHunger * (0.62 + Math.random() * 0.22);

  return {
    id: opts.id || `cr_${Date.now().toString(36)}_${nextCreatureSeq++}`,
    name: opts.name || pickName(sp.id, existingNames),
    speciesId: sp.id,
    trait: pickTrait(opts.trait),
    stage,
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    dir: opts.dir === -1 || opts.dir === 1 ? opts.dir : (Math.random() < 0.5 ? -1 : 1),
    hunger: Math.max(0, Math.min(stageDef.maxHunger, initialHunger)),
    ageSec: opts.ageSec ?? 0,
    maxLifespanSec: opts.maxLifespanSec ?? rollMaxLifespanSec(sp.id),
    deadAgeSec: opts.deadAgeSec ?? 0,
    stageAgeSec: opts.stageAgeSec ?? 0,
    nextStageSec: opts.nextStageSec ?? rollNextStageSec(sp.id, stage),
    breedCooldownSec: opts.breedCooldownSec ?? Math.round(rollBreedCooldownSec(sp.id) * 0.35),
    alive: opts.alive ?? true,
    pulseTimer: 0,
    decisionTimer: Math.floor(Math.random() * 24),
    targetX: x,
    targetY: y,
    targetZ: z,
    phase: Math.random() * Math.PI * 2,
    state: 'cruising',
    wasHunting: false,
    eatenCount: opts.eatenCount ?? 0,
    causeOfDeath: opts.causeOfDeath ?? null,
    // Interactive & social runtime state
    playTimer: 0,
    playPartnerId: null,
    restTimer: 0,
    resonating: false,
    emote: null,
    emoteTimer: 0,
  };
}

function getEffectiveTrait(c, tank) {
  return tank.isFeatureEnabled('personalities') ? c.trait : null;
}

function getBoundsForCreature(c, tank) {
  const depthEnabled = tank.isFeatureEnabled('depthLayers');
  const layer = getVisualLayer(c, depthEnabled);
  const st = getVisualStageDef(c, layer);
  const padX = Math.max(3, st.halfW + 1);
  const spriteRows = st.right ? st.right.length : (st.framesRight ? st.framesRight[0].length : 1);
  const bottomOffset = Math.floor((spriteRows - 1) / 2);
  const visStage = c.stage - layer;
  const minY = c.speciesId === 'jellyfish'
    ? Math.max(visStage < 0 ? 2.5 : 4.5, st.halfH)
    : Math.max(2.5, bottomOffset + 1.2);
  const maxY = c.speciesId === 'jellyfish'
    ? Math.max(minY + 1, tank.rows - (visStage < 0 ? 3.2 : (visStage === 0 ? 4.5 : 5.5)))
    : Math.max(minY + 1, tank.rows - 2 - bottomOffset);
  return {
    minX: padX,
    maxX: Math.max(padX + 1, tank.cols - padX - 1),
    minY,
    maxY,
  };
}

function isPreferredFood(c, food, tank) {
  if (food.entering) return false;
  const sp = SPECIES[c.speciesId];
  if (!sp.diet.includes(food.type)) return false;
  // Bottom scavengers prefer algae anywhere, or other foods once near the lower tank
  if ((c.speciesId === 'catfish' || c.speciesId === 'crab') && food.type !== 'algae') {
    return food.settled || food.y >= tank.rows * 0.68;
  }
  return true;
}

function pulseJellyfish(c, gx, gy, power, tank) {
  const dx = gx - c.x;
  const dy = gy - c.y;
  const dist = Math.hypot(dx, dy) || 1;
  c.vx += (dx / dist) * power;
  c.vy += (dy / dist) * power * 0.72;
  c.pulseTimer = 14;
  tank.spawnBubble(c.x - 4 + Math.random() * 8, c.y + 2, c.z);
  if (Math.random() < 0.7) {
    tank.spawnBubble(c.x - 3 + Math.random() * 6, c.y + 3, c.z);
  }
}

function setCreatureEmote(c, symbol, ticks = 28) {
  c.emote = symbol;
  c.emoteTimer = ticks;
}

export function updateCreatureBiology(c, dt, tank) {
  if (dt <= 0) return;

  // Auto-clean deceased creatures after natural decomposition period
  if (!c.alive) {
    if (tank.isFeatureEnabled('autoCleanDead')) {
      c.deadAgeSec += dt;
      if (c.deadAgeSec >= CONFIG.DEAD_DECAY_SEC) {
        for (let b = 0; b < 4; b++) {
          tank.spawnBubble(c.x + (Math.random() - 0.5) * 4, c.y + (Math.random() - 0.5) * 2, c.z);
        }
        // Natural nutrient cycle: occasionally fertilizes a small algae patch on the floor
        if (tank.isFeatureEnabled('algaeReproduction') && Math.random() < 0.45) {
          const maxAlgae = tank.maxAlgae ?? CONFIG.MAX_ALGAE;
          const maxFoods = tank.maxFoods ?? CONFIG.MAX_FOODS;
          const algaeCount = tank.foods.filter((f) => f.type === 'algae').length;
          if (algaeCount < maxAlgae && tank.foods.length < maxFoods) {
            tank.dropFood('algae', c.x, tank.rows - 2.1, { settled: true, z: c.z });
          }
        }
        tank.removeCreatureById(c.id);
      }
    }
    return;
  }

  const sp = SPECIES[c.speciesId];
  const st = getStageDef(c);

  c.ageSec += dt;
  if (c.breedCooldownSec > 0) {
    c.breedCooldownSec = Math.max(0, c.breedCooldownSec - dt);
  }

  // Natural old-age mortality (by species with jitter)
  if (tank.isFeatureEnabled('oldAgeDeath') && Number.isFinite(c.maxLifespanSec) && c.ageSec >= c.maxLifespanSec) {
    c.alive = false;
    c.state = 'dead';
    c.causeOfDeath = 'old age';
    c.deadAgeSec = 0;
    c.pulseTimer = 0;
    c.playTimer = 0;
    c.restTimer = 0;
    c.resonating = false;
    return;
  }

  // Stage-aware hunger decay (fastingHours scales with species and size stage)
  const fastingSec = (st.fastingHours || 24) * 3600;
  const drainPerSec = st.maxHunger / fastingSec;
  c.hunger = Math.max(0, c.hunger - drainPerSec * dt);

  if (c.hunger <= 0) {
    c.alive = false;
    c.state = 'dead';
    c.causeOfDeath = 'starvation';
    c.deadAgeSec = 0;
    c.pulseTimer = 0;
    c.playTimer = 0;
    c.restTimer = 0;
    c.resonating = false;
    return;
  }

  // Growth over time with jitter (only progresses when reasonably fed)
  const hungerRatio = c.hunger / st.maxHunger;
  if (c.stage < sp.stages.length - 1 && hungerRatio >= CONFIG.GROWTH_MIN_HUNGER_RATIO) {
    c.stageAgeSec += dt;
    if (c.stageAgeSec >= c.nextStageSec) {
      c.stageAgeSec = 0;
      c.stage += 1;
      const newStage = getStageDef(c);
      c.hunger = Math.min(newStage.maxHunger, hungerRatio * newStage.maxHunger + 1.5);
      c.nextStageSec = rollNextStageSec(c.speciesId, c.stage);

      for (let b = 0; b < 5; b++) {
        tank.spawnBubble(
          c.x + (Math.random() - 0.5) * 6,
          c.y + (Math.random() - 0.5) * 3,
          c.z,
        );
      }
      tank.spawnEffect(c.x, c.y - 2, '★', 'g', 24, c.z);
    }
  }
}

function isReadyToBreed(c, speciesAliveCount, popScale = 1) {
  if (!c.alive || c.stage < 1 || c.breedCooldownSec > 0) return false;
  const sp = SPECIES[c.speciesId];
  const st = getStageDef(c);
  const minRatio = sp.breed?.minHungerRatio ?? 0.62;
  const maxPop = Math.round((sp.breed?.maxNaturalPop ?? 8) * popScale);
  if (speciesAliveCount >= maxPop) return false;
  return c.hunger / st.maxHunger >= minRatio;
}

function findCourtshipMate(c, tank) {
  if (!tank.isFeatureEnabled('naturalBreeding')) return null;
  const maxCreatures = tank.maxCreatures ?? CONFIG.MAX_CREATURES;
  if (tank.creatures.length >= maxCreatures) return null;

  const popScale = tank.popCapScale ?? 1;
  let sameCount = 0;
  for (let i = 0; i < tank.creatures.length; i++) {
    const o = tank.creatures[i];
    if (o.alive && o.speciesId === c.speciesId) sameCount++;
  }
  if (!isReadyToBreed(c, sameCount, popScale)) return null;

  let bestMate = null;
  let bestDist = CONFIG.COURTSHIP_RADIUS;
  for (let i = 0; i < tank.creatures.length; i++) {
    const o = tank.creatures[i];
    if (o.id === c.id || o.speciesId !== c.speciesId) continue;
    if (!isReadyToBreed(o, sameCount, popScale)) continue;
    const d = Math.hypot(o.x - c.x, o.y - c.y);
    if (d > 5 && d < bestDist) {
      bestDist = d;
      bestMate = o;
    }
  }
  return bestMate;
}

export function updateNaturalBreeding(tank, dt, coarseMode = false) {
  if (!tank.isFeatureEnabled('naturalBreeding')) return;
  const maxCreatures = tank.maxCreatures ?? CONFIG.MAX_CREATURES;
  if (tank.creatures.length >= maxCreatures || dt <= 0) return;

  const speciesCounts = new Map();
  for (const c of tank.creatures) {
    if (!c.alive) continue;
    speciesCounts.set(c.speciesId, (speciesCounts.get(c.speciesId) || 0) + 1);
  }

  const popScale = tank.popCapScale ?? 1;
  const eligible = tank.creatures.filter((c) =>
    isReadyToBreed(c, speciesCounts.get(c.speciesId) || 0, popScale),
  );

  for (let i = 0; i < eligible.length; i++) {
    if (tank.creatures.length >= maxCreatures) break;
    const a = eligible[i];
    if (a.breedCooldownSec > 0) continue;

    const sp = SPECIES[a.speciesId];
    const maxPop = Math.round((sp.breed?.maxNaturalPop ?? 8) * popScale);
    const currentPop = speciesCounts.get(a.speciesId) || 0;
    if (currentPop >= maxPop) continue;

    const meanWaitSec = (sp.breed?.meanWaitHours ?? 2.0) * 3600;
    // In coarse/high-speed steps, mates cannot move multiple times per substep, so use encounter-adjusted probability
    const encounterScale = coarseMode ? 0.55 : 1.0;
    const pairChance = Math.min(0.30, (dt / meanWaitSec) * encounterScale);

    for (let j = i + 1; j < eligible.length; j++) {
      const b = eligible[j];
      if (b.speciesId !== a.speciesId || b.breedCooldownSec > 0) continue;
      if (!coarseMode && Math.hypot(a.x - b.x, a.y - b.y) > CONFIG.BREED_PROXIMITY_RADIUS) continue;

      if (Math.random() < pairChance) {
        const minClutch = sp.breed?.offspringMin ?? 1;
        const maxClutch = sp.breed?.offspringMax ?? minClutch;
        const desiredCount = minClutch + Math.floor(Math.random() * (maxClutch - minClutch + 1));
        const roomSpecies = maxPop - (speciesCounts.get(a.speciesId) || 0);
        const roomTank = maxCreatures - tank.creatures.length;
        const spawnCount = Math.max(0, Math.min(desiredCount, roomSpecies, roomTank));

        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        const mz = tank.isFeatureEnabled('depthLayers') ? Math.round(((a.z ?? 0) + (b.z ?? 0)) * 0.5) : 0;
        let spawned = 0;

        for (let n = 0; n < spawnCount; n++) {
          const sx = Math.max(4, Math.min(tank.cols - 5, mx + (Math.random() - 0.5) * 6));
          const sy = Math.max(3, Math.min(tank.rows - 2.5, my + (Math.random() - 0.5) * 3));
          const fry = tank.addCreature(a.speciesId, {
            stage: 0,
            x: sx,
            y: sy,
            z: mz,
            isBreedingBirth: true,
          });
          if (fry) spawned++;
        }

        if (spawned > 0) {
          a.breedCooldownSec = rollBreedCooldownSec(a.speciesId);
          b.breedCooldownSec = rollBreedCooldownSec(b.speciesId);
          speciesCounts.set(a.speciesId, (speciesCounts.get(a.speciesId) || 0) + spawned);
          setCreatureEmote(a, '♥', 32);
          setCreatureEmote(b, '♥', 32);
          tank.spawnEffect(mx, my - 1.5, '♥', 'cr', 26, mz);
          break;
        }
      }
    }
  }
}

export function selectMajorityPrey(hunter, tank) {
  const hunterTier = getSizeTier(hunter);
  const speciesPop = new Map();
  for (let i = 0; i < tank.creatures.length; i++) {
    const o = tank.creatures[i];
    if (!o.alive) continue;
    speciesPop.set(o.speciesId, (speciesPop.get(o.speciesId) || 0) + 1);
  }

  let bestPrey = null;
  let bestPop = -1;
  let bestDist = Infinity;

  const depthEnabled = tank.isFeatureEnabled('depthLayers');
  for (let i = 0; i < tank.creatures.length; i++) {
    const other = tank.creatures[i];
    if (!other.alive || other.id === hunter.id) continue;
    if (getSizeTier(other) >= hunterTier) continue;

    const pop = speciesPop.get(other.speciesId) || 1;
    const dz = depthEnabled ? ((other.z ?? 0) - (hunter.z ?? 0)) * 4 : 0;
    const dist = Math.hypot(other.x - hunter.x, other.y - hunter.y, dz);

    if (pop > bestPop || (pop === bestPop && dist < bestDist)) {
      bestPop = pop;
      bestDist = dist;
      bestPrey = other;
    }
  }

  return bestPrey;
}

function computeOverlapAvoidance(c, tank, excludeIds) {
  if (!tank.isFeatureEnabled('avoidOverlap')) {
    return { pushX: 0, pushY: 0 };
  }
  const depthEnabled = tank.isFeatureEnabled('depthLayers');
  const myLayer = getVisualLayer(c, depthEnabled);
  const myVis = getVisualStageDef(c, myLayer);
  let pushX = 0;
  let pushY = 0;

  for (let i = 0; i < tank.creatures.length; i++) {
    const other = tank.creatures[i];
    if (!other.alive || other.id === c.id) continue;
    if (excludeIds && excludeIds.has(other.id)) continue;
    if (depthEnabled && Math.abs((c.z ?? 0) - (other.z ?? 0)) >= 0.65) continue;

    const oLayer = getVisualLayer(other, depthEnabled);
    const oVis = getVisualStageDef(other, oLayer);
    const rx = Math.max(2.5, myVis.halfW + oVis.halfW + 1.5);
    const ry = Math.max(1.8, myVis.halfH + oVis.halfH + 0.9);

    let dx = c.x - other.x;
    let dy = c.y - other.y;
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) {
      const ang = c.phase || (c.id > other.id ? 0.4 : 3.5);
      dx = Math.cos(ang) * 0.1;
      dy = Math.sin(ang) * 0.1;
    }

    const dNorm = Math.hypot(dx / rx, dy / ry);
    if (dNorm < 1.15) {
      const strength = (1.15 - dNorm) / 1.15;
      const nx = dx / (dNorm * rx || 1);
      const ny = dy / (dNorm * ry || 1);
      pushX += nx * strength;
      pushY += ny * strength;

      // Synergy with 3D depth layers: gently sidestep into an adjacent layer if overlapping closely while cruising
      if (
        depthEnabled &&
        dNorm < 0.72 &&
        c.state === 'cruising' &&
        Math.abs((c.targetZ ?? c.z) - c.z) < 0.15 &&
        c.id > other.id
      ) {
        c.targetZ = myLayer === 0 ? 1 : myLayer === 2 ? 1 : (c.phase > Math.PI ? 0 : 2);
      }
    }
  }

  const mag = Math.hypot(pushX, pushY);
  if (mag > 1.8) {
    pushX = (pushX / mag) * 1.8;
    pushY = (pushY / mag) * 1.8;
  }
  return { pushX, pushY };
}

export function updateCreatureMotionAndAI(c, motionScale, tickCount, tank) {
  const sp = SPECIES[c.speciesId];
  const st = getStageDef(c);
  const depthEnabled = tank.isFeatureEnabled('depthLayers');
  if (!Number.isFinite(c.z)) c.z = 0;
  if (!Number.isFinite(c.targetZ)) c.targetZ = c.z;
  const bounds = getBoundsForCreature(c, tank);

  if (c.emoteTimer > 0) {
    c.emoteTimer -= 1;
    if (c.emoteTimer <= 0) c.emote = null;
  }

  // Dead floating -> gentle sinking behavior (for bottom scavengers when autoCleanDead is on)
  if (!c.alive) {
    c.state = 'dead';
    if (!depthEnabled && c.z !== 0) {
      c.targetZ = 0;
      c.z += (0 - c.z) * 0.25;
      if (Math.abs(c.z) < 0.02) c.z = 0;
    }
    c.vx *= 0.92;
    c.vy *= 0.92;
    const hasScavengers =
      tank.isFeatureEnabled('autoCleanDead') &&
      c.deadAgeSec >= CONFIG.DEAD_FLOAT_SEC &&
      tank.creatures.some((o) => o.alive && SPECIES[o.speciesId]?.isScavenger);
    const targetY = hasScavengers ? bounds.maxY : (c.speciesId === 'jellyfish' ? 5 : 3);
    c.y += (targetY - c.y) * 0.035;
    c.x += Math.sin(tickCount * 0.035 + c.phase) * 0.05;
    c.pulseTimer = 0;
    c.x = Math.max(bounds.minX, Math.min(bounds.maxX, c.x));
    c.y = Math.max(bounds.minY, Math.min(bounds.maxY, c.y));
    return;
  }

  const myTier = st.sizeTier;
  const hungerRatio = c.hunger / st.maxHunger;
  const trait = getEffectiveTrait(c, tank);
  const forageMaxRatio = trait === 'Glutton' ? 0.98 : 0.94;

  // Reset per-tick resonance flag (computed below if curiosityAndRest enabled)
  c.resonating = false;

  // 1. Check if a larger hunting predator is threatening us -> FLEE!
  let threat = null;
  let threatDist = CONFIG.PREY_FLEE_RADIUS;
  for (let i = 0; i < tank.creatures.length; i++) {
    const other = tank.creatures[i];
    if (!other.alive || other.id === c.id) continue;
    if (other.state !== 'hunting') continue;
    if (getSizeTier(other) <= myTier) continue;
    const dz = depthEnabled ? ((other.z ?? 0) - c.z) * 4 : 0;
    const d = Math.hypot(other.x - c.x, other.y - c.y, dz);
    if (d < threatDist) {
      threatDist = d;
      threat = other;
    }
  }

  // 2. Look for preferred food
  let targetFoodIndex = -1;
  let nearestFoodDist = Infinity;
  let preferredFoodExists = false;

  for (let i = 0; i < tank.foods.length; i++) {
    const f = tank.foods[i];
    if (!isPreferredFood(c, f, tank)) continue;
    preferredFoodExists = true;
    if (hungerRatio <= forageMaxRatio) {
      const aimY = c.speciesId === 'jellyfish' ? c.y + 3.5 : c.y;
      const dz = depthEnabled ? ((f.z ?? 0) - c.z) * 5 : 0;
      const d = Math.hypot(f.x - c.x, f.y - aimY, dz);
      if (d < nearestFoodDist) {
        nearestFoodDist = d;
        targetFoodIndex = i;
      }
    }
  }

  // 2b. Bottom scavengers (Catfish, Hermit Crabs) can clean up sunken deceased fish
  let targetCarcass = null;
  if (
    sp.isScavenger &&
    targetFoodIndex < 0 &&
    tank.isFeatureEnabled('autoCleanDead') &&
    hungerRatio <= forageMaxRatio
  ) {
    let bestCarcassDist = Infinity;
    for (let i = 0; i < tank.creatures.length; i++) {
      const dead = tank.creatures[i];
      if (dead.alive || dead.id === c.id) continue;
      if (dead.deadAgeSec < CONFIG.DEAD_FLOAT_SEC) continue;
      if (dead.y < tank.rows * 0.65) continue;
      const dz = depthEnabled ? ((dead.z ?? 0) - c.z) * 5 : 0;
      const d = Math.hypot(dead.x - c.x, dead.y - c.y, dz);
      if (d < bestCarcassDist) {
        bestCarcassDist = d;
        targetCarcass = dead;
      }
    }
  }

  // 3. Desperation Predation: ONLY when starving hard AND no preferred food is available
  let targetPrey = null;
  const canHuntNow =
    !preferredFoodExists &&
    c.stage >= sp.minHuntStage &&
    sp.desperationThreshold > 0 &&
    hungerRatio <= sp.desperationThreshold;

  if (canHuntNow) {
    targetPrey = selectMajorityPrey(c, tank);
  }

  // Cancel playful/resting states if survival or feeding calls
  if (threat || targetFoodIndex >= 0 || targetCarcass || targetPrey) {
    c.playTimer = 0;
    c.playPartnerId = null;
    c.restTimer = 0;
  }

  // 4. Optional playful, curious, courtship, and restful behaviors (only when safe & well-fed)
  let playTarget = null;
  let playBubbleIndex = -1;
  let curiousTarget = null;
  let courtshipTarget = null;
  let isResting = false;

  if (!threat && targetFoodIndex < 0 && !targetPrey) {
    // 4a. Jellyfish bioluminescent resonance
    if (c.speciesId === 'jellyfish' && tank.isFeatureEnabled('curiosityAndRest')) {
      for (const other of tank.creatures) {
        if (!other.alive || other.id === c.id || other.speciesId !== 'jellyfish') continue;
        if (Math.hypot(other.x - c.x, other.y - c.y) < 22) {
          c.resonating = true;
          break;
        }
      }
    }

    // 4b. Resting / napping near rocks or seaweed
    if (sp.canRest && tank.isFeatureEnabled('curiosityAndRest') && hungerRatio > 0.45) {
      if (c.restTimer > 0) {
        c.restTimer -= 1;
        isResting = true;
      } else {
        const restChance = trait === 'Chill' ? 0.008 : 0.003;
        if (Math.random() < restChance) {
          c.restTimer = 110 + Math.floor(Math.random() * 120);
          isResting = true;
        }
      }
    } else {
      c.restTimer = 0;
    }

    // 4c. Playful tag & loops with same-species partner
    if (!isResting && sp.canPlayTag && tank.isFeatureEnabled('playfulTag') && hungerRatio > 0.52) {
      if (c.playTimer > 0) {
        c.playTimer -= 1;
        const partner = tank.creatures.find((o) => o.alive && o.id === c.playPartnerId);
        if (partner) {
          playTarget = partner;
        } else {
          c.playTimer = 0;
          c.playPartnerId = null;
        }
      } else {
        const tagChance = trait === 'Playful' ? 0.012 : trait === 'Shy' ? 0.0015 : 0.0045;
        if (Math.random() < tagChance) {
          const mate = tank.creatures.find(
            (o) =>
              o.alive &&
              o.id !== c.id &&
              o.speciesId === c.speciesId &&
              o.state === 'cruising' &&
              Math.hypot(o.x - c.x, o.y - c.y) < 20,
          );
          if (mate) {
            const dur = 65 + Math.floor(Math.random() * 55);
            c.playTimer = dur;
            c.playPartnerId = mate.id;
            mate.playTimer = dur;
            mate.playPartnerId = c.id;
            setCreatureEmote(c, '♪', 24);
            setCreatureEmote(mate, '♪', 24);
            playTarget = mate;
          }
        }
      }
    } else if (!tank.isFeatureEnabled('playfulTag')) {
      c.playTimer = 0;
      c.playPartnerId = null;
    }

    // 4d. Bubble chasing & popping play
    if (!isResting && !playTarget && sp.canPlayBubbles && tank.isFeatureEnabled('bubblePlay') && hungerRatio > 0.55) {
      let bestDist = trait === 'Playful' ? 16 : 12;
      for (let i = 0; i < tank.bubbles.length; i++) {
        const b = tank.bubbles[i];
        if (b.y < 3.5 || b.y > tank.rows - 4) continue;
        const dz = depthEnabled ? ((b.z ?? 0) - c.z) * 4 : 0;
        const d = Math.hypot(b.x - c.x, b.y - c.y, dz);
        if (d < bestDist) {
          bestDist = d;
          playBubbleIndex = i;
        }
      }
      if (playBubbleIndex >= 0) {
        const b = tank.bubbles[playBubbleIndex];
        const sameDepth = !depthEnabled || Math.abs(c.z - (b.z ?? 0)) < 0.75;
        if (sameDepth && Math.hypot(b.x - c.x, b.y - c.y) < 2.2) {
          tank.bubbles.splice(playBubbleIndex, 1);
          tank.spawnEffect(b.x - 1, b.y, '.', 'g', 10, b.z ?? 0);
          tank.spawnEffect(b.x + 1, b.y - 0.5, '.', 'g', 10, b.z ?? 0);
          if (Math.random() < 0.45) setCreatureEmote(c, '♪', 18);
          tank.onBubblePop();
          playBubbleIndex = -1;
        }
      }
    }

    // 4e. Curiosity toward newly added creatures
    if (
      !isResting &&
      !playTarget &&
      playBubbleIndex < 0 &&
      tank.isFeatureEnabled('curiosityAndRest') &&
      tank.recentNewcomerId &&
      tank.recentNewcomerId !== c.id &&
      (sp.isCurious || trait === 'Curious') &&
      hungerRatio > 0.45
    ) {
      const newcomer = tank.creatures.find((o) => o.alive && o.id === tank.recentNewcomerId);
      if (newcomer) {
        const d = Math.hypot(newcomer.x - c.x, newcomer.y - c.y);
        if (d > 7 && d < 28) {
          curiousTarget = newcomer;
        }
      }
    }

    // 4f. Gentle courtship drift toward a ready same-species mate
    if (!isResting && !playTarget && playBubbleIndex < 0 && !curiousTarget) {
      courtshipTarget = findCourtshipMate(c, tank);
    }
  }

  // Determine primary AI state
  if (threat) {
    c.state = 'fleeing';
  } else if (targetFoodIndex >= 0 || targetCarcass) {
    c.state = 'foraging';
  } else if (targetPrey) {
    c.state = 'hunting';
    c.wasHunting = true;
  } else if (isResting) {
    c.state = 'resting';
  } else if (playTarget || playBubbleIndex >= 0) {
    c.state = 'playing';
  } else if (curiousTarget) {
    c.state = 'curious';
  } else {
    c.state = 'cruising';
    if (hungerRatio > sp.desperationThreshold + 0.08) {
      c.wasHunting = false;
    }
  }

  // 3D Depth plane steering & smooth z transition
  if (!depthEnabled) {
    c.targetZ = 0;
    if (c.z !== 0) {
      c.z += (0 - c.z) * 0.25;
      if (Math.abs(c.z) < 0.02) c.z = 0;
    }
  } else {
    let activeZPursuit = false;
    if (threat) {
      if (Math.abs(c.z - (threat.z ?? 0)) < 0.8) {
        c.targetZ = (threat.z ?? 0) < 1 ? 2 : 0;
      }
      activeZPursuit = true;
    } else if (targetFoodIndex >= 0 && tank.foods[targetFoodIndex]) {
      c.targetZ = tank.foods[targetFoodIndex].z ?? 0;
      activeZPursuit = true;
    } else if (targetCarcass) {
      c.targetZ = targetCarcass.z ?? 0;
      activeZPursuit = true;
    } else if (targetPrey) {
      c.targetZ = targetPrey.z ?? 0;
      activeZPursuit = true;
    } else if (playTarget) {
      c.targetZ = playTarget.z ?? 0;
    } else if (playBubbleIndex >= 0 && tank.bubbles[playBubbleIndex]) {
      c.targetZ = tank.bubbles[playBubbleIndex].z ?? 0;
    } else if (curiousTarget) {
      c.targetZ = curiousTarget.z ?? 0;
    } else if (courtshipTarget) {
      c.targetZ = Math.round((c.z + (courtshipTarget.z ?? 0)) * 0.5);
    }

    const zStep = (activeZPursuit ? 0.14 : 0.045) * Math.min(1.8, motionScale);
    const dz = c.targetZ - c.z;
    if (Math.abs(dz) > 0.005) {
      c.z += Math.sign(dz) * Math.min(Math.abs(dz), zStep);
    }
    c.z = Math.max(0, Math.min(2, c.z));
  }

  // Eat food collision check
  if (targetFoodIndex >= 0 && tank.foods[targetFoodIndex]) {
    const tf = tank.foods[targetFoodIndex];
    const samePlane = !depthEnabled || Math.abs(c.z - (tf.z ?? 0)) < 0.75;
    const caught =
      samePlane &&
      (c.speciesId === 'jellyfish'
        ? (Math.abs(tf.x - c.x) < st.halfW * 0.85 && tf.y >= c.y + 0.4 && tf.y <= c.y + st.halfH + 2.5) ||
          Math.hypot((tf.x - c.x) * 0.72, tf.y - (c.y - 0.4)) < Math.max(3.5, st.halfW * 0.5)
        : Math.hypot((tf.x - c.x) * 0.75, tf.y - c.y) < Math.max(2.6, st.halfW * 0.72));

    if (caught) {
      const wasHungry = hungerRatio < 0.35;
      const eaten = tank.foods.splice(targetFoodIndex, 1)[0];
      const foodDef = FOOD_TYPES[eaten.type];
      c.hunger = Math.min(st.maxHunger, c.hunger + (foodDef ? foodDef.nutrition : 2));
      c.eatenCount += 1;
      c.wasHunting = false;
      tank.spawnBubble(eaten.x, eaten.y, c.z);
      tank.spawnBubble(eaten.x + 0.8, eaten.y - 0.6, c.z);
      if (wasHungry) setCreatureEmote(c, '♥', 22);
      targetFoodIndex = -1;
    }
  }

  // Scavenger carcass cleanup check
  if (targetCarcass && !targetCarcass.alive && tank.creatures.includes(targetCarcass)) {
    const samePlane = !depthEnabled || Math.abs(c.z - (targetCarcass.z ?? 0)) < 0.75;
    const cleanDist = Math.max(3.0, st.halfW * 0.85);
    if (samePlane && Math.hypot((targetCarcass.x - c.x) * 0.75, targetCarcass.y - c.y) < cleanDist) {
      c.hunger = Math.min(st.maxHunger, c.hunger + 3.5);
      c.eatenCount += 1;
      for (let b = 0; b < 4; b++) {
        tank.spawnBubble(targetCarcass.x + (Math.random() - 0.5) * 3, targetCarcass.y, c.z);
      }
      tank.removeCreatureById(targetCarcass.id);
      targetCarcass = null;
    }
  }

  // Catch prey collision check (desperation predation)
  if (c.state === 'hunting' && targetPrey && targetPrey.alive) {
    const samePlane = !depthEnabled || Math.abs(c.z - (targetPrey.z ?? 0)) < 0.75;
    const catchDist = Math.max(3.2, st.halfW * 0.75);
    const caught =
      samePlane &&
      (c.speciesId === 'jellyfish'
        ? (Math.abs(targetPrey.x - c.x) < st.halfW * 0.85 && targetPrey.y >= c.y && targetPrey.y <= c.y + st.halfH + 2.2) ||
          Math.hypot((targetPrey.x - c.x) * 0.75, targetPrey.y - c.y) < catchDist
        : Math.hypot((targetPrey.x - c.x) * 0.72, targetPrey.y - c.y) < catchDist);

    if (caught) {
      const preyTier = getSizeTier(targetPrey);
      const nutrition = preyTier * 5.5 + 4.5;
      c.hunger = Math.min(st.maxHunger, c.hunger + nutrition);
      c.eatenCount += 1;
      c.wasHunting = false;
      c.state = 'cruising';

      for (let b = 0; b < 6; b++) {
        tank.spawnBubble(
          targetPrey.x + (Math.random() - 0.5) * 4,
          targetPrey.y + (Math.random() - 0.5) * 2,
          c.z,
        );
      }
      tank.removeCreatureById(targetPrey.id);
      targetPrey = null;
    }
  }

  // Same-layer soft overlap avoidance (exclude active hunt/play/courtship targets)
  let excludeOverlap = null;
  if (targetPrey || playTarget || courtshipTarget) {
    excludeOverlap = new Set();
    if (targetPrey) excludeOverlap.add(targetPrey.id);
    if (playTarget) excludeOverlap.add(playTarget.id);
    if (courtshipTarget) excludeOverlap.add(courtshipTarget.id);
  }
  const overlap = computeOverlapAvoidance(c, tank, excludeOverlap);
  const parallax = getLayerParallax(getVisualLayer(c, depthEnabled));

  // Movement physics by swimming style
  if (sp.swimmingStyle === 'jellyfish') {
    updateJellyfishMotion(c, sp, bounds, targetFoodIndex, targetPrey, threat, courtshipTarget, overlap, parallax, motionScale, tickCount, tank);
  } else if (sp.swimmingStyle === 'crab') {
    updateCrabMotion(c, sp, bounds, targetFoodIndex, targetCarcass, threat, courtshipTarget, isResting, overlap, parallax, motionScale, tickCount, tank);
  } else {
    updateFishMotion(
      c,
      sp,
      bounds,
      { targetFoodIndex, targetCarcass, targetPrey, threat, playTarget, playBubbleIndex, curiousTarget, courtshipTarget, isResting, trait, overlap, parallax },
      motionScale,
      tickCount,
      tank,
    );
  }

  c.x = Math.max(bounds.minX, Math.min(bounds.maxX, c.x));
  c.y = Math.max(bounds.minY, Math.min(bounds.maxY, c.y));
}

function updateJellyfishMotion(c, sp, bounds, targetFoodIndex, targetPrey, threat, courtshipTarget, overlap, parallax, motionScale, tickCount, tank) {
  const st = getStageDef(c);
  const hungerRatio = c.hunger / st.maxHunger;
  if (c.pulseTimer > 0) c.pulseTimer = Math.max(0, c.pulseTimer - motionScale);
  c.decisionTimer -= motionScale;

  if (c.decisionTimer <= 0) {
    if (threat) {
      const fx = c.x + (c.x - threat.x);
      const fy = c.y + (c.y - threat.y);
      pulseJellyfish(c, fx, fy, 1.0, tank);
      c.decisionTimer = 16;
    } else if (targetFoodIndex >= 0 && tank.foods[targetFoodIndex]) {
      const tf = tank.foods[targetFoodIndex];
      const aimY = Math.max(bounds.minY, Math.min(bounds.maxY - 1, tf.y - 4.0));
      pulseJellyfish(c, tf.x, aimY, hungerRatio <= 0.28 ? 1.05 : 0.85, tank);
      c.decisionTimer = hungerRatio <= 0.28 ? 18 : 26;
    } else if (targetPrey) {
      const aimY = Math.max(bounds.minY, Math.min(bounds.maxY - 1, targetPrey.y - 3.6));
      pulseJellyfish(c, targetPrey.x, aimY, 1.08, tank);
      c.decisionTimer = 16;
    } else if (courtshipTarget) {
      pulseJellyfish(c, courtshipTarget.x, courtshipTarget.y, 0.62, tank);
      c.decisionTimer = 32 + Math.floor(Math.random() * 14);
    } else {
      if (Math.hypot(c.targetX - c.x, c.targetY - c.y) < 8 || Math.random() < 0.35) {
        c.targetX = bounds.minX + 4 + Math.random() * Math.max(8, bounds.maxX - bounds.minX - 8);
        c.targetY = bounds.minY + 2 + Math.random() * Math.max(4, bounds.maxY - bounds.minY - 5);
        if (tank.isFeatureEnabled('depthLayers') && Math.random() < 0.32) {
          c.targetZ = Math.max(0, Math.min(2, Math.round(c.z) + (Math.random() < 0.5 ? -1 : 1)));
        }
      }
      pulseJellyfish(c, c.targetX, c.targetY, 0.58, tank);
      c.decisionTimer = 36 + Math.floor(Math.random() * 18);
    }
  }

  c.vx += overlap.pushX * 0.04;
  c.vy += overlap.pushY * 0.03;
  c.vx *= 0.945;
  c.vy *= 0.935;
  if (targetFoodIndex < 0 && !targetPrey && c.pulseTimer <= 0) {
    c.vy += 0.008;
  }

  const move = Math.min(1.6, motionScale) * parallax;
  c.x += (c.vx + Math.sin(tickCount * 0.04 + c.phase) * 0.03) * move;
  c.y += (c.vy + Math.sin(tickCount * 0.06 + c.phase) * 0.025) * move;

  if (targetFoodIndex < 0 && !targetPrey) {
    if (c.x < bounds.minX + 3) c.vx += 0.035;
    if (c.x > bounds.maxX - 3) c.vx -= 0.035;
    if (c.y < bounds.minY + 1.5) c.vy += 0.03;
    if (c.y > bounds.maxY - 3) c.vy -= 0.035;
  }
}

function updateCrabMotion(c, sp, bounds, targetFoodIndex, targetCarcass, threat, courtshipTarget, isResting, overlap, parallax, motionScale, tickCount, tank) {
  const floorY = bounds.maxY;
  const depthEnabled = tank.isFeatureEnabled('depthLayers');
  const myLayer = getVisualLayer(c, depthEnabled);

  // Climb slightly when walking across a floor rock on the same layer
  let targetFloorY = floorY;
  for (const d of tank.decor) {
    if (d.kind === 'rock' && getVisualLayer(d, depthEnabled) === myLayer && Math.abs(c.x - (d.x + 3.5)) < 4) {
      targetFloorY = floorY - 1.5;
      break;
    }
  }

  if (isResting) {
    c.vx *= 0.8;
    c.y += (targetFloorY - c.y) * 0.12;
    return;
  }

  let desiredVx = 0;
  if (threat) {
    desiredVx = (c.x >= threat.x ? 1 : -1) * sp.burstSpeed;
  } else if (targetFoodIndex >= 0 && tank.foods[targetFoodIndex]) {
    const tf = tank.foods[targetFoodIndex];
    const dx = tf.x - c.x;
    desiredVx = Math.sign(dx || 1) * sp.burstSpeed * 0.85;
  } else if (targetCarcass) {
    const dx = targetCarcass.x - c.x;
    desiredVx = Math.sign(dx || 1) * sp.burstSpeed * 0.82;
  } else if (courtshipTarget) {
    const dx = courtshipTarget.x - c.x;
    desiredVx = Math.sign(dx || 1) * sp.baseSpeed * 1.1;
  } else {
    c.decisionTimer -= 1;
    if (c.decisionTimer <= 0 || Math.abs(c.targetX - c.x) < 3) {
      c.targetX = bounds.minX + 3 + Math.random() * Math.max(6, bounds.maxX - bounds.minX - 6);
      if (depthEnabled && Math.random() < 0.35) {
        c.targetZ = Math.max(0, Math.min(2, Math.round(c.z) + (Math.random() < 0.5 ? -1 : 1)));
      }
      c.decisionTimer = 55 + Math.floor(Math.random() * 75);
    }
    desiredVx = Math.sign(c.targetX - c.x || 1) * sp.baseSpeed;
  }

  desiredVx += overlap.pushX * sp.baseSpeed * 1.1;
  c.vx += (desiredVx - c.vx) * 0.14;
  c.x += c.vx * Math.min(1.7, motionScale) * parallax;
  c.y += (targetFloorY - c.y) * 0.14 + Math.sin(tickCount * 0.25 + c.phase) * 0.02;

  if (c.x <= bounds.minX) {
    c.x = bounds.minX;
    c.vx = Math.abs(c.vx) + 0.06;
  } else if (c.x >= bounds.maxX) {
    c.x = bounds.maxX;
    c.vx = -Math.abs(c.vx) - 0.06;
  }
  if (Math.abs(c.vx) > 0.02) c.dir = c.vx >= 0 ? 1 : -1;
}

function updateFishMotion(c, sp, bounds, ctx, motionScale, tickCount, tank) {
  const { targetFoodIndex, targetCarcass, targetPrey, threat, playTarget, playBubbleIndex, curiousTarget, courtshipTarget, isResting, trait, overlap, parallax } = ctx;
  const depthEnabled = tank.isFeatureEnabled('depthLayers');
  const minDepth = Math.max(bounds.minY, tank.rows * sp.depthRange[0]);
  const maxDepth = Math.min(bounds.maxY, tank.rows * sp.depthRange[1]);
  const speedBias = trait === 'Chill' ? 0.84 : trait === 'Playful' ? 1.08 : 1.0;

  let desiredVx = 0;
  let desiredVy = 0;
  let maxSpeed = sp.baseSpeed * speedBias;

  if (threat) {
    const dx = c.x - threat.x;
    const dy = c.y - threat.y;
    const dist = Math.hypot(dx, dy) || 1;
    maxSpeed = sp.burstSpeed * 1.15;
    desiredVx = (dx / dist) * maxSpeed;
    desiredVy = (dy / dist) * maxSpeed * 0.65;
    if (c.x < bounds.minX + 5 && desiredVx < 0) desiredVx = maxSpeed * 0.8;
    if (c.x > bounds.maxX - 5 && desiredVx > 0) desiredVx = -maxSpeed * 0.8;
    if (Math.random() < 0.14) tank.spawnBubble(c.x, c.y, c.z);
  } else if (targetFoodIndex >= 0 && tank.foods[targetFoodIndex]) {
    const tf = tank.foods[targetFoodIndex];
    const dx = tf.x - c.x;
    const dy = tf.y - c.y;
    const dist = Math.hypot(dx, dy) || 1;
    maxSpeed = sp.burstSpeed * 0.92;
    desiredVx = (dx / dist) * maxSpeed;
    desiredVy = (dy / dist) * maxSpeed * 0.7;
  } else if (targetCarcass) {
    const dx = targetCarcass.x - c.x;
    const dy = targetCarcass.y - c.y;
    const dist = Math.hypot(dx, dy) || 1;
    maxSpeed = sp.burstSpeed * 0.85;
    desiredVx = (dx / dist) * maxSpeed;
    desiredVy = (dy / dist) * maxSpeed * 0.7;
  } else if (targetPrey) {
    const dx = targetPrey.x - c.x;
    const dy = targetPrey.y - c.y;
    const dist = Math.hypot(dx, dy) || 1;
    maxSpeed = sp.burstSpeed;
    desiredVx = (dx / dist) * maxSpeed;
    desiredVy = (dy / dist) * maxSpeed * 0.72;
  } else if (isResting) {
    // Cozy rest near bottom rock or swaying seaweed
    const restY = sp.swimmingStyle === 'seahorse' ? Math.min(maxDepth, tank.rows - 4.5) : tank.rows - 2.3;
    desiredVx = 0;
    desiredVy = (restY - c.y) * 0.08;
    c.vx *= 0.86;
  } else if (playTarget) {
    // Playful orbiting/figure-eight dart around partner
    const angle = tickCount * 0.18 + c.phase;
    const ox = playTarget.x + Math.cos(angle) * 5.5;
    const oy = playTarget.y + Math.sin(angle * 1.5) * 2.5;
    const dx = ox - c.x;
    const dy = oy - c.y;
    const dist = Math.hypot(dx, dy) || 1;
    maxSpeed = sp.burstSpeed * 0.82;
    desiredVx = (dx / dist) * maxSpeed;
    desiredVy = (dy / dist) * maxSpeed * 0.65;
  } else if (playBubbleIndex >= 0 && tank.bubbles[playBubbleIndex]) {
    const b = tank.bubbles[playBubbleIndex];
    const dx = b.x - c.x;
    const dy = b.y - c.y;
    const dist = Math.hypot(dx, dy) || 1;
    maxSpeed = sp.burstSpeed * 0.78;
    desiredVx = (dx / dist) * maxSpeed;
    desiredVy = (dy / dist) * maxSpeed * 0.75;
  } else if (curiousTarget) {
    const dx = curiousTarget.x - c.x;
    const dy = curiousTarget.y - c.y;
    const dist = Math.hypot(dx, dy) || 1;
    desiredVx = (dx / dist) * sp.baseSpeed * 0.9;
    desiredVy = (dy / dist) * sp.baseSpeed * 0.5;
  } else if (courtshipTarget) {
    const dx = courtshipTarget.x - c.x;
    const dy = courtshipTarget.y - c.y;
    const dist = Math.hypot(dx, dy) || 1;
    desiredVx = (dx / dist) * sp.baseSpeed * 0.95;
    desiredVy = (dy / dist) * sp.baseSpeed * 0.6;
  } else {
    // Waypoint cruising (with species-flavored patterns)
    c.decisionTimer -= 1;
    if (c.decisionTimer <= 0 || Math.hypot(c.targetX - c.x, c.targetY - c.y) < 5) {
      if (sp.swimmingStyle === 'seahorse' && tank.seaweeds.length > 0 && Math.random() < 0.75) {
        // Seahorses love hovering beside swaying seaweed stalks
        const weed = tank.seaweeds[Math.floor(Math.random() * tank.seaweeds.length)];
        c.targetX = Math.max(bounds.minX + 1, Math.min(bounds.maxX - 1, weed.x + (Math.random() < 0.5 ? -2 : 2)));
        c.targetY = Math.max(minDepth, tank.rows - 2.5 - Math.random() * Math.max(2, weed.height));
        if (depthEnabled) c.targetZ = weed.z ?? 0;
        c.decisionTimer = 70 + Math.floor(Math.random() * 80);
      } else if (sp.swimmingStyle === 'manta') {
        // Manta rays make long serene cross-tank glides
        const goRight = c.x < tank.cols * 0.5;
        c.targetX = goRight
          ? bounds.maxX - 4 - Math.random() * 12
          : bounds.minX + 4 + Math.random() * 12;
        c.targetY = minDepth + Math.random() * Math.max(2, maxDepth - minDepth);
        if (depthEnabled && Math.random() < 0.45) {
          c.targetZ = Math.max(0, Math.min(2, Math.round(c.z) + (Math.random() < 0.5 ? -1 : 1)));
        }
        c.decisionTimer = 95 + Math.floor(Math.random() * 80);
      } else {
        c.targetX = bounds.minX + 3 + Math.random() * Math.max(6, bounds.maxX - bounds.minX - 6);
        c.targetY = minDepth + Math.random() * Math.max(2, maxDepth - minDepth);
        if (depthEnabled && Math.random() < 0.34) {
          c.targetZ = Math.max(0, Math.min(2, Math.round(c.z) + (Math.random() < 0.5 ? -1 : 1)));
        }
        c.decisionTimer = 45 + Math.floor(Math.random() * 65);
      }
    }

    const dx = c.targetX - c.x;
    const dy = c.targetY - c.y;
    const dist = Math.hypot(dx, dy) || 1;
    desiredVx = (dx / dist) * maxSpeed;
    desiredVy = (dy / dist) * maxSpeed * (sp.swimmingStyle === 'manta' ? 0.28 : 0.48);

    // Gentle schooling for guppies
    if (sp.swimmingStyle === 'school') {
      let avgX = 0;
      let avgY = 0;
      let avgZ = 0;
      let sepX = 0;
      let sepY = 0;
      let neighbors = 0;
      for (let i = 0; i < tank.creatures.length; i++) {
        const o = tank.creatures[i];
        if (!o.alive || o.id === c.id || o.speciesId !== c.speciesId) continue;
        const ox = o.x - c.x;
        const oy = o.y - c.y;
        const od = Math.hypot(ox, oy);
        if (od > 0 && od < 16) {
          avgX += o.x;
          avgY += o.y;
          avgZ += o.z ?? 0;
          neighbors++;
          if (od < 4.5 && (!depthEnabled || Math.abs((o.z ?? 0) - c.z) < 0.65)) {
            sepX -= ox / od;
            sepY -= oy / od;
          }
        }
      }
      if (neighbors > 0) {
        const cohX = avgX / neighbors - c.x;
        const cohY = avgY / neighbors - c.y;
        desiredVx += cohX * 0.015 + sepX * 0.09;
        desiredVy += cohY * 0.01 + sepY * 0.06;
        if (depthEnabled && Math.random() < 0.04) {
          c.targetZ = Math.round(avgZ / neighbors);
        }
      }
    }
  }

  // Respectful space: smaller fish smoothly part ways around calm giants (tier >= 3) on the same depth plane
  if (!threat && !isResting && tank.isFeatureEnabled('predatorRespect')) {
    const myTier = getSizeTier(c);
    const berth = trait === 'Shy' ? 14 : 10.5;
    for (let i = 0; i < tank.creatures.length; i++) {
      const giant = tank.creatures[i];
      if (!giant.alive || giant.id === c.id) continue;
      if (depthEnabled && Math.abs((giant.z ?? 0) - c.z) >= 0.75) continue;
      const gTier = getSizeTier(giant);
      if (gTier < 3 || gTier <= myTier) continue;
      const gx = c.x - giant.x;
      const gy = c.y - giant.y;
      const gd = Math.hypot(gx, gy);
      if (gd > 0 && gd < berth) {
        const push = ((berth - gd) / berth) * 0.24;
        desiredVx += (gx / gd) * push;
        desiredVy += (gy / gd) * push * 0.7;
      }
    }
  }

  // Same-layer soft overlap separation
  if (!isResting && (overlap.pushX !== 0 || overlap.pushY !== 0)) {
    desiredVx += overlap.pushX * sp.baseSpeed * 1.15;
    desiredVy += overlap.pushY * sp.baseSpeed * 0.85;
    c.vx += overlap.pushX * 0.045;
    c.vy += overlap.pushY * 0.035;
  }

  // Cursor interaction: curious/playful fish gently follow, shy fish dodge
  if (!threat && !targetPrey && targetFoodIndex < 0 && !isResting && tank.isFeatureEnabled('cursorInteraction')) {
    if (tank.isCursorActive()) {
      const dx = tank.cursorX - c.x;
      const dy = tank.cursorY - c.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 3 && dist < 17) {
        if (trait === 'Shy') {
          desiredVx -= (dx / dist) * sp.baseSpeed * 0.9;
          desiredVy -= (dy / dist) * sp.baseSpeed * 0.6;
        } else if (trait === 'Curious' || trait === 'Playful' || sp.isCurious || c.speciesId === 'guppy') {
          desiredVx += (dx / dist) * sp.baseSpeed * 0.55;
          desiredVy += (dy / dist) * sp.baseSpeed * 0.4;
        }
      }
    }
  }

  // Smooth steering
  const steer = threat || targetPrey ? 0.16 : playTarget ? 0.12 : sp.swimmingStyle === 'manta' ? 0.045 : 0.08;
  c.vx += (desiredVx - c.vx) * steer;
  c.vy += (desiredVy - c.vy) * steer;

  // Clamp velocity
  const speedNow = Math.hypot(c.vx, c.vy);
  if (speedNow > maxSpeed) {
    c.vx = (c.vx / speedNow) * maxSpeed;
    c.vy = (c.vy / speedNow) * maxSpeed;
  }

  const moveStep = Math.min(1.85, motionScale) * parallax;
  const bobAmp = sp.swimmingStyle === 'seahorse' ? 0.075 : sp.swimmingStyle === 'manta' ? 0.045 : 0.035;
  c.x += c.vx * moveStep;
  c.y += (c.vy + Math.sin(tickCount * 0.09 + c.phase) * bobAmp) * moveStep;

  // Soft bottom preference for catfish while cruising
  if (sp.swimmingStyle === 'bottom' && c.state === 'cruising' && c.y < minDepth) {
    c.vy += 0.02;
  }

  // Bounce cleanly at walls
  if (c.x <= bounds.minX) {
    c.x = bounds.minX;
    c.vx = Math.abs(c.vx) + 0.08;
  } else if (c.x >= bounds.maxX) {
    c.x = bounds.maxX;
    c.vx = -Math.abs(c.vx) - 0.08;
  }

  if (Math.abs(c.vx) > 0.03) {
    c.dir = c.vx >= 0 ? 1 : -1;
  }
}
