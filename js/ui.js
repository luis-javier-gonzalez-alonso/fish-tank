import { CONFIG, STAGE_NAMES } from './config.js';
import { SPECIES } from './species.js';
import { FOOD_TYPES } from './foods.js';
import { getStageDef } from './creature.js';
import { exportTankToFile, importTankFromFile, saveTank } from './storage.js';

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
    this.activeTool = 'flakes';
    this.lastActiveSpeed = CONFIG.DEFAULT_SPEED;

    // DOM elements
    this.stageEl = document.getElementById('tank-stage');
    this.tankEl = document.getElementById('tank');
    this.hudSummaryEl = document.getElementById('hud-summary');
    this.sidePanelEl = document.getElementById('side-panel');
    this.inspectorEl = document.getElementById('inspector-card');
    this.rosterListEl = document.getElementById('roster-list');
    this.rosterCountEl = document.getElementById('roster-count');
    this.clearDeadBtn = document.getElementById('btn-clear-dead');
    this.eventLogEl = document.getElementById('event-log');
    this.cycleBtn = document.getElementById('btn-cycle');
    this.rosterBtn = document.getElementById('btn-roster');
    this.closePanelBtn = document.getElementById('btn-close-panel');
    this.exportBtn = document.getElementById('btn-export');
    this.importInput = document.getElementById('input-import');
    this.resetBtn = document.getElementById('btn-reset');
    this.speedBtns = [...document.querySelectorAll('.speed-btn')];
    this.toolBtns = [...document.querySelectorAll('.tool-btn')];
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

    // On narrow/mobile screens, scale font down smoothly so MIN_COLS fits without cramping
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

  setTool(tool) {
    this.activeTool = tool;
    this.toolBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tool === tool);
    });
    this.tankEl.classList.toggle('inspect-mode', tool === 'inspect');
  }

  setSpeed(speed) {
    if (speed > 0) this.lastActiveSpeed = speed;
    this.tank.speed = speed;
    this.speedBtns.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.speed) === speed);
    });
    saveTank(this.tank);
  }

  cycleDayNight() {
    const order = ['auto', 'day', 'night'];
    const next = order[(order.indexOf(this.tank.dayNightMode) + 1) % order.length];
    this.tank.dayNightMode = next;
    this.applyTheme();
    this.syncControls();
    saveTank(this.tank);
  }

  applyTheme() {
    const resolved = this.tank.getResolvedTheme();
    document.body.dataset.theme = resolved;
  }

  toggleRoster(forceOpen) {
    const isCollapsed = this.sidePanelEl.classList.contains('collapsed');
    const shouldOpen = forceOpen !== undefined ? forceOpen : isCollapsed;
    this.sidePanelEl.classList.toggle('collapsed', !shouldOpen);
    this.rosterBtn.classList.toggle('active', shouldOpen);
    // Re-fit tank grid after panel opens/closes on desktop
    requestAnimationFrame(() => this.fitTankToViewport());
  }

  syncControls() {
    this.setTool(this.activeTool);
    this.speedBtns.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.speed) === this.tank.speed);
    });
    const modeLabel =
      this.tank.dayNightMode === 'auto'
        ? 'Auto'
        : this.tank.dayNightMode === 'day'
          ? 'Day'
          : 'Night';
    this.cycleBtn.textContent = `Cycle: ${modeLabel}`;
  }

  bindEvents() {
    // Tank left-click / tap
    this.tankEl.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return; // Handled by contextmenu
      const { gx, gy } = this.pointerToGrid(e);

      if (this.activeTool === 'inspect') {
        const hit = this.tank.hitTestCreature(gx, gy);
        this.tank.selectedCreatureId = hit ? hit.id : null;
        if (hit) this.toggleRoster(true);
        this.renderPanels();
        return;
      }

      if (FOOD_TYPES[this.activeTool]) {
        this.tank.dropFood(this.activeTool, gx, gy);
      }
    });

    // Right-click anywhere in tank to inspect creature under cursor
    this.tankEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const { gx, gy } = this.pointerToGrid(e);
      const hit = this.tank.hitTestCreature(gx, gy);
      if (hit) {
        this.tank.selectedCreatureId = hit.id;
        this.toggleRoster(true);
        this.renderPanels();
      }
    });

    // Speed buttons
    this.speedBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setSpeed(Number(btn.dataset.speed));
      });
    });

    // Tool buttons
    this.toolBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setTool(btn.dataset.tool);
      });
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

    // Day/Night cycle
    this.cycleBtn.addEventListener('click', () => this.cycleDayNight());

    // Roster panel toggle
    this.rosterBtn.addEventListener('click', () => this.toggleRoster());
    this.closePanelBtn.addEventListener('click', () => this.toggleRoster(false));

    // Clear dead
    this.clearDeadBtn.addEventListener('click', () => {
      this.tank.clearDeadCreatures();
      saveTank(this.tank);
      this.renderPanels();
    });

    // Export / Import / Reset
    this.exportBtn.addEventListener('click', () => exportTankToFile(this.tank));

    this.importInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        await importTankFromFile(file, this.tank);
        this.tank.logEvent('Imported tank state successfully.', 'good');
        this.syncControls();
        this.applyTheme();
        this.renderPanels();
      } catch (err) {
        this.tank.logEvent(`Import failed: ${err.message}`, 'danger');
      } finally {
        e.target.value = '';
      }
    });

    this.resetBtn.addEventListener('click', () => {
      if (!confirm('Reset the tank to the starter ecosystem? Current creatures will be replaced.')) {
        return;
      }
      this.tank.initStarterEcosystem();
      saveTank(this.tank);
      this.syncControls();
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
      if (key === '1') this.setTool('flakes');
      else if (key === '2') this.setTool('pellets');
      else if (key === '3') this.setTool('minnows');
      else if (key === '4') this.setTool('algae');
      else if (key === 'i') this.setTool('inspect');
      else if (key === 'd') this.cycleDayNight();
      else if (key === 'r') this.toggleRoster();
      else if (e.code === 'Space') {
        e.preventDefault();
        this.setSpeed(this.tank.speed === 0 ? this.lastActiveSpeed || 1 : 0);
      }
    });
  }

  renderPanels() {
    this.applyTheme();

    const days = Math.floor(this.tank.elapsedSec / 86400);
    const alive = this.tank.creatures.filter((c) => c.alive);
    const dead = this.tank.creatures.filter((c) => !c.alive);
    const hungry = alive.filter((c) => c.hunger / getStageDef(c).maxHunger <= 0.3);
    const hunting = alive.filter((c) => c.state === 'hunting');

    // Top bar summary & browser tab title
    const speedTag = this.tank.speed === 0 ? 'PAUSED' : `${this.tank.speed}×`;
    this.hudSummaryEl.textContent = `Day ${days} · ${alive.length} alive · ${this.tank.cols}×${this.tank.rows} · ${speedTag}`;

    if (alive.length === 0) {
      document.title = `☠ D:${days} · 0 alive — ASCII Fish Tank`;
    } else if (hunting.length > 0) {
      document.title = `⚠ D:${days} · ${hunting.length} hunting · ${alive.length} alive`;
    } else if (hungry.length > 0) {
      document.title = `⚠ D:${days} · ${hungry.length} hungry · ${alive.length} alive`;
    } else {
      document.title = `🪼 D:${days} · ${alive.length} alive — ASCII Fish Tank`;
    }

    // Event ticker (latest 3 entries)
    const recent = this.tank.events.slice(0, 3);
    this.eventLogEl.innerHTML = recent
      .map(
        (ev) =>
          `<div class="event-entry ${escapeHtml(ev.level)}">[Day ${ev.day}] ${escapeHtml(ev.text)}</div>`,
      )
      .join('');

    // Only rebuild roster/inspector DOM if side panel is visible
    if (this.sidePanelEl.classList.contains('collapsed')) return;

    this.rosterCountEl.textContent = `${this.tank.creatures.length} / ${CONFIG.MAX_CREATURES} creatures`;
    this.clearDeadBtn.hidden = dead.length === 0;

    // Inspector Card
    const selected = this.tank.creatures.find((c) => c.id === this.tank.selectedCreatureId);
    if (!selected) {
      this.inspectorEl.classList.add('empty');
      this.inspectorEl.innerHTML =
        '<p class="muted">Select a creature in the tank or roster to inspect its stats.</p>';
    } else {
      this.inspectorEl.classList.remove('empty');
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

      this.inspectorEl.innerHTML = `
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
        <div class="inspector-actions">
          <button type="button" class="btn btn-danger btn-xs" data-action="remove-creature" data-id="${escapeHtml(selected.id)}">Remove</button>
        </div>
      `;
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
