import { CONFIG, PERSONAL_FEATURE_KEYS } from './config.js';
import { Tank } from './tank.js';
import { WorldTankClient } from './world-client.js';
import { AsciiRenderer } from './renderer.js';
import { UnderwaterAudio } from './audio.js';
import {
  loadPersonalFeatures,
  loadTank,
  peekLocalSummary,
  saveTank,
} from './storage.js';
import { TankUI } from './ui.js';

const selectorEl = document.getElementById('tank-selector');
const appShellEl = document.getElementById('app-shell');
const tankEl = document.getElementById('tank');
const cardLocalEl = document.getElementById('card-local');
const cardWorldEl = document.getElementById('card-world');
const selectorLocalMetaEl = document.getElementById('selector-local-meta');
const selectorWorldMetaEl = document.getElementById('selector-world-meta');

const audio = new UnderwaterAudio();
const renderer = new AsciiRenderer(tankEl);

// Lazy-initialized tank instances (only one active/visible at a time)
const localTank = new Tank();
localTank.setAudio(audio);
let localInitialized = false;

const worldTank = new WorldTankClient();
worldTank.setAudio(audio);

let activeRoute = 'home'; // 'home' | 'local' | 'world'
let activeTank = localTank;
let dirty = true;
const markDirty = () => {
  dirty = true;
};

worldTank.onStateChange = () => {
  if (activeRoute === 'world') {
    dirty = true;
    ui.renderPanels();
  }
};

function ensureLocalLoaded() {
  if (localInitialized) return;
  localInitialized = true;
  const loaded = loadTank(localTank);
  if (!loaded) {
    localTank.initStarterEcosystem();
    saveTank(localTank);
  }
  // Merge saved personal visual preferences cleanly
  const personal = loadPersonalFeatures();
  for (const key of PERSONAL_FEATURE_KEYS) {
    if (key !== 'ambientAudio') {
      localTank.features[key] = personal[key];
    }
  }
}

function parseRoute(pathname = window.location.pathname) {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/local') return 'local';
  if (clean === '/world') return 'world';
  return 'home';
}

async function refreshSelectorMeta() {
  const localSum = peekLocalSummary();
  if (localSum) {
    selectorLocalMetaEl.textContent = `Day ${localSum.days} · ${localSum.alive} alive · Saved locally`;
  } else {
    selectorLocalMetaEl.textContent = 'Fresh starter aquarium · Saved locally';
  }

  selectorWorldMetaEl.textContent = 'Checking live world status…';
  try {
    const res = await fetch('/api/world/status', { cache: 'no-store' });
    if (!res.ok) throw new Error('status');
    const data = await res.json();
    selectorWorldMetaEl.textContent = `Day ${data.days} · ${data.alive}/${data.maxCreatures} alive · ${data.viewers} watching`;
  } catch {
    selectorWorldMetaEl.textContent = 'World server unavailable (start with npm start)';
  }
}

function navigateTo(route, pushHistory = true) {
  const targetPath = route === 'local' ? '/local' : route === 'world' ? '/world' : '/';
  if (pushHistory && window.location.pathname !== targetPath) {
    window.history.pushState({ route }, '', targetPath);
  }

  // Cleanly deactivate previous mode
  if (activeRoute === 'local' && route !== 'local') {
    saveTank(localTank);
  }
  if (activeRoute === 'world' && route !== 'world') {
    worldTank.disconnect();
  }

  activeRoute = route;

  if (route === 'home') {
    appShellEl.hidden = true;
    selectorEl.hidden = false;
    audio.setEnabled(false);
    document.title = '🪼 ASCII Fish Tank';
    refreshSelectorMeta();
    return;
  }

  selectorEl.hidden = true;
  appShellEl.hidden = false;

  if (route === 'local') {
    ensureLocalLoaded();
    activeTank = localTank;
    ui.setActiveTank(localTank, 'local');
    audio.setEnabled(localTank.isFeatureEnabled('ambientAudio'));
  } else if (route === 'world') {
    activeTank = worldTank;
    ui.setActiveTank(worldTank, 'world');
    worldTank.connect();
    audio.setEnabled(worldTank.isFeatureEnabled('ambientAudio'));
  }

  dirty = true;
  renderer.render(activeTank, activeTank.visualTick);
  ui.renderPanels();
}

const ui = new TankUI(localTank, {
  onDirty: markDirty,
  onSwitchMode: (mode) => navigateTo(mode, true),
  onGoHome: () => navigateTo('home', true),
});

// Landing selector card navigation
cardLocalEl.addEventListener('click', (e) => {
  e.preventDefault();
  navigateTo('local', true);
});
cardWorldEl.addEventListener('click', (e) => {
  e.preventDefault();
  navigateTo('world', true);
});

window.addEventListener('popstate', () => {
  navigateTo(parseRoute(), false);
});

// Boot initial route from current URL subpath (/, /local, /world)
navigateTo(parseRoute(), false);

// Main 20 FPS rAF loop with 50ms fixed-step accumulator
let tickCount = 0;
let lastFrameMs = Date.now();
let accumulatorMs = 0;
let hiddenAtMs = null;

function frame() {
  const now = Date.now();
  const elapsedMs = Math.min(now - lastFrameMs, 250);
  lastFrameMs = now;

  if (!document.hidden && activeRoute !== 'home') {
    if (activeRoute === 'world') {
      accumulatorMs += elapsedMs;
      let stepped = false;
      while (accumulatorMs >= CONFIG.TICK_MS) {
        accumulatorMs -= CONFIG.TICK_MS;
        tickCount += 1;
        worldTank.step(CONFIG.TICK_MS / 1000);
        stepped = true;
      }
      if (stepped || dirty) {
        ui.applyTheme();
        ui.updateDaysCounter();
        renderer.render(worldTank, worldTank.visualTick);
        dirty = false;
        if (tickCount % 5 === 0) {
          ui.renderPanels();
        }
      }
    } else if (localTank.speed > 0) {
      accumulatorMs += elapsedMs;
      let stepped = false;
      while (accumulatorMs >= CONFIG.TICK_MS) {
        accumulatorMs -= CONFIG.TICK_MS;
        tickCount += 1;
        localTank.step(CONFIG.TICK_MS / 1000, tickCount);
        stepped = true;
      }
      if (stepped || dirty) {
        ui.applyTheme();
        ui.updateCycleButton();
        ui.updateDaysCounter();
        renderer.render(localTank, localTank.visualTick);
        dirty = false;
        if (tickCount % 5 === 0) {
          ui.renderPanels();
        }
        if (tickCount % CONFIG.AUTOSAVE_INTERVAL_TICKS === 0) {
          saveTank(localTank);
        }
      }
    } else if (dirty) {
      renderer.render(localTank, localTank.visualTick);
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
    if (activeRoute === 'local') saveTank(localTank);
  } else if (hiddenAtMs !== null) {
    const awaySec = (Date.now() - hiddenAtMs) / 1000;
    hiddenAtMs = null;
    lastFrameMs = Date.now();
    accumulatorMs = 0;
    if (activeRoute === 'local' && localTank.speed > 0 && awaySec >= 30) {
      localTank.simulateOffline(awaySec * localTank.speed);
      saveTank(localTank);
    }
    if (activeRoute !== 'home') {
      dirty = true;
      renderer.render(activeTank, activeTank.visualTick);
      ui.renderPanels();
    }
  }
});

// Persist cleanly on page exit
const persistNow = () => {
  if (localInitialized) saveTank(localTank);
};
window.addEventListener('pagehide', persistNow);
window.addEventListener('beforeunload', persistNow);
