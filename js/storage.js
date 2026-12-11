import { CONFIG } from './config.js';

export function saveTank(tank) {
  try {
    localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(tank.toJSON()));
  } catch (err) {
    // Ignore quota or private-mode errors
  }
}

export function loadTank(tank) {
  try {
    const raw = localStorage.getItem(CONFIG.STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return tank.loadFromJSON(parsed);
  } catch (err) {
    return false;
  }
}
