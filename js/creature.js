import { CONFIG, CREATURE_NAMES, STAGE_NAMES } from './config.js';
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

export function rollNextStageSec(speciesId, stage) {
  const sp = SPECIES[speciesId];
  const st = sp.stages[stage];
  if (!st || !Number.isFinite(st.growthBaseSec)) return Infinity;
  const jitter = 1 + (Math.random() * 2 - 1) * CONFIG.GROWTH_JITTER;
  return Math.max(60, Math.round(st.growthBaseSec * jitter));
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

export function createCreature(speciesId, tank, opts = {}) {
  const sp = SPECIES[speciesId] || SPECIES.guppy;
  const stage = Math.max(0, Math.min(sp.stages.length - 1, opts.stage ?? 0));
  const stageDef = sp.stages[stage];
  const existingNames = new Set((tank.creatures || []).map((c) => c.name));

  const minY = Math.max(3, Math.floor(tank.rows * sp.depthRange[0]));
  const maxY = Math.min(tank.rows - 3, Math.floor(tank.rows * sp.depthRange[1]));
  const x = opts.x ?? (10 + Math.random() * Math.max(10, tank.cols - 20));
  const y = opts.y ?? (minY + Math.random() * Math.max(2, maxY - minY));
  const initialHunger = opts.hunger ?? stageDef.maxHunger * (0.62 + Math.random() * 0.22);

  return {
    id: opts.id || `cr_${Date.now().toString(36)}_${nextCreatureSeq++}`,
    name: opts.name || pickName(sp.id, existingNames),
    speciesId: sp.id,
    stage,
    x,
    y,
    vx: 0,
    vy: 0,
    dir: Math.random() < 0.5 ? -1 : 1,
    hunger: Math.max(0, Math.min(stageDef.maxHunger, initialHunger)),
    ageSec: opts.ageSec ?? 0,
    stageAgeSec: opts.stageAgeSec ?? 0,
    nextStageSec: opts.nextStageSec ?? rollNextStageSec(sp.id, stage),
    alive: opts.alive ?? true,
    pulseTimer: 0,
    decisionTimer: Math.floor(Math.random() * 24),
    targetX: x,
    targetY: y,
    phase: Math.random() * Math.PI * 2,
    state: 'cruising',
    wasHunting: false,
    eatenCount: opts.eatenCount ?? 0,
    causeOfDeath: opts.causeOfDeath ?? null,
  };
}

function getBoundsForCreature(c, tank) {
  const st = getStageDef(c);
  const padX = Math.max(4, st.halfW + 1);
  const minY = c.speciesId === 'jellyfish' ? Math.max(4.5, st.halfH) : Math.max(2.5, st.halfH + 1);
  const maxY = c.speciesId === 'jellyfish'
    ? Math.max(minY + 1, tank.rows - (c.stage === 0 ? 4.5 : 5.5))
    : Math.max(minY + 1, tank.rows - 2.3);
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
  // Catfish prefers algae wafers anywhere or other foods once they sink to the lower tank
  if (c.speciesId === 'catfish' && food.type !== 'algae') {
    return food.settled || food.y >= tank.rows * 0.65;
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
  tank.spawnBubble(c.x - 4 + Math.random() * 8, c.y + 2);
  if (Math.random() < 0.7) {
    tank.spawnBubble(c.x - 3 + Math.random() * 6, c.y + 3);
  }
}

export function updateCreatureBiology(c, dt, tank) {
  if (!c.alive || dt <= 0) return;

  const sp = SPECIES[c.speciesId];
  const st = getStageDef(c);

  c.ageSec += dt;

  // Hunger decay (normalized so metabolism 1.0 drains 100% in BASE_HUNGER_DRAIN_SECONDS)
  const drainPerSec = (st.maxHunger / CONFIG.BASE_HUNGER_DRAIN_SECONDS) * sp.metabolism;
  c.hunger = Math.max(0, c.hunger - drainPerSec * dt);

  if (c.hunger <= 0) {
    c.alive = false;
    c.state = 'dead';
    c.causeOfDeath = 'starvation';
    c.pulseTimer = 0;
    tank.logEvent(`${c.name} (${sp.name}) starved to death.`, 'danger');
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
      c.hunger = Math.min(newStage.maxHunger, hungerRatio * newStage.maxHunger + 2);
      c.nextStageSec = rollNextStageSec(c.speciesId, c.stage);

      for (let b = 0; b < 5; b++) {
        tank.spawnBubble(
          c.x + (Math.random() - 0.5) * 6,
          c.y + (Math.random() - 0.5) * 3,
        );
      }
      tank.logEvent(
        `${c.name} (${sp.name}) grew into an ${STAGE_NAMES[c.stage]} (Tier ${newStage.sizeTier})!`,
        'good',
      );
    }
  }
}

export function updateCreatureMotionAndAI(c, motionScale, tickCount, tank) {
  const sp = SPECIES[c.speciesId];
  const st = getStageDef(c);
  const bounds = getBoundsForCreature(c, tank);

  // Dead floating behavior
  if (!c.alive) {
    c.state = 'dead';
    c.vx *= 0.92;
    c.vy *= 0.92;
    const floatTarget = c.speciesId === 'jellyfish' ? 5 : 3;
    c.y += (floatTarget - c.y) * 0.035;
    c.x += Math.sin(tickCount * 0.035 + c.phase) * 0.05;
    c.pulseTimer = 0;
    c.x = Math.max(bounds.minX, Math.min(bounds.maxX, c.x));
    c.y = Math.max(bounds.minY, Math.min(bounds.maxY, c.y));
    return;
  }

  const myTier = st.sizeTier;
  const hungerRatio = c.hunger / st.maxHunger;

  // 1. Check if a larger hunting predator is threatening us -> FLEE!
  let threat = null;
  let threatDist = CONFIG.PREY_FLEE_RADIUS;
  for (let i = 0; i < tank.creatures.length; i++) {
    const other = tank.creatures[i];
    if (!other.alive || other.id === c.id) continue;
    if (other.state !== 'hunting') continue;
    if (getSizeTier(other) <= myTier) continue;
    const d = Math.hypot(other.x - c.x, other.y - c.y);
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
    if (hungerRatio <= 0.94) {
      const aimY = c.speciesId === 'jellyfish' ? c.y + 3.5 : c.y;
      const d = Math.hypot(f.x - c.x, f.y - aimY);
      if (d < nearestFoodDist) {
        nearestFoodDist = d;
        targetFoodIndex = i;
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
    let bestPreyDist = Infinity;
    for (let i = 0; i < tank.creatures.length; i++) {
      const other = tank.creatures[i];
      if (!other.alive || other.id === c.id) continue;
      if (getSizeTier(other) >= myTier) continue;
      const d = Math.hypot(other.x - c.x, other.y - c.y);
      if (d < bestPreyDist) {
        bestPreyDist = d;
        targetPrey = other;
      }
    }
  }

  // Determine AI state
  if (threat) {
    c.state = 'fleeing';
  } else if (targetFoodIndex >= 0) {
    c.state = 'foraging';
  } else if (targetPrey) {
    c.state = 'hunting';
    if (!c.wasHunting) {
      c.wasHunting = true;
      tank.logEvent(`${c.name} (${sp.name}) is starving and started hunting smaller fish!`, 'warn');
    }
  } else {
    c.state = 'cruising';
    if (hungerRatio > sp.desperationThreshold + 0.08) {
      c.wasHunting = false;
    }
  }

  // Eat food collision check
  if (targetFoodIndex >= 0 && tank.foods[targetFoodIndex]) {
    const tf = tank.foods[targetFoodIndex];
    const caught =
      c.speciesId === 'jellyfish'
        ? (Math.abs(tf.x - c.x) < st.halfW * 0.85 && tf.y >= c.y + 0.4 && tf.y <= c.y + st.halfH + 2.5) ||
          Math.hypot((tf.x - c.x) * 0.72, tf.y - (c.y - 0.4)) < Math.max(3.5, st.halfW * 0.5)
        : Math.hypot((tf.x - c.x) * 0.75, tf.y - c.y) < Math.max(2.6, st.halfW * 0.72);

    if (caught) {
      const eaten = tank.foods.splice(targetFoodIndex, 1)[0];
      const foodDef = FOOD_TYPES[eaten.type];
      c.hunger = Math.min(st.maxHunger, c.hunger + (foodDef ? foodDef.nutrition : 2));
      c.eatenCount += 1;
      c.wasHunting = false;
      tank.spawnBubble(eaten.x, eaten.y);
      tank.spawnBubble(eaten.x + 0.8, eaten.y - 0.6);
      targetFoodIndex = -1;
    }
  }

  // Catch prey collision check (desperation predation)
  if (c.state === 'hunting' && targetPrey && targetPrey.alive) {
    const catchDist = Math.max(3.2, st.halfW * 0.75);
    const caught =
      c.speciesId === 'jellyfish'
        ? (Math.abs(targetPrey.x - c.x) < st.halfW * 0.85 && targetPrey.y >= c.y && targetPrey.y <= c.y + st.halfH + 2.2) ||
          Math.hypot((targetPrey.x - c.x) * 0.75, targetPrey.y - c.y) < catchDist
        : Math.hypot((targetPrey.x - c.x) * 0.72, targetPrey.y - c.y) < catchDist;

    if (caught) {
      const preyTier = getSizeTier(targetPrey);
      const preySp = SPECIES[targetPrey.speciesId];
      const nutrition = preyTier * 5.5 + 4.5;
      c.hunger = Math.min(st.maxHunger, c.hunger + nutrition);
      c.eatenCount += 1;
      c.wasHunting = false;
      c.state = 'cruising';

      for (let b = 0; b < 6; b++) {
        tank.spawnBubble(
          targetPrey.x + (Math.random() - 0.5) * 4,
          targetPrey.y + (Math.random() - 0.5) * 2,
        );
      }
      tank.logEvent(
        `${c.name} (${sp.name}) ate ${targetPrey.name} (${preySp.name}) out of starvation!`,
        'danger',
      );
      tank.removeCreatureById(targetPrey.id);
      targetPrey = null;
    }
  }

  // Movement physics by swimming style
  if (sp.swimmingStyle === 'jellyfish') {
    updateJellyfishMotion(c, sp, bounds, targetFoodIndex, targetPrey, threat, motionScale, tickCount, tank);
  } else {
    updateFishMotion(c, sp, bounds, targetFoodIndex, targetPrey, threat, motionScale, tickCount, tank);
  }

  c.x = Math.max(bounds.minX, Math.min(bounds.maxX, c.x));
  c.y = Math.max(bounds.minY, Math.min(bounds.maxY, c.y));
}

function updateJellyfishMotion(c, sp, bounds, targetFoodIndex, targetPrey, threat, motionScale, tickCount, tank) {
  const st = getStageDef(c);
  const hungerRatio = c.hunger / st.maxHunger;
  if (c.pulseTimer > 0) c.pulseTimer -= 1;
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
    } else {
      if (Math.hypot(c.targetX - c.x, c.targetY - c.y) < 8 || Math.random() < 0.35) {
        c.targetX = bounds.minX + 4 + Math.random() * Math.max(8, bounds.maxX - bounds.minX - 8);
        c.targetY = bounds.minY + 2 + Math.random() * Math.max(4, bounds.maxY - bounds.minY - 5);
      }
      pulseJellyfish(c, c.targetX, c.targetY, 0.58, tank);
      c.decisionTimer = 36 + Math.floor(Math.random() * 18);
    }
  }

  c.vx *= 0.945;
  c.vy *= 0.935;
  if (targetFoodIndex < 0 && !targetPrey && c.pulseTimer <= 0) {
    c.vy += 0.008;
  }

  c.x += (c.vx + Math.sin(tickCount * 0.04 + c.phase) * 0.03) * Math.min(1.6, motionScale);
  c.y += (c.vy + Math.sin(tickCount * 0.06 + c.phase) * 0.025) * Math.min(1.6, motionScale);

  if (targetFoodIndex < 0 && !targetPrey) {
    if (c.x < bounds.minX + 3) c.vx += 0.035;
    if (c.x > bounds.maxX - 3) c.vx -= 0.035;
    if (c.y < bounds.minY + 1.5) c.vy += 0.03;
    if (c.y > bounds.maxY - 3) c.vy -= 0.035;
  }
}

function updateFishMotion(c, sp, bounds, targetFoodIndex, targetPrey, threat, motionScale, tickCount, tank) {
  const minDepth = Math.max(bounds.minY, tank.rows * sp.depthRange[0]);
  const maxDepth = Math.min(bounds.maxY, tank.rows * sp.depthRange[1]);

  let desiredVx = 0;
  let desiredVy = 0;
  let maxSpeed = sp.baseSpeed;

  if (threat) {
    // Burst away from predator
    const dx = c.x - threat.x;
    const dy = c.y - threat.y;
    const dist = Math.hypot(dx, dy) || 1;
    maxSpeed = sp.burstSpeed * 1.15;
    desiredVx = (dx / dist) * maxSpeed;
    desiredVy = (dy / dist) * maxSpeed * 0.65;
    // Bounce away from corners if cornered
    if (c.x < bounds.minX + 5 && desiredVx < 0) desiredVx = maxSpeed * 0.8;
    if (c.x > bounds.maxX - 5 && desiredVx > 0) desiredVx = -maxSpeed * 0.8;
    if (Math.random() < 0.14) tank.spawnBubble(c.x, c.y);
  } else if (targetFoodIndex >= 0 && tank.foods[targetFoodIndex]) {
    const tf = tank.foods[targetFoodIndex];
    const dx = tf.x - c.x;
    const dy = tf.y - c.y;
    const dist = Math.hypot(dx, dy) || 1;
    maxSpeed = sp.burstSpeed * 0.92;
    desiredVx = (dx / dist) * maxSpeed;
    desiredVy = (dy / dist) * maxSpeed * 0.7;
  } else if (targetPrey) {
    const dx = targetPrey.x - c.x;
    const dy = targetPrey.y - c.y;
    const dist = Math.hypot(dx, dy) || 1;
    maxSpeed = sp.burstSpeed;
    desiredVx = (dx / dist) * maxSpeed;
    desiredVy = (dy / dist) * maxSpeed * 0.72;
  } else {
    // Waypoint cruising
    c.decisionTimer -= 1;
    if (c.decisionTimer <= 0 || Math.hypot(c.targetX - c.x, c.targetY - c.y) < 5) {
      c.targetX = bounds.minX + 3 + Math.random() * Math.max(6, bounds.maxX - bounds.minX - 6);
      c.targetY = minDepth + Math.random() * Math.max(2, maxDepth - minDepth);
      c.decisionTimer = 45 + Math.floor(Math.random() * 65);
    }

    const dx = c.targetX - c.x;
    const dy = c.targetY - c.y;
    const dist = Math.hypot(dx, dy) || 1;
    desiredVx = (dx / dist) * sp.baseSpeed;
    desiredVy = (dy / dist) * sp.baseSpeed * 0.48;

    // Gentle schooling for guppies
    if (sp.swimmingStyle === 'school') {
      let avgX = 0;
      let avgY = 0;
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
          neighbors++;
          if (od < 4.5) {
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
      }
    }
  }

  // Smooth steering
  const steer = threat || targetPrey ? 0.16 : 0.08;
  c.vx += (desiredVx - c.vx) * steer;
  c.vy += (desiredVy - c.vy) * steer;

  // Clamp velocity
  const speedNow = Math.hypot(c.vx, c.vy);
  if (speedNow > maxSpeed) {
    c.vx = (c.vx / speedNow) * maxSpeed;
    c.vy = (c.vy / speedNow) * maxSpeed;
  }

  const moveStep = Math.min(1.85, motionScale);
  c.x += c.vx * moveStep;
  c.y += (c.vy + Math.sin(tickCount * 0.09 + c.phase) * 0.035) * moveStep;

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
