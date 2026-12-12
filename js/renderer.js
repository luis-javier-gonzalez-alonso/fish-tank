import { getVisualLayer } from './config.js';
import { SPECIES } from './species.js';
import { FOOD_TYPES } from './foods.js';
import { getSizeTier, getVisualStageDef } from './creature.js';

// Data-driven Jellyfish stage definitions (Stage 1 preserves exact POC silhouette & tentacles)
const JELLY_STAGES = [
  {
    tentacleOffsetX: -4,
    tentacleStartY: 1,
    dragScale: 0.9,
    waveFreq: 0.14,
    waveStep: 0.7,
    frames: [
      ['| \\ | / |', '( ) | ( )', " ' ) ( ' "],
      ['| \\ | / |', ' ) (|) ( ', " ' ( ) ' "],
    ],
    deadFrames: ['|  |  |  |', '|  |  |  |', "'  '  '  '"],
    contracted: {
      bell: [
        [-3, -2, '.-"""-.'],
        [-3, -1, '/     \\'],
        [-3, 0, '\\._._./'],
      ],
      glow: [[-1, -1, '.*.']],
    },
    relaxed: {
      bell: [
        [-4, -2, '_.-"""-._'],
        [-4, -1, '/       \\'],
        [-4, 0, '\\._._._./'],
      ],
      glowAlive: [[-1, -1, '.*.']],
      glowDead: [[-1, -1, '.x.']],
    },
    sparkles: [[0, -3, 0.12, 0, 0.1, '*']],
  },
  {
    tentacleOffsetX: -7,
    tentacleStartY: 2,
    dragScale: 1.15,
    waveFreq: 0.13,
    waveStep: 0.65,
    tipRow: { offsetX: -1, offsetY: 8, dragFactor: 7.8, waveOffset: -3.9, amp: 1.3, text: "' '" },
    frames: [
      [
        '|  \\   |   /  |',
        '(   )  |  (   )',
        ' ) (   |   ) ( ',
        '(   ) / \\ (   )',
        ' ) ( (   ) ) ( ',
        "  '   ) (   '  ",
      ],
      [
        '|  \\   |   /  |',
        ' ) (   |   ) ( ',
        '(   )  |  (   )',
        ' ) (  / \\  ) ( ',
        '(   ) ) ( (   )',
        "  '  (   )  '  ",
      ],
    ],
    deadFrames: [
      '|  |   |   |  |',
      '|  |   |   |  |',
      '|  |   |   |  |',
      '|  |  | |  |  |',
      "'  '  | |  '  '",
      "      ' '      ",
    ],
    topRow: [-5, -3, '_.-"""""-._'],
    contracted: {
      bell: [
        [-6, -2, ".'         '."],
        [-7, -1, '/             \\'],
        [-7, 0, '|             |'],
        [-7, 1, '\\._._._._._._./'],
      ],
      glow: [
        [-3, -2, '.'], [3, -2, '.'],
        [-4, -1, '.'], [0, -1, '*'], [4, -1, '.'],
        [-4, 0, '~'], [-2, 0, '~'], [0, 0, '~'], [2, 0, '~'], [4, 0, '~'],
      ],
    },
    relaxed: {
      bell: [
        [-7, -2, ".'           '."],
        [-8, -1, '/               \\'],
        [-9, 0, '|                 |'],
        [-8, 1, '\\._._._._._._._./'],
      ],
      glowAlive: [
        [-3, -2, '.'], [3, -2, '.'],
        [-4, -1, '.'], [0, -1, '*'], [4, -1, '.'],
        [-6, 0, '~'], [-3, 0, '~'], [0, 0, '~'], [3, 0, '~'], [6, 0, '~'],
      ],
      glowDead: [
        [-3, -2, '.'], [3, -2, '.'],
        [-4, -1, '.'], [0, -1, 'x'], [4, -1, '.'],
        [-6, 0, '.'], [-3, 0, '.'], [0, 0, '.'], [3, 0, '.'], [6, 0, '.'],
      ],
    },
    sparkles: [
      [0, -4, 0.11, 0, -0.35, '*'],
      [-7, -4, 0.09, 1.4, -0.2, '.'],
      [7, -4, 0.09, 3.1, -0.2, '.'],
      [-10, -2, 0.12, 2.2, -0.1, '.'],
      [10, -2, 0.12, 4.5, -0.1, '.'],
      [-9, 7, 0.10, 5.2, 0, '.'],
      [9, 7, 0.10, 0.8, 0, '.'],
    ],
  },
  {
    tentacleOffsetX: -9,
    tentacleStartY: 2,
    dragScale: 1.15,
    waveFreq: 0.12,
    waveStep: 0.6,
    frames: [
      [
        '|  \\   |   |   /  |',
        '(   )  |   |  (   )',
        ' ) (  / \\ / \\  ) ( ',
        '(   ) (   ) ( (   )',
        ' ) (   ) (   ) ) ( ',
        '(   ) (   ) ( (   )',
        "  '    ) (     '   ",
      ],
      [
        '|  \\   |   |   /  |',
        ' ) (   |   |   ) ( ',
        '(   ) / \\ / \\ (   )',
        ' ) (   ) (   ) ) ( ',
        '(   ) (   ) ( (   )',
        ' ) (   ) (   ) ) ( ',
        "  '   (   )    '   ",
      ],
    ],
    deadFrames: [
      '|  |   |   |   |  |',
      '|  |   |   |   |  |',
      '|  |   |   |   |  |',
      '|  |  | | | |  |  |',
      '|  |  | | | |  |  |',
      "'  '  | | | |  '  '",
      "      ' ' ' '      ",
    ],
    topRow: [-6, -3, '_.-"""""""-._'],
    contracted: {
      bell: [
        [-8, -2, ".'             '."],
        [-9, -1, '/                 \\'],
        [-9, 0, '|                 |'],
        [-9, 1, '\\._._._._._._._._./'],
      ],
      glow: [
        [-4, -2, '.'], [0, -2, '*'], [4, -2, '.'],
        [-5, -1, '.'], [-2, -1, '.'], [0, -1, '*'], [2, -1, '.'], [5, -1, '.'],
        [-6, 0, '~'], [-3, 0, '~'], [0, 0, '~'], [3, 0, '~'], [6, 0, '~'],
      ],
    },
    relaxed: {
      bell: [
        [-9, -2, ".'               '."],
        [-10, -1, '/                   \\'],
        [-11, 0, '|                     |'],
        [-10, 1, '\\._._._._._._._._._./'],
      ],
      glowAlive: [
        [-5, -2, '.'], [0, -2, '*'], [5, -2, '.'],
        [-6, -1, '.'], [-3, -1, '.'], [0, -1, '*'], [3, -1, '.'], [6, -1, '.'],
        [-8, 0, '~'], [-4, 0, '~'], [0, 0, '~'], [4, 0, '~'], [8, 0, '~'],
      ],
      glowDead: [
        [-5, -2, '.'], [0, -2, '.'], [5, -2, '.'],
        [-6, -1, '.'], [-3, -1, '.'], [0, -1, 'x'], [3, -1, '.'], [6, -1, '.'],
        [-8, 0, '.'], [-4, 0, '.'], [0, 0, '.'], [4, 0, '.'], [8, 0, '.'],
      ],
    },
    sparkles: [
      [0, -4, 0.11, 0, -0.4, '*'],
      [-8, -4, 0.10, 1.1, -0.2, '*'],
      [8, -4, 0.10, 2.9, -0.2, '*'],
      [-12, -1, 0.12, 2.0, -0.1, '.'],
      [12, -1, 0.12, 4.2, -0.1, '.'],
      [-11, 7, 0.09, 5.0, 0, '.'],
      [11, 7, 0.09, 0.7, 0, '.'],
    ],
  },
];

