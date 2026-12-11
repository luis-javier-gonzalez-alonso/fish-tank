import { CONFIG } from './config.js';
import { Tank } from './tank.js';
import { AsciiRenderer } from './renderer.js';
import { UnderwaterAudio } from './audio.js';
import { loadTank, saveTank } from './storage.js';
import { TankUI } from './ui.js';

const tankEl = document.getElementById('tank');
const tank = new Tank();
const audio = new UnderwaterAudio();
tank.setAudio(audio);

const renderer = new AsciiRenderer(tankEl);

let dirty = true;
const markDirty = () => {
  dirty = true;
};

const ui = new TankUI(tank, markDirty);

// Restore saved tank or seed starter ecosystem on first-ever visit
const loaded = loadTank(tank);
if (!loaded) {
  tank.initStarterEcosystem();
  saveTank(tank);
} else {
  ui.syncControls();
  ui.applyTheme();
}

// Initial render
let tickCount = 0;
let lastFrameMs = Date.now();
let accumulatorMs = 0;
let hiddenAtMs = null;

renderer.render(tank, tank.visualTick);
ui.renderPanels();
dirty = false;

// Efficient rAF loop with 50ms fixed-step accumulator (pauses rendering when hidden or idle)
function frame() {
  const now = Date.now();
  const elapsedMs = Math.min(now - lastFrameMs, 250);
  lastFrameMs = now;

  if (!document.hidden) {
    if (tank.speed > 0) {
      accumulatorMs += elapsedMs;
      let stepped = false;
      while (accumulatorMs >= CONFIG.TICK_MS) {
        accumulatorMs -= CONFIG.TICK_MS;
        tickCount += 1;
        tank.step(CONFIG.TICK_MS / 1000, tickCount);
        stepped = true;
      }
      if (stepped || dirty) {
        ui.applyTheme();
        ui.updateCycleButton();
        ui.updateDaysCounter();
        renderer.render(tank, tank.visualTick);
        dirty = false;
        if (tickCount % 5 === 0) {
          ui.renderPanels();
        }
        if (tickCount % CONFIG.AUTOSAVE_INTERVAL_TICKS === 0) {
          saveTank(tank);
        }
      }
    } else if (dirty) {
      renderer.render(tank, tank.visualTick);
      ui.renderPanels();
      dirty = false;
    }
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

// Handle background tab suspension & clean catch-up on return
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAtMs = Date.now();
    saveTank(tank);
  } else if (hiddenAtMs !== null) {
    const awaySec = (Date.now() - hiddenAtMs) / 1000;
    hiddenAtMs = null;
    lastFrameMs = Date.now();
    accumulatorMs = 0;
    if (tank.speed > 0 && awaySec >= 30) {
      tank.simulateOffline(awaySec * tank.speed);
      saveTank(tank);
    }
    dirty = true;
    renderer.render(tank, tank.visualTick);
    ui.renderPanels();
  }
});

// Persist cleanly on page exit
const persistNow = () => saveTank(tank);
window.addEventListener('pagehide', persistNow);
window.addEventListener('beforeunload', persistNow);
