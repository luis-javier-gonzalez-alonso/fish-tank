import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_FEATURES } from '../js/config.js';
import { SPECIES } from '../js/species.js';
import { FOOD_ORDER, FOOD_TYPES } from '../js/foods.js';
import { getStageDef } from '../js/creature.js';
import { Tank } from '../js/tank.js';
import { AsciiRenderer } from '../js/renderer.js';

test('all species (including extra species) render cleanly across all stages alive & dead', () => {
  const pre = { innerHTML: '' };
  const renderer = new AsciiRenderer(pre);

  for (const sp of Object.values(SPECIES)) {
    for (let stage = 0; stage < sp.stages.length; stage++) {
      const tank = new Tank(96, 32);
      const c = tank.addCreature(sp.id, { stage, x: 48, y: 15, silent: true });
      renderer.render(tank, 10);
      assert.equal(pre.innerHTML.split('\n').length, 32);

      // Multi-color off also renders cleanly
      tank.setFeature('multiColorSprites', false);
      renderer.render(tank, 16);

      c.alive = false;
      renderer.render(tank, 24);
      assert.equal(pre.innerHTML.split('\n').length, 32);
    }
  }
});

test('renderer reuses buffers across ticks and reallocates cleanly on resize', () => {
  const pre = { innerHTML: '' };
  const renderer = new AsciiRenderer(pre);
  const tank = new Tank(80, 28);
  tank.initStarterEcosystem();

  renderer.render(tank, 1);
  const gridRef = renderer.grid;
  renderer.render(tank, 2);
  assert.strictEqual(renderer.grid, gridRef, 'Grid buffer should be reused when size unchanged');

  tank.resize(100, 34);
  renderer.render(tank, 3);
  assert.notStrictEqual(renderer.grid, gridRef, 'Grid buffer should reallocate after resize');
  assert.equal(pre.innerHTML.split('\n').length, 34);
});

test('growth over time applies random jitter per creature', () => {
  const tank = new Tank(90, 32);
  const guppies = [];
  for (let i = 0; i < 6; i++) {
    guppies.push(tank.addCreature('guppy', { stage: 0, silent: true }));
  }
  const uniqueTimers = new Set(guppies.map((g) => g.nextStageSec));
  assert.ok(uniqueTimers.size > 1, 'Growth timers should vary due to jitter');

  tank.speed = 300;
  for (let tick = 1; tick <= 1100; tick++) {
    if (tick % 40 === 0) {
      for (const g of tank.creatures) g.hunger = getStageDef(g).maxHunger;
    }
    tank.step(0.05, tick);
  }
  const grown = tank.creatures.filter((g) => g.stage >= 1).length;
  assert.ok(grown >= 3, `Expected fed guppies to grow (got ${grown}/6)`);
});

test('desperation predation triggers only when starving hard with no preferred food', () => {
  // Well-fed predator must not hunt
  const t1 = new Tank(80, 30);
  const shark1 = t1.addCreature('shark', { stage: 1, x: 40, y: 15, silent: true });
  t1.addCreature('guppy', { stage: 0, x: 41, y: 15, silent: true });
  shark1.hunger = getStageDef(shark1).maxHunger * 0.8;
  t1.step(0.05, 1);
  assert.notEqual(shark1.state, 'hunting');
  assert.equal(t1.creatures.length, 2);

  // Starving predator WITH preferred food prioritizes food over other fish
  shark1.hunger = getStageDef(shark1).maxHunger * 0.15;
  t1.dropFood('pellets', 50, 15);
  t1.step(0.05, 2);
  assert.equal(shark1.state, 'foraging');

  // Starving predator with NO preferred food hunts and consumes smaller tier
  const t2 = new Tank(80, 30);
  const shark2 = t2.addCreature('shark', { stage: 1, x: 40, y: 15, silent: true });
  t2.addCreature('guppy', { stage: 0, x: 41, y: 15, silent: true });
  shark2.hunger = getStageDef(shark2).maxHunger * 0.15;
  for (let tick = 1; tick <= 30 && t2.creatures.length > 1; tick++) {
    t2.step(0.05, tick);
  }
  assert.equal(t2.creatures.length, 1);
  assert.ok(shark2.hunger > getStageDef(shark2).maxHunger * 0.25);
});

test('food expiration and algaeReproduction feature flag work correctly', () => {
  // Algae reproduction ENABLED
  const tOn = new Tank(90, 32);
  tOn.setFeature('algaeReproduction', true);
  tOn.dropFood('flakes', 30, 5);
  tOn.dropFood('pellets', 40, 5);
  tOn.dropFood('minnows', 50, 14);
  tOn.dropFood('algae', 60, 29.9, { settled: true });
  tOn.speed = 300;
  for (let k = 1; k <= 320; k++) tOn.step(0.05, k);

  assert.equal(tOn.foods.filter((f) => f.type === 'flakes').length, 0);
  assert.equal(tOn.foods.filter((f) => f.type === 'pellets').length, 0);
  assert.equal(tOn.foods.filter((f) => f.type === 'minnows').length, 1);
  assert.ok(tOn.foods.filter((f) => f.type === 'algae').length >= 2, 'Algae reproduces when flag enabled');

  // Algae reproduction DISABLED
  const tOff = new Tank(90, 32);
  tOff.setFeature('algaeReproduction', false);
  tOff.dropFood('algae', 60, 29.9, { settled: true });
  tOff.speed = 300;
  for (let k = 1; k <= 320; k++) tOff.step(0.05, k);
  assert.equal(tOff.foods.filter((f) => f.type === 'algae').length, 1, 'Algae does not reproduce when flag disabled');
});