// Compact depth-scaled Jellyfish silhouettes for background planes (visStage -1 and -2)
const JELLY_MICRO = {
  tentacleOffsetX: -2,
  tentacleStartY: 1,
  dragScale: 0.55,
  waveFreq: 0.14,
  waveStep: 0.7,
  frames: [
    ['| | |', " ' ' "],
    ['\\ | /', " ' ' "],
  ],
  deadFrames: ['| | |', "' ' '"],
  contracted: {
    bell: [
      [-2, -1, '.-"-.'],
      [-2, 0, '\\._./'],
    ],
    glow: [[0, 0, '~']],
  },
  relaxed: {
    bell: [
      [-2, -1, '_.-._'],
      [-2, 0, '\\._./'],
    ],
    glowAlive: [[0, 0, '~']],
    glowDead: [[0, 0, 'x']],
  },
  sparkles: [[0, -2, 0.13, 0, 0.2, '.']],
};

const JELLY_DISTANT = {
  tentacleOffsetX: -1,
  tentacleStartY: 1,
  dragScale: 0.35,
  waveFreq: 0.15,
  waveStep: 0.7,
  frames: [
    ['| |'],
    ['\\ /'],
  ],
  deadFrames: ['| |'],
  contracted: {
    bell: [[-1, 0, '.-.']],
    glow: [[0, 0, '*']],
  },
  relaxed: {
    bell: [[-1, 0, '.-.']],
    glowAlive: [[0, 0, '*']],
    glowDead: [[0, 0, 'x']],
  },
  sparkles: [],
};

