import { CONFIG } from './config.js';
import { Tank } from './tank.js';
import { AsciiRenderer } from './renderer.js';
import { loadTank, saveTank } from './storage.js';
import { TankUI } from './ui.js';

const tankEl = document.getElementById('tank');
const tank = new Tank();
const renderer = new AsciiRenderer(tankEl);
const ui = new TankUI(tank, renderer);

// Restore saved tank or seed starter ecosystem
const loaded = loadTank(tank);
if (!loaded || tank.creatures.length === 0) {
  tank.initStarterEcosystem();
  saveTank(tank);
} else {
  ui.syncControls();
  ui.applyTheme();
}

// Initial render
let tickCount = 0;
let lastFrameMs = Date.now();
renderer.render(tank, tickCount);
ui.renderPanels();

// Main 20 FPS loop
setInterval(() => {
  tickCount += 1;
  const now = Date.now();
  const realDt = (now - lastFrameMs) / 1000;
  lastFrameMs = now;

  tank.step(realDt, tickCount);
  renderer.render(tank, tickCount);

  if (tickCount % 5 === 0) {
    ui.renderPanels();
  }
  if (tickCount % CONFIG.AUTOSAVE_INTERVAL_TICKS === 0) {
    saveTank(tank);
  }
}, CONFIG.TICK_MS);

// Persist cleanly on page exit
const persistNow = () => saveTank(tank);
window.addEventListener('pagehide', persistNow);
window.addEventListener('beforeunload', persistNow);
