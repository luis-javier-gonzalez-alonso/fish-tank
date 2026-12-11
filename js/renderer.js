import { SPECIES } from './species.js';
import { FOOD_TYPES } from './foods.js';
import { getSizeTier, getStageDef } from './creature.js';

// Classic POC Jellyfish tentacle frames (Stage 1 Adult)
const JELLY_TR0 = [
  '|  \\   |   /  |',
  '(   )  |  (   )',
  ' ) (   |   ) ( ',
  '(   ) / \\ (   )',
  ' ) ( (   ) ) ( ',
  "  '   ) (   '  ",
];
const JELLY_TR1 = [
  '|  \\   |   /  |',
  ' ) (   |   ) ( ',
  '(   )  |  (   )',
  ' ) (  / \\  ) ( ',
  '(   ) ) ( (   )',
  "  '  (   )  '  ",
];
const JELLY_DR = [
  '|  |   |   |  |',
  '|  |   |   |  |',
  '|  |   |   |  |',
  '|  |  | |  |  |',
  "'  '  | |  '  '",
  "      ' '      ",
];

// Stage 0 Juvenile Medusa tentacle frames
const JELLY_SM0 = [
  '| \\ | / |',
  '( ) | ( )',
  " ' ) ( ' ",
];
const JELLY_SM1 = [
  '| \\ | / |',
  ' ) (|) ( ',
  " ' ( ) ' ",
];
const JELLY_SM_DR = [
  '|  |  |  |',
  '|  |  |  |',
  "'  '  '  '",
];

// Stage 2 Elder Royal Jellyfish tentacle frames
const JELLY_LG0 = [
  '|  \\   |   |   /  |',
  '(   )  |   |  (   )',
  ' ) (  / \\ / \\  ) ( ',
  '(   ) (   ) ( (   )',
  ' ) (   ) (   ) ) ( ',
  '(   ) (   ) ( (   )',
  "  '    ) (     '   ",
];
const JELLY_LG1 = [
  '|  \\   |   |   /  |',
  ' ) (   |   |   ) ( ',
  '(   ) / \\ / \\ (   )',
  ' ) (   ) (   ) ) ( ',
  '(   ) (   ) ( (   )',
  ' ) (   ) (   ) ) ( ',
  "  '   (   )    '   ",
];
const JELLY_LG_DR = [
  '|  |   |   |   |  |',
  '|  |   |   |   |  |',
  '|  |   |   |   |  |',
  '|  |  | | | |  |  |',
  '|  |  | | | |  |  |',
  "'  '  | | | |  '  '",
  "      ' ' ' '      ",
];

const ROCK_ART = [
  '  _.._  ',
  ' /    \\ ',
];

const CORAL_ART = [
  ' \\|/ ',
  '  |  ',
];

function escapeChar(ch) {
  if (ch === '<') return '&lt;';
  if (ch === '>') return '&gt;';
  if (ch === '&') return '&amp;';
  return ch;
}

export class AsciiRenderer {
  constructor(preElement) {
    this.el = preElement;
  }

  render(tank, tickCount) {
    const C = tank.cols;
    const R = tank.rows;
    const theme = tank.getResolvedTheme();

    const G = Array.from({ length: R }, () => Array(C).fill(' '));
    const Z = Array.from({ length: R }, () => Array(C).fill(''));

    const put = (x, y, str, cls, opaque = false) => {
      const ix = Math.trunc(x);
      const iy = Math.trunc(y);
      if (iy < 0 || iy >= R) return;
      for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        if ((opaque || ch !== ' ') && ix + i >= 0 && ix + i < C) {
          G[iy][ix + i] = ch;
          Z[iy][ix + i] = ch === ' ' ? '' : cls;
        }
      }
    };

    const putWater = (x, y, str, cls) => {
      const iy = Math.trunc(y);
      if (iy >= 1 && iy <= R - 2) {
        put(x, iy, str, cls);
      }
    };

    // 1. Row 0: Surface waves & compact in-tank HUD
    const waveChars = theme === 'day' ? '~-~ ' : theme === 'twilight' ? '~ ~ ' : '~ . ';
    const waveShift = Math.floor(tickCount / 5);
    for (let i = 0; i < C; i++) {
      G[0][i] = waveChars[(i + waveShift) % waveChars.length];
      Z[0][i] = 'wv';
    }