const ROCK_ART = ['  _.._  ', ' /    \\ '];
const CORAL_ART = [' \\|/ ', '  |  '];

function escapeChar(ch) {
  if (ch === '<') return '&lt;';
  if (ch === '>') return '&gt;';
  if (ch === '&') return '&amp;';
  return ch;
}

export class AsciiRenderer {
  constructor(preElement) {
    this.el = preElement;
    this.bufCols = 0;
    this.bufRows = 0;
    this.grid = [];
    this.classes = [];
    this.lines = [];
    this.orderBuf = [];
  }

  ensureBuffers(C, R) {
    if (this.bufCols === C && this.bufRows === R) {
      for (let y = 0; y < R; y++) {
        this.grid[y].fill(' ');
        this.classes[y].fill('');
      }
      return;
    }
    this.bufCols = C;
    this.bufRows = R;
    this.grid = Array.from({ length: R }, () => new Array(C).fill(' '));
    this.classes = Array.from({ length: R }, () => new Array(C).fill(''));
    this.lines = new Array(R);
  }

  render(tank, tickCount) {
    const C = tank.cols;
    const R = tank.rows;
    const theme = tank.getResolvedTheme();
    const useMultiColor = tank.isFeatureEnabled('multiColorSprites');
    const useAtmosphere = tank.isFeatureEnabled('livingAtmosphere');
    const depthEnabled = tank.isFeatureEnabled('depthLayers');

    this.ensureBuffers(C, R);
    const G = this.grid;
    const Z = this.classes;

    const put = (x, y, str, cls) => {
      const ix = Math.trunc(x);
      const iy = Math.trunc(y);
      if (iy < 0 || iy >= R) return;
      const rowG = G[iy];
      const rowZ = Z[iy];
      for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        if (ch !== ' ' && ix + i >= 0 && ix + i < C) {
          rowG[ix + i] = ch;
          rowZ[ix + i] = cls;
        }
      }
    };

    const putWater = (x, y, str, cls) => {
      const iy = Math.trunc(y);
      if (iy >= 1 && iy <= R - 2) {
        put(x, iy, str, cls);
      }
    };

