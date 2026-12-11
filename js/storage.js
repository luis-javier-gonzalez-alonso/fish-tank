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

export function exportTankToFile(tank) {
  const payload = JSON.stringify(tank.toJSON(), null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const day = Math.floor(tank.elapsedSec / 86400);
  link.href = url;
  link.download = `ascii-fish-tank-day-${day}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function importTankFromFile(file, tank) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const ok = tank.loadFromJSON(parsed);
        if (!ok) {
          reject(new Error('Invalid tank save file.'));
          return;
        }
        saveTank(tank);
        resolve(true);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsText(file);
  });
}
