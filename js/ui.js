import { CONFIG, STAGE_NAMES } from './config.js';
import { SPECIES } from './species.js';
import { FOOD_ORDER, FOOD_TYPES } from './foods.js';
import { getStageDef } from './creature.js';
import { saveTank } from './storage.js';

function formatDuration(sec) {
  if (!Number.isFinite(sec)) return 'Max';
  const s = Math.max(0, Math.floor(sec));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${s % 60}s`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class TankUI {
  constructor(tank, renderer) {
    this.tank = tank;
    this.renderer = renderer;
    this.lastActiveSpeed = CONFIG.DEFAULT_SPEED;
    this.isMaximized = false;
    this.popupTimer = null;
    this.popupVisible = false;
    this.lastFullscreenFeedSig = '';

    // DOM elements
    this.appShellEl = document.getElementById('app-shell');
    this.stageEl = document.getElementById('tank-stage');
    this.tankEl = document.getElementById('tank');
    this.inspectorEl = document.getElementById('inspector-card');
    this.fullscreenPopupEl = document.getElementById('fullscreen-popup');
    this.fullscreenFeedBarEl = document.getElementById('fullscreen-feed-bar');
    this.rosterListEl = document.getElementById('roster-list');
    this.rosterCountEl = document.getElementById('roster-count');
    this.clearDeadBtn = document.getElementById('btn-clear-dead');
    this.cycleBtn = document.getElementById('btn-cycle');
    this.fullscreenBtn = document.getElementById('btn-fullscreen');
    this.exitFullscreenBtn = document.getElementById('btn-exit-fullscreen');
    this.speedBtns = [...document.querySelectorAll('.speed-btn')];
    this.feedBtns = [...document.querySelectorAll('.feed-btn')];
    this.addBtns = [...document.querySelectorAll('.add-btn')];

    this.charMetrics = this.measureFontMetrics();

    this.bindEvents();
    this.setupViewportSizing();
    this.syncControls();
    this.applyTheme();
  }

  measureFontMetrics() {
    const probe = document.createElement('span');
    probe.textContent = '0000000000';
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    probe.style.whiteSpace = 'pre';
    probe.style.fontFamily = 'inherit';
    probe.style.fontSize = '20px';
    probe.style.lineHeight = '1.14';
    this.stageEl.appendChild(probe);
    const rect = probe.getBoundingClientRect();
    this.stageEl.removeChild(probe);
    return {
      charRatio: rect.width / 10 / 20 || 0.6,
      lineRatio: rect.height / 20 || 1.14,
    };
  }

  fitTankToViewport() {
    const rect = this.stageEl.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 40) return;

    const availW = Math.max(100, rect.width - 14);
    const availH = Math.max(100, rect.height - 10);
    const { charRatio, lineRatio } = this.charMetrics;

    let fontSize = CONFIG.BASE_FONT_SIZE;

    const neededW = CONFIG.MIN_COLS * (fontSize * charRatio);
    if (neededW > availW) {
      fontSize = Math.max(CONFIG.MIN_FONT_SIZE, availW / (CONFIG.MIN_COLS * charRatio));
    }

    const neededH = CONFIG.MIN_ROWS * (fontSize * lineRatio);
    if (neededH > availH) {
      fontSize = Math.max(CONFIG.MIN_FONT_SIZE, availH / (CONFIG.MIN_ROWS * lineRatio));
    }

    this.tankEl.style.fontSize = `${fontSize.toFixed(2)}px`;

    const cellW = fontSize * charRatio;
    const cellH = fontSize * lineRatio;
    const cols = Math.max(40, Math.min(CONFIG.MAX_COLS, Math.floor(availW / cellW)));
    const rows = Math.max(18, Math.min(CONFIG.MAX_ROWS, Math.floor(availH / cellH)));

    this.tank.resize(cols, rows);
  }

  setupViewportSizing() {
    this.fitTankToViewport();
    const ro = new ResizeObserver(() => {
      this.fitTankToViewport();
    });
    ro.observe(this.stageEl);
    window.addEventListener('orientationchange', () => {
      setTimeout(() => this.fitTankToViewport(), 120);
    });
  }

  pointerToGrid(event) {
    const r = this.tankEl.getBoundingClientRect();
    const gx = ((event.clientX - r.left) / Math.max(1, r.width)) * this.tank.cols;
    const gy = ((event.clientY - r.top) / Math.max(1, r.height)) * this.tank.rows;
    return { gx, gy };
  }

  setSpeed(speed) {
    if (speed > 0) this.lastActiveSpeed = speed;
    this.tank.speed = speed;
    this.speedBtns.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.speed) === speed);
    });
    saveTank(this.tank);
  }

  advanceCycle() {
    this.tank.advanceToNextCycle();
    this.applyTheme();
    this.updateCycleButton();
    saveTank(this.tank);
  }

  updateCycleButton() {
    const next = this.tank.getNextCycleTarget();
    this.cycleBtn.textContent = `Go to ${next.label}`;
  }

  applyTheme() {
    const resolved = this.tank.getResolvedTheme();
    document.body.dataset.theme = resolved;
  }

  showFullscreenPopup(creature) {
    if (!this.isMaximized || !creature) return;
    if (this.popupTimer) clearTimeout(this.popupTimer);

    this.fullscreenPopupEl.innerHTML = this.buildInspectorMarkup(creature, false);
    this.fullscreenPopupEl.classList.add('visible');
    this.popupVisible = true;

    this.popupTimer = setTimeout(() => {
      this.hideFullscreenPopup({ clearSelection: true });
    }, 4500);
  }

  hideFullscreenPopup({ clearSelection = false } = {}) {
    if (this.popupTimer) {
      clearTimeout(this.popupTimer);
      this.popupTimer = null;
    }
    this.popupVisible = false;
    this.fullscreenPopupEl.classList.remove('visible');
    if (clearSelection) {
      this.tank.selectedCreatureId = null;
    }
  }

  setFullscreen(enable) {
    this.isMaximized = enable;
    this.appShellEl.classList.toggle('fullscreen-tank', enable);
    this.fullscreenBtn.classList.toggle('active', enable);

    if (enable) {
      // Unselect any currently selected creature when entering fullscreen
      this.hideFullscreenPopup({ clearSelection: true });
    } else {
      this.hideFullscreenPopup();
    }

    // Sync with native Fullscreen API when available, falling back gracefully
    try {
      if (enable && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else if (!enable && document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch (err) {
      // Viewport-maximized mode still works without native fullscreen
    }

    this.renderPanels();
    requestAnimationFrame(() => this.fitTankToViewport());
  }

  syncControls() {
    this.speedBtns.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.speed) === this.tank.speed);
    });
    this.updateCycleButton();
  }

  bindEvents() {
    // Clicking inside tank inspects/selects creature directly
    this.tankEl.addEventListener('pointerdown', (e) => {
      const { gx, gy } = this.pointerToGrid(e);
      const hit = this.tank.hitTestCreature(gx, gy);
      this.tank.selectedCreatureId = hit ? hit.id : null;

      if (this.isMaximized) {
        if (hit) {
          this.showFullscreenPopup(hit);
        } else {
          this.hideFullscreenPopup({ clearSelection: true });
        }
        return;
      }

      this.renderPanels();
    });

    // Speed buttons
    this.speedBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setSpeed(Number(btn.dataset.speed));
      });
    });

    // Instant smart food drop buttons (bottom deck & fullscreen bar)
    this.feedBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.tank.addSmartFood(btn.dataset.food);
      });
    });

    this.fullscreenFeedBarEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.fs-feed-btn');
      if (!btn) return;
      this.tank.addSmartFood(btn.dataset.food);
    });

    // Add creature buttons
    this.addBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const created = this.tank.addCreature(btn.dataset.species, { stage: 0 });
        if (created) {
          this.tank.selectedCreatureId = created.id;
          saveTank(this.tank);
          this.renderPanels();
        }
      });
    });

    // Ongoing Day/Night cycle shift
    this.cycleBtn.addEventListener('click', () => this.advanceCycle());

    // Fullscreen toggle
    this.fullscreenBtn.addEventListener('click', () => this.setFullscreen(!this.isMaximized));
    this.exitFullscreenBtn.addEventListener('click', () => this.setFullscreen(false));

    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && this.isMaximized) {
        this.isMaximized = false;
        this.hideFullscreenPopup();
        this.appShellEl.classList.remove('fullscreen-tank');
        this.fullscreenBtn.classList.remove('active');
        this.renderPanels();
        requestAnimationFrame(() => this.fitTankToViewport());
      }
    });

    // Clear dead
    this.clearDeadBtn.addEventListener('click', () => {
      this.tank.clearDeadCreatures();
      saveTank(this.tank);
      this.renderPanels();
    });

    // Inspector & Roster click delegation
    this.rosterListEl.addEventListener('click', (e) => {
      const li = e.target.closest('.roster-item');
      if (!li) return;
      this.tank.selectedCreatureId = li.dataset.id;
      this.renderPanels();
    });

    this.inspectorEl.addEventListener('click', (e) => {
      const removeBtn = e.target.closest('[data-action="remove-creature"]');
      if (removeBtn) {
        const id = removeBtn.dataset.id;
        this.tank.removeCreatureById(id);
        saveTank(this.tank);
        this.renderPanels();
      }
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const key = e.key.toLowerCase();
      if (key === '1') this.tank.addSmartFood('flakes');
      else if (key === '2') this.tank.addSmartFood('pellets');
      else if (key === '3') this.tank.addSmartFood('minnows');
      else if (key === '4') this.tank.addSmartFood('algae');
      else if (key === 'd') this.advanceCycle();
      else if (key === 'f') this.setFullscreen(!this.isMaximized);
      else if (e.key === 'Escape' && this.isMaximized) this.setFullscreen(false);
      else if (e.code === 'Space') {
        e.preventDefault();
        this.setSpeed(this.tank.speed === 0 ? this.lastActiveSpeed || 1 : 0);
      }
    });
  }

  buildInspectorMarkup(selected, includeActions = true) {
    const sp = SPECIES[selected.speciesId];
    const st = getStageDef(selected);
    const hungerPct = Math.round((selected.hunger / st.maxHunger) * 100);
    const hungerBarCls = hungerPct > 50 ? 'ok' : hungerPct > 25 ? 'warn' : 'danger';
    const growthPct = Number.isFinite(selected.nextStageSec)
      ? Math.min(100, Math.round((selected.stageAgeSec / selected.nextStageSec) * 100))
      : 100;
    const dietNames = sp.diet.map((d) => FOOD_TYPES[d]?.name || d).join(', ');
    const stateLabel = selected.alive
      ? selected.state.charAt(0).toUpperCase() + selected.state.slice(1)
      : `Dead (${selected.causeOfDeath || 'deceased'})`;
    const badgeCls = !selected.alive
      ? 'dead'
      : selected.state === 'hunting'
        ? 'hunting'
        : selected.state === 'fleeing'
          ? 'fleeing'
          : '';

    const actionsHtml = includeActions
      ? `<div class="inspector-actions">
          <button type="button" class="btn btn-danger btn-xs" data-action="remove-creature" data-id="${escapeHtml(selected.id)}">Remove</button>
        </div>`
      : '';

    return `
      <div class="inspector-title">
        <span>${sp.icon} ${escapeHtml(selected.name)}</span>
        <span class="badge ${badgeCls}">${escapeHtml(stateLabel)}</span>
      </div>
      <div class="stat-row">
        <span class="muted">${escapeHtml(sp.name)}</span>
        <span>${STAGE_NAMES[selected.stage]} · Tier ${st.sizeTier}</span>
      </div>
      <div class="stat-row">
        <span>Hunger</span>
        <span>${hungerPct}% (${Math.ceil(selected.hunger)}/${st.maxHunger})</span>
      </div>
      <div class="bar-track"><div class="bar-fill ${hungerBarCls}" style="width:${hungerPct}%"></div></div>
      <div class="stat-row">
        <span>Growth</span>
        <span>${selected.stage >= 2 ? 'Max stage' : `${growthPct}% (${formatDuration(selected.nextStageSec - selected.stageAgeSec)} left)`}</span>
      </div>
      <div class="bar-track"><div class="bar-fill growth" style="width:${growthPct}%"></div></div>
      <div class="stat-row">
        <span class="muted">Diet</span>
        <span>${escapeHtml(dietNames)}</span>
      </div>
      <div class="stat-row">
        <span class="muted">Age · Meals</span>
        <span>${formatDuration(selected.ageSec)} · ${selected.eatenCount}</span>
      </div>
      ${actionsHtml}
    `;
  }

  updateFullscreenFeedBar() {
    const needed = new Set();
    for (const c of this.tank.creatures) {
      if (!c.alive) continue;
      const sp = SPECIES[c.speciesId];
      if (!sp) continue;
      for (const foodId of sp.diet) {
        needed.add(foodId);
      }
    }

    const availableFoods = FOOD_ORDER.filter((id) => needed.has(id));
    const sig = availableFoods.join(',');
    if (sig === this.lastFullscreenFeedSig) return;
    this.lastFullscreenFeedSig = sig;

    this.fullscreenFeedBarEl.innerHTML = availableFoods
      .map((id) => {
        const def = FOOD_TYPES[id];
        return `<button type="button" class="btn fs-feed-btn" data-food="${escapeHtml(id)}" title="Drop ${escapeHtml(def.name)}">${escapeHtml(def.shortLabel)}</button>`;
      })
      .join('');
  }

  renderPanels() {
    this.applyTheme();
    this.updateCycleButton();

    const alive = this.tank.creatures.filter((c) => c.alive);
    const dead = this.tank.creatures.filter((c) => !c.alive);
    const hungry = alive.filter((c) => c.hunger / getStageDef(c).maxHunger <= 0.3);
    const hunting = alive.filter((c) => c.state === 'hunting');

    if (alive.length === 0) {
      document.title = '☠ ASCII Fish Tank';
    } else if (hunting.length > 0 || hungry.length > 0) {
      document.title = '⚠ ASCII Fish Tank';
    } else {
      document.title = '🪼 ASCII Fish Tank';
    }

    const selected = this.tank.creatures.find((c) => c.id === this.tank.selectedCreatureId);

    if (this.isMaximized) {
      this.updateFullscreenFeedBar();
      if (this.popupVisible) {
        if (selected) {
          this.fullscreenPopupEl.innerHTML = this.buildInspectorMarkup(selected, false);
        } else {
          this.hideFullscreenPopup({ clearSelection: true });
        }
      }
      return;
    }

    this.rosterCountEl.textContent = `${this.tank.creatures.length} / ${CONFIG.MAX_CREATURES}`;
    this.clearDeadBtn.hidden = dead.length === 0;

    // Inspector Card
    if (!selected) {
      this.inspectorEl.classList.add('empty');
      this.inspectorEl.innerHTML =
        '<p class="muted">Click a creature in the tank or roster to inspect its stats.</p>';
    } else {
      this.inspectorEl.classList.remove('empty');
      this.inspectorEl.innerHTML = this.buildInspectorMarkup(selected, true);
    }

    // Roster List
    this.rosterListEl.innerHTML = this.tank.creatures
      .map((c) => {
        const sp = SPECIES[c.speciesId];
        const st = getStageDef(c);
        const pct = Math.round((c.hunger / st.maxHunger) * 100);
        const isSel = c.id === this.tank.selectedCreatureId;
        const statusTag = !c.alive
          ? '☠'
          : c.state === 'hunting'
            ? '⚠ HUNT'
            : c.state === 'fleeing'
              ? '! FLEE'
              : `${pct}%`;
        return `
          <li class="roster-item ${isSel ? 'selected' : ''} ${c.alive ? '' : 'dead'}" data-id="${escapeHtml(c.id)}">
            <span class="roster-name">${sp.icon} ${escapeHtml(c.name)}</span>
            <span class="roster-meta">T${st.sizeTier} · ${statusTag}</span>
          </li>
        `;
      })
      .join('');
  }
}