    const putWaterAccent = (x, y, str, baseCls, accentMap, suffix = '') => {
      const ix = Math.trunc(x);
      const iy = Math.trunc(y);
      if (iy < 1 || iy > R - 2) return;
      const rowG = G[iy];
      const rowZ = Z[iy];
      for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        if (ch !== ' ' && ix + i >= 0 && ix + i < C) {
          rowG[ix + i] = ch;
          const cls = (accentMap && accentMap[ch]) || baseCls;
          rowZ[ix + i] = suffix ? `${cls}${suffix}` : cls;
        }
      }
    };

    // 1. Row 0: Clean animated water surface waves
    const waveChars = theme === 'day' ? '~-~ ' : theme === 'twilight' ? '~ ~ ' : '~ . ';
    const waveShift = Math.floor(tickCount / 5);
    const topG = G[0];
    const topZ = Z[0];
    for (let i = 0; i < C; i++) {
      topG[i] = waveChars[(i + waveShift) % waveChars.length];
      topZ[i] = 'wv';
    }

    // 2. Living Atmosphere: Daylight sunbeams, twilight glints, night bioluminescent plankton
    if (useAtmosphere) {
      if (theme === 'day') {
        const beamCount = Math.max(2, Math.floor(C / 32));
        const maxDepth = Math.min(11, Math.floor(R * 0.36));
        for (let b = 0; b < beamCount; b++) {
          const baseX = Math.floor(((b + 0.5) / beamCount) * C + Math.sin(tickCount * 0.02 + b) * 3);
          for (let d = 1; d < maxDepth; d++) {
            if ((d + b) % 2 === 0) {
              putWater(baseX + Math.floor(d * 0.7), d, '\\', 'ray');
            }
          }
        }
      } else if (theme === 'twilight') {
        const glintCount = Math.floor(C / 18);
        for (let i = 0; i < glintCount; i++) {
          const gx = (i * 23 + Math.floor(tickCount * 0.05)) % Math.max(4, C - 4) + 2;
          const gy = 1 + (i % 4);
          if (Math.sin(tickCount * 0.08 + i * 1.7) > 0.3) {
            putWater(gx, gy, '·', 'tw');
          }
        }
      } else {
        const speckCount = Math.floor(C / 16);
        for (let i = 0; i < speckCount; i++) {
          const sx = (i * 19 + Math.floor(tickCount * 0.08 + i * 3)) % Math.max(4, C - 4) + 2;
          const sy = 3 + ((i * 7 + Math.floor(Math.sin(tickCount * 0.04 + i) * 2)) % Math.max(4, R - 6));
          if (Math.sin(tickCount * 0.09 + i * 2.1) > 0.35) {
            putWater(sx, sy, '.', 'g');
          }
        }
      }
    }

    // 3. Sand floor (Row R - 1)
    const sandG = G[R - 1];
    const sandZ = Z[R - 1];
    for (let i = 0; i < C; i++) {
      sandG[i] = i % 3 ? '_' : '.';
      sandZ[i] = 's';
    }

    // Prepare creature render order once (dead first, then larger -> smaller)
    const ordered = this.orderBuf;
    ordered.length = tank.creatures.length;
    for (let i = 0; i < tank.creatures.length; i++) {
      ordered[i] = tank.creatures[i];
    }
    ordered.sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? 1 : -1;
      return getSizeTier(b) - getSizeTier(a);
    });

    // 4. Painter's algorithm passes: Back (2) -> Mid (1) -> Front (0), or flat (0) when disabled
    const layers = depthEnabled ? [2, 1, 0] : [0];
    let selectedCreature = null;

    for (let li = 0; li < layers.length; li++) {
      const layer = layers[li];
      const suffix = layer === 0 ? '' : layer === 1 ? ' d1' : ' d2';
      const dPut = suffix
        ? (x, y, str, cls) => putWater(x, y, str, `${cls}${suffix}`)
        : putWater;
      const dPutAccent = (x, y, str, baseCls, accentMap) =>
        putWaterAccent(x, y, str, baseCls, layer === 2 ? null : accentMap, suffix);

      // 4a. Floor rocks & coral
      for (let i = 0; i < tank.decor.length; i++) {
        const d = tank.decor[i];
        if (getVisualLayer(d, depthEnabled) !== layer) continue;
        const art = d.kind === 'rock' ? ROCK_ART : CORAL_ART;
        const cls = d.kind === 'rock' ? 'rk' : 'cr';
        for (let r = 0; r < art.length; r++) {
          dPut(d.x, R - 1 - art.length + r, art[r], cls);
        }
      }

      // 4b. Swaying seaweed stalks
      for (let i = 0; i < tank.seaweeds.length; i++) {
        const w = tank.seaweeds[i];
        if (getVisualLayer(w, depthEnabled) !== layer) continue;
        for (let h = 0; h < w.height; h++) {
          const sway = Math.round(Math.sin(tickCount * 0.065 + w.seed + h * 0.55));
          const ch = (h + Math.floor(tickCount / 10)) % 2 ? ')' : '(';
          dPut(w.x + sway, R - 2 - h, ch, 'p');
        }
      }

      // 4c. Rising bubbles
      for (let i = 0; i < tank.bubbles.length; i++) {
        const b = tank.bubbles[i];
        if (getVisualLayer(b, depthEnabled) !== layer) continue;
        const ch = layer === 2 ? '·' : layer === 1 ? (b.y < R * 0.3 ? 'o' : '.') : (b.y < R * 0.4 ? 'o' : '.');
        dPut(b.x, b.y, ch, 'bb');
      }

      // 4d. Foods
      for (let i = 0; i < tank.foods.length; i++) {
        const f = tank.foods[i];
        if (getVisualLayer(f, depthEnabled) !== layer) continue;
        const def = FOOD_TYPES[f.type];
        if (!def) continue;
        if (f.type === 'minnows') {
          const sprite = layer === 0
            ? (f.dir > 0 ? '><>' : '<><')
            : layer === 1
              ? (f.dir > 0 ? '·>' : '<·')
              : (f.dir > 0 ? '>' : '<');
          const offset = Math.floor(sprite.length / 2);
          dPut(Math.round(f.x) - offset, Math.round(f.y), sprite, def.colorClass);
        } else {
          const sym = def.symbols ? def.symbols[f.symbolIndex % def.symbols.length] : '*';
          dPut(Math.round(f.x), Math.round(f.y), sym, def.colorClass);
        }
      }

      // 4e. Creatures on this depth plane
      for (let i = 0; i < ordered.length; i++) {
        const c = ordered[i];
        if (getVisualLayer(c, depthEnabled) !== layer) continue;
        if (tank.selectedCreatureId === c.id) selectedCreature = c;

        if (c.speciesId === 'jellyfish') {
          this.drawJellyfish(c, tickCount, layer, dPut);
        } else {
          this.drawFish(c, tickCount, layer, useMultiColor, dPut, dPutAccent);
        }

        const visDef = getVisualStageDef(c, layer);
        const visStage = c.stage - layer;
        const ox = Math.round(c.x);
        const oy = Math.round(c.y);
        const topCueY = c.speciesId === 'jellyfish'
          ? oy - (visStage >= 0 ? 4 : visStage === -1 ? 2 : 1)
          : oy - visDef.halfH - 1;

        if (c.alive && c.state === 'hunting' && Math.floor(tickCount / 6) % 2 === 0) {
          dPut(ox, topCueY, '!', 'ht');
        } else if (c.alive && c.state === 'fleeing' && Math.floor(tickCount / 4) % 2 === 0) {
          dPut(ox, topCueY, '?', 'flx');
        } else if (c.alive && c.state === 'resting' && Math.floor(tickCount / 14) % 2 === 0) {
          dPut(ox + 1, topCueY, 'z', 't');
        } else if (c.alive && c.emote) {
          dPut(ox, topCueY, c.emote, c.emote === '♥' ? 'cr' : 'g');
        }
      }

      // 4f. Ephemeral micro-effects on this depth plane
      for (let i = 0; i < tank.effects.length; i++) {
        const ef = tank.effects[i];
        if (getVisualLayer(ef, depthEnabled) !== layer) continue;
        dPut(Math.round(ef.x), Math.round(ef.y), ef.ch, ef.cls);
      }
    }

    // 5. Selected creature corner brackets (always crisp foreground reticle sized to current visual sprite)
    if (selectedCreature) {
      const c = selectedCreature;
      const layer = getVisualLayer(c, depthEnabled);
      const visDef = getVisualStageDef(c, layer);
      const visStage = c.stage - layer;
      const ox = Math.round(c.x);
      const oy = Math.round(c.y);
      const bx = visDef.halfW + 1;
      const by = c.speciesId === 'jellyfish'
        ? (visStage >= 1 ? 4 : visStage === 0 ? 3 : visStage === -1 ? 2 : 1)
        : Math.max(1, visDef.halfH);
      putWater(ox - bx, oy - by, '┌', 'sel');
      putWater(ox + bx, oy - by, '┐', 'sel');
      putWater(ox - bx, oy + by, '└', 'sel');
      putWater(ox + bx, oy + by, '┘', 'sel');
    }

    // 10. Convert grid to run-length batched HTML spans
    const lines = this.lines;
    for (let y = 0; y < R; y++) {
      let out = '';
      let runCls = '';
      let runStr = '';
      const rowChars = G[y];
      const rowClasses = Z[y];

      for (let x = 0; x < C; x++) {
        const esc = escapeChar(rowChars[x]);
        const cls = rowClasses[x];
        if (cls !== runCls) {
          if (runStr) {
            out += runCls ? `<span class="${runCls}">${runStr}</span>` : runStr;
          }
          runCls = cls;
          runStr = esc;
        } else {
          runStr += esc;
        }
      }
      if (runStr) {
        out += runCls ? `<span class="${runCls}">${runStr}</span>` : runStr;
      }
      lines[y] = out;
    }

    this.el.innerHTML = lines.join('\n');
  }

  drawFish(c, tickCount, layer, useMultiColor, putW, putWAccent) {
    const sp = SPECIES[c.speciesId];
    const st = getVisualStageDef(c, layer);
    const ox = Math.round(c.x);
    const oy = Math.round(c.y);

    let sprite;
    if (!c.alive) {
      sprite = c.dir >= 0 ? st.deadRight : st.deadLeft;
    } else if (st.framesRight) {
      const frames = c.dir >= 0 ? st.framesRight : st.framesLeft;
      const frameIdx = Math.floor((tickCount + c.phase * 10) / 14) % frames.length;
      sprite = frames[frameIdx];
    } else {
      sprite = c.dir >= 0 ? st.right : st.left;
    }

    const baseCls = !c.alive ? 's' : sp.colorClass;
    const accentMap = c.alive && useMultiColor && layer < 2 ? sp.accentMap : null;

    const height = sprite.length;
    const width = sprite[0].length;
    const startX = ox - Math.floor(width / 2);
    const startY = oy - Math.floor(height / 2);

    for (let r = 0; r < height; r++) {
      if (accentMap) {
        putWAccent(startX, startY + r, sprite[r], baseCls, accentMap);
      } else {
        putW(startX, startY + r, sprite[r], baseCls);
      }
    }
  }

  drawJellyfish(c, k, layer, putW) {
    const visStage = c.stage - layer;
    const def = visStage >= 0
      ? JELLY_STAGES[Math.min(visStage, JELLY_STAGES.length - 1)]
      : visStage === -1
        ? JELLY_MICRO
        : JELLY_DISTANT;
    const ox = Math.round(c.x);
    const oy = Math.round(c.y);
    const alive = c.alive;
    const jc = alive ? 'j' : 's';
    const tc = alive ? 't' : 's';
    const gc = alive ? 'g' : 's';
    const ph = Math.floor(k / 8) % 2;
    const contracted = alive && c.pulseTimer > 5;

    // Tentacles
    if (!alive) {
      for (let r = 0; r < def.deadFrames.length; r++) {
        putW(ox + def.tentacleOffsetX, oy + def.tentacleStartY + r, def.deadFrames[r], 's');
      }
    } else {
      const frame = def.frames[ph];
      for (let r = 0; r < frame.length; r++) {
        const drag = r
          ? Math.round(-c.vx * (r + 1) * def.dragScale + Math.sin(k * def.waveFreq - r * def.waveStep + c.phase) * (0.35 + r * 0.16))
          : Math.round(-c.vx * 0.5);
        putW(ox + def.tentacleOffsetX + drag, oy + def.tentacleStartY + r, frame[r], tc);
      }
      if (def.tipRow) {
        const tip = def.tipRow;
        const tipDrag = Math.round(-c.vx * tip.dragFactor + Math.sin(k * def.waveFreq + tip.waveOffset + c.phase) * tip.amp);
        putW(ox + tip.offsetX + tipDrag, oy + tip.offsetY, tip.text, tc);
      }
    }

    // Bell top & body
    if (def.topRow) {
      putW(ox + def.topRow[0], oy + def.topRow[1], def.topRow[2], jc);
    }

    const pose = contracted ? def.contracted : def.relaxed;
    for (let i = 0; i < pose.bell.length; i++) {
      const [dx, dy, str] = pose.bell[i];
      putW(ox + dx, oy + dy, str, jc);
    }

    const glowList = contracted
      ? pose.glow
      : (alive ? pose.glowAlive : pose.glowDead);
    for (let i = 0; i < glowList.length; i++) {
      const [dx, dy, str] = glowList[i];
      putW(ox + dx, oy + dy, str, gc);
    }

    // Bioluminescent sparkles (enhanced when resonating near another jellyfish!)
    if (alive) {
      const thresholdBias = c.resonating ? -0.45 : 0;
      for (let i = 0; i < def.sparkles.length; i++) {
        const [dx, dy, freq, off, thresh, sym] = def.sparkles[i];
        if (Math.sin(k * freq + off + c.phase) > thresh + thresholdBias) {
          const ch = c.resonating && i % 2 === 0 ? '*' : sym;
          putW(ox + dx, oy + dy, ch, c.resonating && i % 2 === 1 ? 'j' : gc);
        }
      }
    }
  }
}
