import { CONFIG, FEATURE_META, STAGE_NAMES } from './config.js';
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
  constructor(tank, onDirty = () => {}) {
    this.tank = tank;
    this.onDirty = onDirty;
    this.lastActiveSpeed = CONFIG.DEFAULT_SPEED;
    this.isMaximized = false;
    this.popupTimer = null;
    this.popupVisible = false;
    this.renamingId = null;

    // DOM diffing caches (null = invalidated, avoids '' === '' skip when emptying lists)
    this.lastFullscreenFeedSig = null;
    this.lastInspectorHtml = null;
    this.lastRosterHtml = null;
    this.lastPopupHtml = null;

    // DOM elements
    this.appShellEl = document.getElementById('app-shell');
    this.stageEl = document.getElementById('tank-stage');
    this.tankEl = document.getElementById('tank');
    this.inspectorEl = document.getElementById('inspector-card');
    this.fullscreenPopupEl = document.getElementById('fullscreen-popup');
    this.fullscreenFeedBarEl = document.getElementById('fullscreen-feed-bar');
    this.tankDaysEl = document.getElementById('tank-days');
    this.resetTankBtn = document.getElementById('btn-reset-tank');
    this.rosterListEl = document.getElementById('roster-list');
    this.rosterCountEl = document.getElementById('roster-count');
    this.clearDeadBtn = document.getElementById('btn-clear-dead');
    this.cycleBtn = document.getElementById('btn-cycle');
    this.configBtn = document.getElementById('btn-config');
    this.fullscreenBtn = document.getElementById('btn-fullscreen');
    this.exitFullscreenBtn = document.getElementById('btn-exit-fullscreen');
    this.configModalEl = document.getElementById('config-modal');
    this.configGroupsEl = document.getElementById('config-groups');
    this.configCloseBtn = document.getElementById('btn-config-close');
    this.configDoneBtn = document.getElementById('btn-config-done');
    this.configDefaultsBtn = document.getElementById('btn-config-defaults');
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
    this.onDirty();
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
    this.onDirty();
  }

  advanceCycle() {
    this.tank.advanceToNextCycle();
    this.applyTheme();
    this.updateCycleButton();
    saveTank(this.tank);
    this.onDirty();
  }

  updateCycleButton() {
    const next = this.tank.getNextCycleTarget();
    const label = `Go to ${next.label}`;
    if (this.cycleBtn.textContent !== label) {
      this.cycleBtn.textContent = label;
    }
  }

  applyTheme() {
    const resolved = this.tank.getResolvedTheme();
    if (document.body.dataset.theme !== resolved) {
      document.body.dataset.theme = resolved;
    }
    const pace = this.tank.speed >= 43200 ? 'rapid' : this.tank.speed >= 3600 ? 'fast' : 'normal';
    if (document.body.dataset.cyclePace !== pace) {
      document.body.dataset.cyclePace = pace;
    }
  }

  updateDaysCounter() {
    if (!this.tankDaysEl) return;
    const days = Math.floor(this.tank.elapsedSec / 86400);
    const label = `Day ${days}`;
    if (this.tankDaysEl.textContent !== label) {
      this.tankDaysEl.textContent = label;
    }
  }

  isConfigOpen() {
    return !this.configModalEl.hidden;
  }

  openConfig() {
    this.renderConfigModal();
    this.configModalEl.hidden = false;
    this.configBtn.classList.add('active');
  }

  closeConfig() {
    this.configModalEl.hidden = true;
    this.configBtn.classList.remove('active');
  }

  renderConfigModal() {
    this.configGroupsEl.innerHTML = FEATURE_META.map(
      (group) => `
        <section>
          <h3 class="config-group-title">${escapeHtml(group.group)}</h3>
          <div class="config-list">
            ${group.items
              .map((item) => {
                const checked = this.tank.isFeatureEnabled(item.key) ? 'checked' : '';
                return `
                  <label class="config-row">
                    <span class="config-copy">
                      <span class="config-label">${escapeHtml(item.label)}</span>
                      <span class="config-desc">${escapeHtml(item.description)}</span>
                    </span>
                    <span class="toggle-switch">
                      <input type="checkbox" data-feature="${escapeHtml(item.key)}" ${checked}>
                      <span class="toggle-slider"></span>
                    </span>
                  </label>
                `;
              })
              .join('')}
          </div>
        </section>
      `,
    ).join('');
  }

  showFullscreenPopup(creature) {
    if (!this.isMaximized || !creature) return;
    if (this.popupTimer) clearTimeout(this.popupTimer);

    const html = this.buildInspectorMarkup(creature, false);
    this.fullscreenPopupEl.innerHTML = html;
    this.lastPopupHtml = html;
    this.fullscreenPopupEl.classList.add('visible');
    this.popupVisible = true;

    this.popupTimer = setTimeout(() => {
      this.hideFullscreenPopup({ clearSelection: true });
      this.onDirty();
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
    if (enable && this.isConfigOpen()) {
      this.closeConfig();
    }
    this.renamingId = null;
    this.isMaximized = enable;
    this.appShellEl.classList.toggle('fullscreen-tank', enable);
    this.fullscreenBtn.classList.toggle('active', enable);

    if (enable) {
      this.hideFullscreenPopup({ clearSelection: true });
    } else {
      this.hideFullscreenPopup();
    }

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
    this.onDirty();
    requestAnimationFrame(() => this.fitTankToViewport());
  }

  syncControls() {
    this.speedBtns.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.speed) === this.tank.speed);
    });
    const showExtras = this.tank.isFeatureEnabled('extraSpecies');
    this.addBtns.forEach((btn) => {
      if (btn.dataset.extra === 'true') {
        btn.hidden = !showExtras;
      }
    });
    this.updateCycleButton();
  }

  startRename(id) {
    this.renamingId = id;
    this.lastInspectorHtml = null;
    this.renderPanels();
    const input = this.inspectorEl.querySelector('.rename-input');
    if (input) {
      input.focus();
      input.select();
    }
  }

  commitRename(id, value) {
    if (this.renamingId !== id) return;
    this.renamingId = null;
    this.tank.renameCreature(id, value);
    saveTank(this.tank);
    this.lastInspectorHtml = null;
    this.lastRosterHtml = null;
    this.renderPanels();
  }

  bindEvents() {
    // Clicking inside tank inspects/selects creature directly
    this.tankEl.addEventListener('pointerdown', (e) => {
      const { gx, gy } = this.pointerToGrid(e);
      const hit = this.tank.hitTestCreature(gx, gy);
      this.renamingId = null;
      this.tank.selectedCreatureId = hit ? hit.id : null;

      if (this.isMaximized) {
        if (hit) {
          this.showFullscreenPopup(hit);
        } else {
          this.hideFullscreenPopup({ clearSelection: true });
        }
        this.onDirty();
        return;
      }

      this.renderPanels();
      this.onDirty();
    });

    // Subtle cursor ripples & curious/shy fish reaction
    this.tankEl.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const { gx, gy } = this.pointerToGrid(e);
      this.tank.setCursorPosition(gx, gy);
    });

    this.tankEl.addEventListener('pointerleave', () => {
      this.tank.clearCursor();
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
        this.onDirty();
      });
    });

    this.fullscreenFeedBarEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.fs-feed-btn');
      if (!btn) return;
      this.tank.addSmartFood(btn.dataset.food);
      this.onDirty();
    });

    // Add creature buttons
    this.addBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const created = this.tank.addCreature(btn.dataset.species, { stage: 0 });
        if (created) {
          this.renamingId = null;
          this.tank.selectedCreatureId = created.id;
          saveTank(this.tank);
          this.renderPanels();
          this.onDirty();
        }
      });
    });

    // Ongoing Day/Night cycle shift
    this.cycleBtn.addEventListener('click', () => this.advanceCycle());

    // Configuration modal
    this.configBtn.addEventListener('click', () => {
      if (this.isConfigOpen()) this.closeConfig();
      else this.openConfig();
    });
    this.configCloseBtn.addEventListener('click', () => this.closeConfig());
    this.configDoneBtn.addEventListener('click', () => this.closeConfig());
    this.configModalEl.addEventListener('click', (e) => {
      if (e.target === this.configModalEl) this.closeConfig();
    });

    this.configGroupsEl.addEventListener('change', (e) => {
      const input = e.target.closest('input[data-feature]');
      if (!input) return;
      this.tank.setFeature(input.dataset.feature, input.checked);
      saveTank(this.tank);
      this.syncControls();
      this.lastInspectorHtml = null;
      this.renderPanels();
      this.onDirty();
    });

    this.configDefaultsBtn.addEventListener('click', () => {
      this.tank.resetFeaturesToDefaults();
      saveTank(this.tank);
      this.renderConfigModal();
      this.syncControls();
      this.lastInspectorHtml = null;
      this.renderPanels();
      this.onDirty();
    });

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
        this.onDirty();
        requestAnimationFrame(() => this.fitTankToViewport());
      }
    });

    // Half-hidden Reset button: clears all fish, food, bubbles, roster list, and resets days to 0
    this.resetTankBtn.addEventListener('click', () => {
      this.renamingId = null;
      this.tank.clearTank();
      this.hideFullscreenPopup({ clearSelection: true });
      saveTank(this.tank);
      this.lastInspectorHtml = null;
      this.lastRosterHtml = null;
      this.lastFullscreenFeedSig = null;
      this.renderPanels();
      this.onDirty();
    });

    // Clear dead
    this.clearDeadBtn.addEventListener('click', () => {
      this.tank.clearDeadCreatures();
      saveTank(this.tank);
      this.renderPanels();
      this.onDirty();
    });

    // Roster click delegation
    this.rosterListEl.addEventListener('click', (e) => {
      const li = e.target.closest('.roster-item');
      if (!li) return;
      this.renamingId = null;
      this.tank.selectedCreatureId = li.dataset.id;
      this.renderPanels();
      this.onDirty();
    });

    // Inspector actions (Remove & Rename)
    this.inspectorEl.addEventListener('click', (e) => {
      const removeBtn = e.target.closest('[data-action="remove-creature"]');
      if (removeBtn) {
        this.renamingId = null;
        this.tank.removeCreatureById(removeBtn.dataset.id);
        saveTank(this.tank);
        this.renderPanels();
        this.onDirty();
        return;
      }
      const renameBtn = e.target.closest('[data-action="rename-creature"]');
      if (renameBtn) {
        this.startRename(renameBtn.dataset.id);
      }
    });

    this.inspectorEl.addEventListener('keydown', (e) => {
      const input = e.target.closest('.rename-input');
      if (!input) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        this.commitRename(input.dataset.id, input.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.renamingId = null;
        this.lastInspectorHtml = null;
        this.renderPanels();
      }
    });

    this.inspectorEl.addEventListener('focusout', (e) => {
      const input = e.target.closest('.rename-input');
      if (!input) return;
      this.commitRename(input.dataset.id, input.value);
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (e.key === 'Escape') {
        if (this.isConfigOpen()) {
          this.closeConfig();
          return;
        }
        if (this.isMaximized) {
          this.setFullscreen(false);
          return;
        }
      }
      const key = e.key.toLowerCase();
      if (key === '1') { this.tank.addSmartFood('flakes'); this.onDirty(); }
      else if (key === '2') { this.tank.addSmartFood('minnows'); this.onDirty(); }
      else if (key === '3') { this.tank.addSmartFood('algae'); this.onDirty(); }
      else if (key === 'd') this.advanceCycle();
      else if (key === 'c') {
        if (this.isConfigOpen()) this.closeConfig();
        else this.openConfig();
      }
      else if (key === 'f') this.setFullscreen(!this.isMaximized);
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

    const isEditing = includeActions && this.renamingId === selected.id;
    const nameHtml = isEditing
      ? `<input type="text" class="rename-input" data-id="${escapeHtml(selected.id)}" value="${escapeHtml(selected.name)}" maxlength="22" aria-label="Creature name">`
      : `<span class="inspector-name-wrap">
          <span>${sp.icon} ${escapeHtml(selected.name)}</span>
          ${includeActions ? `<button type="button" class="btn rename-btn" data-action="rename-creature" data-id="${escapeHtml(selected.id)}" title="Rename creature">✎</button>` : ''}
        </span>`;

    const traitRow = this.tank.isFeatureEnabled('personalities')
      ? `<div class="stat-row"><span class="muted">Trait</span><span>${escapeHtml(selected.trait)}</span></div>`
      : '';

    const agingSuffix =
      selected.alive &&
      this.tank.isFeatureEnabled('oldAgeDeath') &&
      Number.isFinite(selected.maxLifespanSec) &&
      selected.ageSec / selected.maxLifespanSec >= 0.8
        ? ' (Aging)'
        : '';

    const decayRow =
      !selected.alive && this.tank.isFeatureEnabled('autoCleanDead')
        ? `<div class="stat-row"><span class="muted">Auto-clean</span><span>${formatDuration(Math.max(0, CONFIG.DEAD_DECAY_SEC - selected.deadAgeSec))} left</span></div>`
        : '';

    const actionsHtml = includeActions
      ? `<div class="inspector-actions">
          <button type="button" class="btn btn-danger btn-xs" data-action="remove-creature" data-id="${escapeHtml(selected.id)}">Remove</button>
        </div>`
      : '';

    return `
      <div class="inspector-title">
        ${nameHtml}
        <span class="badge ${badgeCls}">${escapeHtml(stateLabel)}</span>
      </div>
      <div class="stat-row">
        <span class="muted">${escapeHtml(sp.name)}</span>
        <span>${STAGE_NAMES[selected.stage]}${agingSuffix} · Tier ${st.sizeTier}</span>
      </div>
      ${traitRow}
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
      ${decayRow}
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
    this.updateDaysCounter();

    const alive = this.tank.creatures.filter((c) => c.alive);
    const dead = this.tank.creatures.filter((c) => !c.alive);
    const hungry = alive.filter((c) => c.hunger / getStageDef(c).maxHunger <= 0.3);
    const hunting = alive.filter((c) => c.state === 'hunting');

    const title =
      alive.length === 0
        ? '☠ ASCII Fish Tank'
        : hunting.length > 0 || hungry.length > 0
          ? '⚠ ASCII Fish Tank'
          : '🪼 ASCII Fish Tank';
    if (document.title !== title) {
      document.title = title;
    }

    const selected = this.tank.creatures.find((c) => c.id === this.tank.selectedCreatureId);

    if (this.isMaximized) {
      this.updateFullscreenFeedBar();
      if (this.popupVisible) {
        if (selected) {
          const popupHtml = this.buildInspectorMarkup(selected, false);
          if (popupHtml !== this.lastPopupHtml) {
            this.fullscreenPopupEl.innerHTML = popupHtml;
            this.lastPopupHtml = popupHtml;
          }
        } else {
          this.hideFullscreenPopup({ clearSelection: true });
        }
      }
      return;
    }

    const countText = `${this.tank.creatures.length} / ${CONFIG.MAX_CREATURES}`;
    if (this.rosterCountEl.textContent !== countText) {
      this.rosterCountEl.textContent = countText;
    }
    this.clearDeadBtn.hidden = dead.length === 0;

    // Inspector Card (skip DOM write while user is actively typing a rename)
    if (!this.renamingId || this.renamingId !== this.tank.selectedCreatureId) {
      if (!selected) {
        const emptyHtml = '<p class="muted">Click a creature in the tank or roster to inspect its stats.</p>';
        this.inspectorEl.classList.add('empty');
        if (this.lastInspectorHtml !== emptyHtml) {
          this.inspectorEl.innerHTML = emptyHtml;
          this.lastInspectorHtml = emptyHtml;
        }
      } else {
        this.inspectorEl.classList.remove('empty');
        const nextHtml = this.buildInspectorMarkup(selected, true);
        if (this.lastInspectorHtml !== nextHtml) {
          this.inspectorEl.innerHTML = nextHtml;
          this.lastInspectorHtml = nextHtml;
        }
      }
    } else if (this.lastInspectorHtml === null) {
      // First render of rename input
      this.inspectorEl.classList.remove('empty');
      const editHtml = this.buildInspectorMarkup(selected, true);
      this.inspectorEl.innerHTML = editHtml;
      this.lastInspectorHtml = editHtml;
    }

    // Roster List (diffed before DOM write to preserve scroll & clicks; fixed columns prevent shifting)
    const rosterHtml = this.tank.creatures
      .map((c) => {
        const sp = SPECIES[c.speciesId];
        const st = getStageDef(c);
        const pct = Math.round((c.hunger / st.maxHunger) * 100);
        const isSel = c.id === this.tank.selectedCreatureId;

        let statusIcon = '';
        let statusCls = '';
        let statusTitle = 'Cruising';
        if (!c.alive) {
          statusIcon = '☠';
          statusCls = 'dead';
          statusTitle = `Dead (${c.causeOfDeath || 'deceased'})`;
        } else if (c.state === 'hunting') {
          statusIcon = '⚠';
          statusCls = 'hunt';
          statusTitle = 'Hunting';
        } else if (c.state === 'fleeing') {
          statusIcon = '!';
          statusCls = 'flee';
          statusTitle = 'Fleeing';
        } else if (c.state === 'playing') {
          statusIcon = '♪';
          statusCls = 'play';
          statusTitle = 'Playing';
        } else if (c.state === 'resting') {
          statusIcon = 'z';
          statusCls = 'rest';
          statusTitle = 'Resting';
        }

        const hungerCls = !c.alive ? '' : pct <= 25 ? 'danger' : pct <= 50 ? 'warn' : '';
        const hungerText = c.alive ? `${pct}%` : '—';

        return `
          <li class="roster-item ${isSel ? 'selected' : ''} ${c.alive ? '' : 'dead'}" data-id="${escapeHtml(c.id)}">
            <span class="roster-name">${sp.icon} ${escapeHtml(c.name)}</span>
            <span class="roster-meta">
              <span class="roster-status ${statusCls}" title="${escapeHtml(statusTitle)}">${statusIcon}</span>
              <span class="roster-tier">T${st.sizeTier}</span>
              <span class="roster-hunger ${hungerCls}">${hungerText}</span>
            </span>
          </li>
        `;
      })
      .join('');

    if (rosterHtml !== this.lastRosterHtml) {
      this.rosterListEl.innerHTML = rosterHtml;
      this.lastRosterHtml = rosterHtml;
    }
  }
}
