import { CONFIG, DEFAULT_FEATURES, PERSONAL_FEATURE_KEYS } from './config.js';

export function saveTank(tank) {
  try {
    localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(tank.toJSON()));
  } catch {
    // Ignore quota or private-mode errors
  }
}

export function loadTank(tank) {
  try {
    const raw = localStorage.getItem(CONFIG.STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return tank.loadFromJSON(parsed);
  } catch {
    return false;
  }
}

export function peekLocalSummary() {
  try {
    const raw = localStorage.getItem(CONFIG.STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.creatures)) return null;
    const alive = parsed.creatures.filter((c) => c && c.alive !== false).length;
    const days = Math.floor((Number(parsed.elapsedSec) || 0) / 86400);
    return { alive, total: parsed.creatures.length, days };
  } catch {
    return null;
  }
}

export function loadPersonalFeatures() {
  const result = {};
  for (const key of PERSONAL_FEATURE_KEYS) {
    result[key] = DEFAULT_FEATURES[key];
  }
  try {
    const raw = localStorage.getItem(CONFIG.PERSONAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      for (const key of PERSONAL_FEATURE_KEYS) {
        if (typeof parsed[key] === 'boolean') {
          result[key] = parsed[key];
        }
      }
    }
  } catch {
    // Use defaults
  }
  // Never auto-start Web Audio without a direct click in this session
  result.ambientAudio = false;
  return result;
}

export function savePersonalFeatures(features) {
  const payload = {};
  for (const key of PERSONAL_FEATURE_KEYS) {
    if (typeof features[key] === 'boolean') {
      payload[key] = features[key];
    }
  }
  try {
    localStorage.setItem(CONFIG.PERSONAL_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore private-mode errors
  }
}