    const days = Math.floor(tank.elapsedSec / 86400);
    const aliveCount = tank.creatures.filter((c) => c.alive).length;
    const hungryCount = tank.creatures.filter((c) => {
      if (!c.alive) return false;
      const st = getStageDef(c);
      return c.hunger / st.maxHunger <= 0.3;
    }).length;
    const phaseIcon = theme === 'day' ? 'DAY' : theme === 'twilight' ? 'DUSK' : 'NIGHT';
    const leftHud = ` DAY:${days}  ALIVE:${aliveCount} `;
    const rightHud = hungryCount > 0 ? ` ${phaseIcon} !${hungryCount} HUNGRY ` : ` ${phaseIcon} `;
    put(2, 0, leftHud, 'hd', true);
    if (C > leftHud.length + rightHud.length + 6) {
      put(C - rightHud.length - 2, 0, rightHud, hungryCount > 0 ? 'ht' : 'hd', true);
    }

    // 2. Subtle night bioluminescent dust or day light specks
    if (theme === 'night') {
      const speckCount = Math.floor(C / 16);
      for (let i = 0; i < speckCount; i++) {
        const sx = (i * 19 + Math.floor(tickCount * 0.08 + i * 3)) % Math.max(4, C - 4) + 2;
        const sy = 3 + ((i * 7 + Math.floor(Math.sin(tickCount * 0.04 + i) * 2)) % Math.max(4, R - 6));
        if (Math.sin(tickCount * 0.09 + i * 2.1) > 0.35) {
          putWater(sx, sy, '.', 'g');
        }
      }
    }

    // 3. Sand floor (Row R - 1)
    for (let i = 0; i < C; i++) {
      G[R - 1][i] = i % 3 ? '_' : '.';
      Z[R - 1][i] = 's';
    }

    // 4. Floor rocks & coral
    for (const d of tank.decor) {
      const art = d.kind === 'rock' ? ROCK_ART : CORAL_ART;
      const cls = d.kind === 'rock' ? 'rk' : 'cr';
      for (let r = 0; r < art.length; r++) {
        putWater(d.x, R - 1 - art.length + r, art[r], cls);
      }
    }

    // 5. Swaying seaweed stalks
    for (const w of tank.seaweeds) {
      for (let h = 0; h < w.height; h++) {
        const sway = Math.round(Math.sin(tickCount * 0.065 + w.seed + h * 0.55));
        const ch = (h + Math.floor(tickCount / 10)) % 2 ? ')' : '(';
        putWater(w.x + sway, R - 2 - h, ch, 'p');
      }
    }

    // 6. Rising bubbles
    for (const b of tank.bubbles) {
      putWater(b.x, b.y, b.y < R * 0.4 ? 'o' : '.', 'bb');
    }

    // 7. Foods
    for (const f of tank.foods) {
      const def = FOOD_TYPES[f.type];
      if (!def) continue;
      if (f.type === 'minnows') {
        putWater(Math.round(f.x) - 1, Math.round(f.y), f.dir > 0 ? '><>' : '<><', def.colorClass);
      } else {
        const sym = def.symbols ? def.symbols[f.symbolIndex % def.symbols.length] : '*';
        putWater(Math.round(f.x), Math.round(f.y), sym, def.colorClass);
      }
    }

