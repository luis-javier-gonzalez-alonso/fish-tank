import { CONFIG } from './config.js';

export const FOOD_ORDER = ['flakes', 'minnows', 'algae'];

export const FOOD_TYPES = {
  flakes: {
    id: 'flakes',
    name: 'Flakes',
    shortLabel: '+ Flakes',
    colorClass: 'fl',
    nutrition: 2.2,
    behavior: 'float_drift',
    expires: true,
    lifetimeSec: CONFIG.FLAKE_LIFETIME_SEC,
    symbols: ['*', '~', ','],
  },
  minnows: {
    id: 'minnows',
    name: 'Live Minnows',
    shortLabel: '+ Minnows',
    colorClass: 'f',
    nutrition: 4.5,
    behavior: 'swim_flee',
    expires: false,
  },
  algae: {
    id: 'algae',
    name: 'Algae Wafers',
    shortLabel: '+ Algae',
    colorClass: 'al',
    nutrition: 3.2,
    behavior: 'sink_bottom',
    expires: false,
    symbols: ['@', 'O'],
  },
};

let nextFoodId = 1;

export function getAlgaeLightFactor(theme) {
  if (theme === 'day') return 1.25;
  if (theme === 'twilight') return 0.9;
  return 0.5;
}

export function rollAlgaeSpreadSec() {
  const jitter = 1 + (Math.random() * 2 - 1) * 0.25;
  return Math.max(120, Math.round(CONFIG.ALGAE_SPREAD_BASE_SEC * jitter));
}

export function createFood(typeId, x, y, cols, opts = {}) {
  const def = FOOD_TYPES[typeId] || FOOD_TYPES.flakes;
  return {
    id: `food_${nextFoodId++}`,
    type: def.id,
    x,
    y,
    dir: opts.dir ?? (x > cols / 2 ? -1 : 1),
    speed: def.behavior === 'swim_flee' ? 0.16 + Math.random() * 0.06 : 0,
    phase: Math.random() * Math.PI * 2,
    symbolIndex: Math.floor(Math.random() * (def.symbols ? def.symbols.length : 1)),
    ageSec: opts.ageSec ?? 0,
    settled: Boolean(opts.settled),
    spreadAgeSec: opts.spreadAgeSec ?? 0,
    nextSpreadSec: opts.nextSpreadSec ?? (def.id === 'algae' ? rollAlgaeSpreadSec() : Infinity),
    entering: Boolean(opts.entering),
    entryTargetX: opts.entryTargetX ?? x,
    entryTargetY: opts.entryTargetY ?? y,
  };
}

export function tryReproduceAlgae(parent, tank) {
  const { foods, cols, rows } = tank;
  const maxFoods = tank.maxFoods ?? CONFIG.MAX_FOODS;
  const maxAlgae = tank.maxAlgae ?? CONFIG.MAX_ALGAE;
  if (foods.length >= maxFoods) return null;

  let algaeCount = 0;
  for (let i = 0; i < foods.length; i++) {
    if (foods[i].type === 'algae') algaeCount++;
  }
  if (algaeCount >= maxAlgae) return null;

  // Pick a nearby floor spot around the parent algae without stacking directly on another patch
  for (let attempt = 0; attempt < 6; attempt++) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const dist = 1.8 + Math.random() * 3.0;
    const nx = Math.max(2.5, Math.min(cols - 3.5, parent.x + side * dist));
    const ny = rows - 2.1;

    const crowded = foods.some(
      (o) => o.type === 'algae' && Math.hypot(o.x - nx, o.y - ny) < 1.35,
    );
    if (!crowded) {
      const child = createFood('algae', nx, ny, cols, { settled: true });
      foods.push(child);
      if (Math.random() < 0.65) {
        tank.spawnBubble(nx, ny - 0.5);
      }
      return child;
    }
  }
  return null;
}

