import { getVisualLayer } from './config.js';
import { getSizeTier, getVisualStageDef } from './creature.js';

export function buildScenery(cols) {
  const weedCount = Math.max(6, Math.min(18, Math.floor(cols / 11)));
  const seaweeds = [];
  for (let i = 0; i < weedCount; i++) {
    const frac = (i + 0.5) / weedCount;
    const jitter = ((i * 37) % 5) - 2;
    const x = Math.max(3, Math.min(cols - 4, Math.round(frac * cols + jitter)));
    const height = 3 + (i % 4);
    const z = i % 3 === 0 ? 2 : i % 3 === 1 ? 1 : 0;
    seaweeds.push({ x, height, seed: i, z });
  }

  const decorCount = Math.max(3, Math.min(9, Math.floor(cols / 22)));
  const decor = [];
  for (let i = 0; i < decorCount; i++) {
    const frac = (i + 0.35) / decorCount;
    const x = Math.max(5, Math.min(cols - 8, Math.round(frac * cols)));
    const kind = i % 2 === 0 ? 'rock' : 'coral';
    // Keep the first rock (air-stone bubbler) in the foreground layer so the bubble stream plays up front
    const z = i === 0 ? 0 : i % 3 === 0 ? 2 : i % 3 === 1 ? 1 : 0;
    decor.push({ x, kind, z });
  }

  return { seaweeds, decor };
}

export function getEffectiveHourFromSec(timeOfDaySec) {
  return (((timeOfDaySec / 3600) % 24) + 24) % 24;
}

export function getResolvedThemeFromSec(timeOfDaySec) {
  const hour = getEffectiveHourFromSec(timeOfDaySec);
  if (hour >= 7.5 && hour < 17.5) return 'day';
  if ((hour >= 6 && hour < 7.5) || (hour >= 17.5 && hour < 19.5)) return 'twilight';
  return 'night';
}

export function getNextCycleTargetFromSec(timeOfDaySec) {
  const theme = getResolvedThemeFromSec(timeOfDaySec);
  const hour = getEffectiveHourFromSec(timeOfDaySec);
  if (theme === 'day') return { theme: 'night', label: 'Night', targetHour: 22 };
  if (theme === 'night') return { theme: 'day', label: 'Day', targetHour: 11 };
  if (hour < 12) return { theme: 'day', label: 'Day', targetHour: 11 };
  return { theme: 'night', label: 'Night', targetHour: 22 };
}

export function hitTestCreatures(creatures, gx, gy, depthEnabled = false) {
  const sorted = [...creatures].sort((a, b) => {
    const la = getVisualLayer(a, depthEnabled);
    const lb = getVisualLayer(b, depthEnabled);
    if (la !== lb) return la - lb;
    return getSizeTier(a) - getSizeTier(b);
  });
  for (const c of sorted) {
    const layer = getVisualLayer(c, depthEnabled);
    const st = getVisualStageDef(c, layer);
    const rx = Math.max(2.5, st.halfW + 1);
    const ry = Math.max(1.8, st.halfH + 1);
    if (Math.abs(gx - c.x) <= rx && Math.abs(gy - c.y) <= ry) {
      return c;
    }
  }
  return null;
}