    // 8. Creatures (draw dead first, then larger -> smaller so agile prey stays visible in front)
    const ordered = [...tank.creatures].sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? 1 : -1;
      return getSizeTier(b) - getSizeTier(a);
    });

    for (const c of ordered) {
      if (c.speciesId === 'jellyfish') {
        this.drawJellyfish(c, tickCount, putWater);
      } else {
        this.drawFish(c, putWater);
      }

      // Status micro-indicators
      const st = getStageDef(c);
      const ox = Math.round(c.x);
      const oy = Math.round(c.y);

      if (c.alive && c.state === 'hunting' && Math.floor(tickCount / 6) % 2 === 0) {
        const topY = c.speciesId === 'jellyfish' ? oy - 4 : oy - st.halfH - 1;
        putWater(ox, topY, '!', 'ht');
      } else if (c.alive && c.state === 'fleeing' && Math.floor(tickCount / 4) % 2 === 0) {
        putWater(ox, oy - st.halfH - 1, '?', 'flx');
      }

      // Selected creature corner brackets
      if (tank.selectedCreatureId === c.id) {
        const bx = st.halfW + 1;
        const by = c.speciesId === 'jellyfish' ? (c.stage === 0 ? 3 : 4) : Math.max(1, st.halfH);
        putWater(ox - bx, oy - by, '┌', 'sel');
        putWater(ox + bx, oy - by, '┐', 'sel');
        putWater(ox - bx, oy + by, '└', 'sel');
        putWater(ox + bx, oy + by, '┘', 'sel');
      }
    }

    // 9. Convert grid to batched HTML spans (fast POC technique)
    const lines = new Array(R);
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

  drawFish(c, putW) {
    const sp = SPECIES[c.speciesId];
    const st = getStageDef(c);
    const ox = Math.round(c.x);
    const oy = Math.round(c.y);

    let sprite;
    if (!c.alive) {
      sprite = c.dir >= 0 ? st.deadRight : st.deadLeft;
    } else {
      sprite = c.dir >= 0 ? st.right : st.left;
    }

    const cls = !c.alive ? 's' : c.state === 'hunting' ? 'ht' : sp.colorClass;
    const height = sprite.length;
    const width = sprite[0].length;
    const startX = ox - Math.floor(width / 2);
    const startY = oy - Math.floor(height / 2);

    for (let r = 0; r < height; r++) {
      putW(startX, startY + r, sprite[r], cls);
    }
  }

  drawJellyfish(c, k, putW) {
    const ox = Math.round(c.x);
    const oy = Math.round(c.y);
    const alive = c.alive;
    const jc = alive ? (c.state === 'hunting' ? 'ht' : 'j') : 's';
    const tc = alive ? 't' : 's';
    const gc = alive ? 'g' : 's';
    const ph = Math.floor(k / 8) % 2;
    const contracted = alive && c.pulseTimer > 5;

    if (c.stage === 0) {
      // Stage 0: Cute Juvenile Medusa
      if (!alive) {
        JELLY_SM_DR.forEach((s, r) => putW(ox - 4, oy + 1 + r, s, 's'));
      } else {
        (ph ? JELLY_SM1 : JELLY_SM0).forEach((s, r) => {
          const drag = Math.round(-c.vx * (r + 1) * 0.9 + Math.sin(k * 0.14 - r * 0.7 + c.phase) * 0.6);
          putW(ox - 4 + drag, oy + 1 + r, s, tc);
        });
      }

      if (contracted) {
        putW(ox - 3, oy - 2, '.-"""-.', jc);
        putW(ox - 3, oy - 1, '/     \\', jc);
        putW(ox - 1, oy - 1, '.*.', gc);
        putW(ox - 3, oy, '\\._._./', jc);
      } else {
        putW(ox - 4, oy - 2, '_.-"""-._', jc);
        putW(ox - 4, oy - 1, '/       \\', jc);
        putW(ox - 1, oy - 1, alive ? '.*.' : '.x.', gc);
        putW(ox - 4, oy, '\\._._._./', jc);
      }

      if (alive && Math.sin(k * 0.12 + c.phase) > 0.1) {
        putW(ox, oy - 3, '*', gc);
      }
      return;
    }

    if (c.stage === 1) {
      // Stage 1: Exact iconic POC Jellyfish
      if (!alive) {
        JELLY_DR.forEach((s, r) => putW(ox - 7, oy + 2 + r, s, 's'));
      } else {
        (ph ? JELLY_TR1 : JELLY_TR0).forEach((s, r) => {
          const drag = r
            ? Math.round(-c.vx * (r + 1) * 1.15 + Math.sin(k * 0.13 - r * 0.65 + c.phase) * (0.35 + r * 0.16))
            : Math.round(-c.vx * 0.5);
          putW(ox - 7 + drag, oy + 2 + r, s, tc);
        });
        putW(
          ox - 1 + Math.round(-c.vx * 7.8 + Math.sin(k * 0.13 - 3.9 + c.phase) * 1.3),
          oy + 8,
          "' '",
          tc,
        );
      }

      putW(ox - 5, oy - 3, '_.-"""""-._', jc);
      if (contracted) {
        putW(ox - 6, oy - 2, ".'         '.", jc);
        putW(ox - 3, oy - 2, '.', gc);
        putW(ox + 3, oy - 2, '.', gc);
        putW(ox - 7, oy - 1, '/             \\', jc);
        putW(ox - 4, oy - 1, '.', gc);
        putW(ox, oy - 1, '*', gc);
        putW(ox + 4, oy - 1, '.', gc);
        putW(ox - 7, oy, '|             |', jc);
        [-4, -2, 0, 2, 4].forEach((o) => putW(ox + o, oy, '~', gc));
        putW(ox - 7, oy + 1, '\\._._._._._._./', jc);
      } else {
        putW(ox - 7, oy - 2, ".'           '.", jc);
        putW(ox - 3, oy - 2, '.', gc);
        putW(ox + 3, oy - 2, '.', gc);
        putW(ox - 8, oy - 1, '/               \\', jc);
        putW(ox - 4, oy - 1, '.', gc);
        putW(ox, oy - 1, alive ? '*' : 'x', gc);
        putW(ox + 4, oy - 1, '.', gc);
        putW(ox - 9, oy, '|                 |', jc);
        [-6, -3, 0, 3, 6].forEach((o) => putW(ox + o, oy, alive ? '~' : '.', gc));
        putW(ox - 8, oy + 1, '\\._._._._._._._./', jc);
      }

      if (alive) {
        if (Math.sin(k * 0.11 + c.phase) > -0.35) {
          putW(ox, oy - 4, Math.sin(k * 0.16 + c.phase) > 0.2 ? '*' : '.', gc);
        }
        if (Math.sin(k * 0.09 + 1.4 + c.phase) > -0.2) putW(ox - 7, oy - 4, '.', gc);
        if (Math.sin(k * 0.09 + 3.1 + c.phase) > -0.2) putW(ox + 7, oy - 4, '.', gc);
        if (Math.sin(k * 0.12 + 2.2 + c.phase) > -0.1) putW(ox - 10, oy - 2, '.', gc);
        if (Math.sin(k * 0.12 + 4.5 + c.phase) > -0.1) putW(ox + 10, oy - 2, '.', gc);
        if (Math.sin(k * 0.1 + 5.2 + c.phase) > 0) putW(ox - 9, oy + 7, '.', gc);
        if (Math.sin(k * 0.1 + 0.8 + c.phase) > 0) putW(ox + 9, oy + 7, '.', gc);
      }
      return;
    }

    // Stage 2: Elder Royal Jellyfish
    if (!alive) {
      JELLY_LG_DR.forEach((s, r) => putW(ox - 9, oy + 2 + r, s, 's'));
    } else {
      (ph ? JELLY_LG1 : JELLY_LG0).forEach((s, r) => {
        const drag = r
          ? Math.round(-c.vx * (r + 1) * 1.15 + Math.sin(k * 0.12 - r * 0.6 + c.phase) * (0.4 + r * 0.18))
          : Math.round(-c.vx * 0.5);
        putW(ox - 9 + drag, oy + 2 + r, s, tc);
      });
    }

    putW(ox - 6, oy - 3, '_.-"""""""-._', jc);
    if (contracted) {
      putW(ox - 8, oy - 2, ".'             '.", jc);
      [-4, 0, 4].forEach((o) => putW(ox + o, oy - 2, o === 0 ? '*' : '.', gc));
      putW(ox - 9, oy - 1, '/                 \\', jc);
      [-5, -2, 2, 5].forEach((o) => putW(ox + o, oy - 1, '.', gc));
      putW(ox, oy - 1, '*', gc);
      putW(ox - 9, oy, '|                 |', jc);
      [-6, -3, 0, 3, 6].forEach((o) => putW(ox + o, oy, '~', gc));
      putW(ox - 9, oy + 1, '\\._._._._._._._._./', jc);
    } else {
      putW(ox - 9, oy - 2, ".'               '.", jc);
      [-5, 0, 5].forEach((o) => putW(ox + o, oy - 2, o === 0 ? '*' : '.', gc));
      putW(ox - 10, oy - 1, '/                   \\', jc);
      [-6, -3, 3, 6].forEach((o) => putW(ox + o, oy - 1, '.', gc));
      putW(ox, oy - 1, alive ? '*' : 'x', gc);
      putW(ox - 11, oy, '|                     |', jc);
      [-8, -4, 0, 4, 8].forEach((o) => putW(ox + o, oy, alive ? '~' : '.', gc));
      putW(ox - 10, oy + 1, '\\._._._._._._._._._./', jc);
    }

    if (alive) {
      if (Math.sin(k * 0.11 + c.phase) > -0.4) putW(ox, oy - 4, '*', gc);
      if (Math.sin(k * 0.1 + 1.1 + c.phase) > -0.2) putW(ox - 8, oy - 4, '*', gc);
      if (Math.sin(k * 0.1 + 2.9 + c.phase) > -0.2) putW(ox + 8, oy - 4, '*', gc);
      if (Math.sin(k * 0.12 + 2.0 + c.phase) > -0.1) putW(ox - 12, oy - 1, '.', gc);
      if (Math.sin(k * 0.12 + 4.2 + c.phase) > -0.1) putW(ox + 12, oy - 1, '.', gc);
      if (Math.sin(k * 0.09 + 5.0 + c.phase) > 0) putW(ox - 11, oy + 7, '.', gc);
      if (Math.sin(k * 0.09 + 0.7 + c.phase) > 0) putW(ox + 11, oy + 7, '.', gc);
    }
  }
}