test('minnows enter from side edge and move to calculated target before roaming', () => {
  const tank = new Tank(90, 32);
  tank.addCreature('jellyfish', { stage: 1, x: 45, y: 15, silent: true });
  tank.addSmartFood('minnows');

  const minnows = tank.foods.filter((f) => f.type === 'minnows');
  assert.equal(minnows.length, 2);
  for (const m of minnows) {
    assert.equal(m.entering, true);
    assert.ok(m.x <= 0 || m.x >= tank.cols);
  }
  tank.speed = 1;
  for (let k = 1; k <= 250; k++) tank.step(0.05, k);
  assert.ok(minnows.every((m) => !m.entering));
});

test('feature flags, normalized coords, facing dir, traits, and rename persist cleanly', () => {
  const wide = new Tank(160, 44);
  const fish = wide.addCreature('goldfish', { stage: 1, x: 120, y: 22, dir: -1, trait: 'Playful', silent: true });
  assert.equal(wide.renameCreature(fish.id, 'Nemo'), true);
  wide.setFeature('algaeReproduction', false);
  wide.setFeature('bubblePlay', false);
  wide.setFeature('ambientAudio', true); // Should never auto-start audio on reload

  const saved = wide.toJSON();
  const compact = new Tank(80, 28);
  assert.equal(compact.loadFromJSON(saved), true);

  assert.equal(compact.isFeatureEnabled('algaeReproduction'), false);
  assert.equal(compact.isFeatureEnabled('bubblePlay'), false);
  assert.equal(compact.isFeatureEnabled('ambientAudio'), false, 'Audio resets to muted on reload');
  assert.equal(compact.isFeatureEnabled('naturalBreeding'), DEFAULT_FEATURES.naturalBreeding);

  const restored = compact.creatures[0];
  assert.equal(restored.name, 'Nemo');
  assert.equal(restored.dir, -1, 'Facing direction preserved');
  assert.equal(restored.trait, 'Playful', 'Trait preserved');
  // 120 / 160 = 0.75 -> 0.75 * 80 = 60 (normalized, not clamped to wall!)
  assert.ok(Math.abs(restored.x - 60) < 1, `Expected normalized x≈60, got ${restored.x}`);
});

test('ongoing auto day/night cycle shifts phase and keeps advancing automatically', () => {
  const tank = new Tank(90, 32);
  const noon = new Date('2026-06-01T14:00:00');
  assert.equal(tank.getResolvedTheme(noon), 'day');
  assert.equal(tank.getNextCycleTarget(noon).label, 'Night');

  tank.advanceToNextCycle(noon);
  assert.equal(tank.getResolvedTheme(noon), 'night');
  assert.equal(tank.getNextCycleTarget(noon).label, 'Day');

  const tenHoursLater = new Date('2026-06-02T00:00:00');
  assert.equal(tank.getResolvedTheme(tenHoursLater), 'day');
});

test('naturalBreeding flag spawns Juvenile fry only when enabled', () => {
  // Disabled
  const tOff = new Tank(90, 32);
  tOff.setFeature('naturalBreeding', false);
  const a0 = tOff.addCreature('guppy', { stage: 1, x: 40, y: 14, breedCooldownSec: 0, silent: true });
  const b0 = tOff.addCreature('guppy', { stage: 1, x: 42, y: 14, breedCooldownSec: 0, silent: true });
  a0.hunger = getStageDef(a0).maxHunger;
  b0.hunger = getStageDef(b0).maxHunger;
  tOff.speed = 300;
  for (let k = 1; k <= 200; k++) {
    a0.x = 40; b0.x = 42; a0.y = 14; b0.y = 14;
    a0.hunger = getStageDef(a0).maxHunger;
    b0.hunger = getStageDef(b0).maxHunger;
    tOff.step(0.05, k);
  }
  assert.equal(tOff.creatures.length, 2, 'No breeding when flag is off');

  // Enabled
  const tOn = new Tank(90, 32);
  tOn.setFeature('naturalBreeding', true);
  const a1 = tOn.addCreature('guppy', { stage: 1, x: 40, y: 14, breedCooldownSec: 0, silent: true });
  const b1 = tOn.addCreature('guppy', { stage: 1, x: 42, y: 14, breedCooldownSec: 0, silent: true });
  tOn.speed = 300;
  for (let k = 1; k <= 400 && tOn.creatures.length === 2; k++) {
    a1.x = 40; b1.x = 42; a1.y = 14; b1.y = 14;
    a1.hunger = getStageDef(a1).maxHunger;
    b1.hunger = getStageDef(b1).maxHunger;
    tOn.step(0.05, k);
  }
  assert.ok(tOn.creatures.length >= 3, 'Well-fed adult pair should spawn a Juvenile fry');
  assert.equal(tOn.creatures[2].stage, 0);
});

test('livingAtmosphere toggles sunbeams/night dust and FOOD_TYPES nutrition used offline', () => {
  const pre = { innerHTML: '' };
  const renderer = new AsciiRenderer(pre);
  const tank = new Tank(90, 32);
  tank.advanceToNextCycle(new Date('2026-06-01T22:00:00')); // shift to day
  const dayDate = new Date('2026-06-01T22:00:00');
  assert.equal(tank.getResolvedTheme(dayDate), 'day');

  tank.setFeature('livingAtmosphere', true);
  renderer.render(tank, 10);
  const withAtmo = pre.innerHTML;

  tank.setFeature('livingAtmosphere', false);
  renderer.render(tank, 10);
  const withoutAtmo = pre.innerHTML;
  assert.notEqual(withAtmo, withoutAtmo, 'livingAtmosphere toggle visibly affects rendered output');

  // Verify every food in FOOD_ORDER exists in FOOD_TYPES with numeric nutrition
  for (const id of FOOD_ORDER) {
    assert.ok(Number.isFinite(FOOD_TYPES[id].nutrition));
  }
});