export function updateFoods(tank, dt, visualTick, moveScale = 1) {
  const { foods, creatures, cols, rows } = tank;
  const aliveCreatures = creatures.filter((c) => c.alive);

  for (let i = foods.length - 1; i >= 0; i--) {
    const f = foods[i];
    const def = FOOD_TYPES[f.type];
    if (!def) {
      foods.splice(i, 1);
      continue;
    }

    if (dt > 0) {
      f.ageSec += dt;
      const lifetime = def.lifetimeSec ?? CONFIG.FLAKE_LIFETIME_SEC;
      if (def.expires && f.ageSec >= lifetime) {
        foods.splice(i, 1);
        continue;
      }
    }

    if (def.behavior === 'float_drift') {
      const sinkRate = f.y < rows - 2.3 ? 0.032 * moveScale : 0;
      f.y = Math.min(rows - 2.2, f.y + sinkRate);
      if (f.y < rows - 2.4) {
        f.x += Math.sin(visualTick * 0.07 + f.phase) * 0.08 * moveScale;
      } else {
        f.settled = true;
      }
      f.x = Math.max(2, Math.min(cols - 3, f.x));
    } else if (def.behavior === 'sink_bottom') {
      if (f.y < rows - 2.1) {
        f.y = Math.min(rows - 2.1, f.y + 0.16 * moveScale);
        f.x += Math.sin(visualTick * 0.09 + f.phase) * 0.025 * moveScale;
      } else {
        f.settled = true;
        // Uneaten settled algae gradually reproduces around itself (photosynthesis scales with daylight)
        if (dt > 0 && tank.isFeatureEnabled('algaeReproduction')) {
          const lightFactor = getAlgaeLightFactor(tank.getResolvedTheme());
          f.spreadAgeSec += dt * lightFactor;
          if (f.spreadAgeSec >= f.nextSpreadSec) {
            f.spreadAgeSec = 0;
            f.nextSpreadSec = rollAlgaeSpreadSec();
            tryReproduceAlgae(f, tank);
          }
        }
      }
      f.x = Math.max(2, Math.min(cols - 3, f.x));
    } else if (def.behavior === 'swim_flee') {
      // Phase 1: Entering from the tank edge toward calculated position
      if (f.entering) {
        const dx = f.entryTargetX - f.x;
        const dy = f.entryTargetY - f.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 1.5) {
          f.entering = false;
        } else {
          const entrySpeed = 0.30 * moveScale;
          f.dir = dx >= 0 ? 1 : -1;
          f.x += (dx / dist) * entrySpeed;
          f.y += (dy / dist) * entrySpeed + Math.sin(visualTick * 0.16 + f.phase) * 0.03 * moveScale;
          f.y = Math.max(2.5, Math.min(rows - 2.3, f.y));
          continue;
        }
      }

      // Phase 2: Normal roaming, separation, and predator avoidance
      let sp = f.speed;
      let nearestPred = null;
      let nearestDist = 13;

      for (let k = 0; k < aliveCreatures.length; k++) {
        const c = aliveCreatures[k];
        const dx = f.x - c.x;
        const dy = f.y - c.y;
        const dist = Math.hypot(dx, dy);
        if (dist < nearestDist) {
          nearestDist = dist;
          nearestPred = c;
        }
      }

      if (nearestPred) {
        const dx = f.x - nearestPred.x;
        const dy = f.y - (nearestPred.y + 1.5);
        let fd = dx >= 0 ? 1 : -1;
        if (f.x < 8 && fd < 0) fd = 1;
        if (f.x > cols - 9 && fd > 0) fd = -1;
        f.dir = fd;
        sp = 0.25;
        let vf = Math.sign(dy || 0.1) * 0.05 * moveScale;
        if (f.y > rows - 4.5 && vf > 0) vf = -0.06 * moveScale;
        if (f.y < 4.5 && vf < 0) vf = 0.05 * moveScale;
        f.y += vf;
      }

      // Separate from other roaming minnows
      for (let j = 0; j < foods.length; j++) {
        if (i === j || foods[j].type !== 'minnows' || foods[j].entering) continue;
        const o = foods[j];
        const sx = f.x - o.x;
        const sy = f.y - o.y;
        const sd = Math.hypot(sx, sy);
        if (sd > 0 && sd < 3.4) {
          f.x += (sx / sd) * 0.08 * moveScale;
          f.y += (sy / sd) * 0.05 * moveScale;
        }
      }

      f.x += f.dir * sp * moveScale;
      f.y += Math.sin(visualTick * 0.12 + f.phase) * 0.045 * moveScale;

      if (f.x <= 4) {
        f.x = 4;
        f.dir = 1;
      }
      if (f.x >= cols - 5) {
        f.x = cols - 5;
        f.dir = -1;
      }
      f.y = Math.max(2.5, Math.min(rows - 2.3, f.y));
    }
  }
}
