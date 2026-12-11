import { CONFIG } from './config.js';

export const FOOD_TYPES = {
  flakes: {
    id: 'flakes',
    name: 'Flakes',
    colorClass: 'fl',
    nutrition: 2.2,
    behavior: 'float_drift',
    symbols: ['*', '~', ','],
  },
  pellets: {
    id: 'pellets',
    name: 'Meat Pellets',
    colorClass: 'pl',
    nutrition: 3.5,
    behavior: 'sink_medium',
    symbols: ['o', '§'],
  },
  minnows: {
    id: 'minnows',
    name: 'Live Minnows',
    colorClass: 'f',
    nutrition: 4.0,
    behavior: 'swim_flee',
  },
  algae: {
    id: 'algae',
    name: 'Algae Wafers',
    colorClass: 'al',
    nutrition: 3.2,
    behavior: 'sink_bottom',
    symbols: ['@', 'O'],
  },
};

let nextFoodId = 1;

export function createFood(typeId, x, y, cols) {
  const def = FOOD_TYPES[typeId] || FOOD_TYPES.flakes;
  return {
    id: `food_${nextFoodId++}`,
    type: def.id,
    x,
    y,
    dir: x > cols / 2 ? -1 : 1,
    speed: def.behavior === 'swim_flee' ? 0.16 + Math.random() * 0.06 : 0,
    phase: Math.random() * Math.PI * 2,
    symbolIndex: Math.floor(Math.random() * (def.symbols ? def.symbols.length : 1)),
    ageSec: 0,
    settled: false,
  };
}

export function updateFoods(tank, dt, tickCount) {
  const { foods, creatures, cols, rows } = tank;
  const aliveCreatures = creatures.filter((c) => c.alive);

  for (let i = foods.length - 1; i >= 0; i--) {
    const f = foods[i];
    const def = FOOD_TYPES[f.type];
    if (!def) {
      foods.splice(i, 1);
      continue;
    }

    f.ageSec += dt;
    if (f.ageSec >= CONFIG.FOOD_LIFETIME_SEC) {
      foods.splice(i, 1);
      continue;
    }

    if (def.behavior === 'float_drift') {
      // Drifts slowly downward with gentle current sway
      const sinkRate = f.y < rows - 2.3 ? 0.032 : 0;
      f.y = Math.min(rows - 2.2, f.y + sinkRate);
      if (f.y < rows - 2.4) {
        f.x += Math.sin(tickCount * 0.07 + f.phase) * 0.08;
      } else {
        f.settled = true;
      }
      f.x = Math.max(2, Math.min(cols - 3, f.x));
    } else if (def.behavior === 'sink_medium') {
      if (f.y < rows - 2.2) {
        f.y = Math.min(rows - 2.2, f.y + 0.095);
        f.x += Math.sin(tickCount * 0.12 + f.phase) * 0.05;
      } else {
        f.settled = true;
      }
      f.x = Math.max(2, Math.min(cols - 3, f.x));
    } else if (def.behavior === 'sink_bottom') {
      if (f.y < rows - 2.1) {
        f.y = Math.min(rows - 2.1, f.y + 0.16);
        f.x += Math.sin(tickCount * 0.09 + f.phase) * 0.025;
      } else {
        f.settled = true;
      }
      f.x = Math.max(2, Math.min(cols - 3, f.x));
    } else if (def.behavior === 'swim_flee') {
      // Upgraded POC minnow swimming + fleeing behavior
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
        let vf = Math.sign(dy || 0.1) * 0.05;
        if (f.y > rows - 4.5 && vf > 0) vf = -0.06;
        if (f.y < 4.5 && vf < 0) vf = 0.05;
        f.y += vf;
      }

      // Separate from other swimming minnows
      for (let j = 0; j < foods.length; j++) {
        if (i === j || foods[j].type !== 'minnows') continue;
        const o = foods[j];
        const sx = f.x - o.x;
        const sy = f.y - o.y;
        const sd = Math.hypot(sx, sy);
        if (sd > 0 && sd < 3.4) {
          f.x += (sx / sd) * 0.08;
          f.y += (sy / sd) * 0.05;
        }
      }

      f.x += f.dir * sp;
      f.y += Math.sin(tickCount * 0.12 + f.phase) * 0.045;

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
