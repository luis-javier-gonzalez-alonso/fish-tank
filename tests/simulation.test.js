import test from 'node:test';
import assert from 'node:assert/strict';

import { CONFIG, CREATURE_NAMES, DEFAULT_FEATURES } from '../js/config.js';
import { SPECIES } from '../js/species.js';
import { FOOD_ORDER, FOOD_TYPES } from '../js/foods.js';
import { getStageDef, selectMajorityPrey } from '../js/creature.js';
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

  // Starving predator WITH preferred food (minnows) prioritizes food over other fish
  shark1.hunger = getStageDef(shark1).maxHunger * 0.15;
  t1.dropFood('minnows', 50, 15);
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

test('food durability, removal of pellets, random abundant flakes, and algaeReproduction flag', () => {
  assert.equal(FOOD_TYPES.pellets, undefined, 'Pellets should be removed');

  // Generous random flakes scatter
  const tScatter = new Tank(120, 34);
  tScatter.addCreature('guppy', { stage: 0, x: 10, y: 12, silent: true });
  tScatter.addSmartFood('flakes');
  const dropped = tScatter.foods.filter((f) => f.type === 'flakes');
  assert.equal(dropped.length, CONFIG.FLAKE_DROP_COUNT, 'Drops generous count of flakes');
  assert.ok(dropped.some((f) => f.x > 25), 'Flakes scatter randomly across tank rather than only over fish');

  // Durable flakes survive 30 sim min, expire after 90+ sim min; minnows & algae persist
  const tOn = new Tank(90, 32);
  tOn.timeOfDaySec = 11 * 3600; // Start at 11:00 AM (daytime)
  tOn.setFeature('algaeReproduction', true);
  tOn.dropFood('flakes', 30, 5);
  tOn.dropFood('minnows', 50, 14);
  tOn.dropFood('algae', 60, 29.9, { settled: true });
  tOn.speed = 60;
  for (let k = 1; k <= 600; k++) tOn.step(0.05, k); // 1800s (30m)
  assert.equal(tOn.foods.filter((f) => f.type === 'flakes').length, 1, 'Durable flakes survive 30 sim minutes');

  tOn.speed = 3600; // 1h/s (180s/tick)
  for (let k = 1; k <= 25; k++) tOn.step(0.05, k); // +4500s (total 6300s > 5400s)
  assert.equal(tOn.foods.filter((f) => f.type === 'flakes').length, 0, 'Flakes eventually dissolve after lifetime');
  assert.equal(tOn.foods.filter((f) => f.type === 'minnows').length, 1, 'Minnows never expire');

  // Balanced algae spreads over several sim hours (not instantaneously)
  tOn.speed = 43200; // 12h/s (2160s/tick)
  for (let k = 1; k <= 24; k++) tOn.step(0.05, k); // +14.4 sim hours
  assert.ok(tOn.foods.filter((f) => f.type === 'algae').length >= 2, 'Algae reproduces over multi-hour window');

  // Algae reproduction DISABLED
  const tOff = new Tank(90, 32);
  tOff.setFeature('algaeReproduction', false);
  tOff.dropFood('algae', 60, 29.9, { settled: true });
  tOff.speed = 43200;
  for (let k = 1; k <= 24; k++) tOff.step(0.05, k);
  assert.equal(tOff.foods.filter((f) => f.type === 'algae').length, 1, 'Algae does not reproduce when flag disabled');
});

test('autoFeedFlakes and autoFeedSmart feature flags supply needed food automatically', () => {
  // Verify exact evenly spaced speed presets: Pause, 1s/s, 1m/s, 10m/s, 1h/s, 12h/s
  assert.deepEqual(CONFIG.SPEEDS, [0, 1, 60, 600, 3600, 43200]);

  // autoFeedFlakes drops only flakes for hungry flake-eaters, NOT minnows for hungry sharks
  const tFlakes = new Tank(90, 32);
  tFlakes.setFeature('autoFeedFlakes', true);
  tFlakes.setFeature('autoFeedSmart', false);
  const guppy = tFlakes.addCreature('guppy', { stage: 0, x: 30, y: 12, silent: true });
  const shark = tFlakes.addCreature('shark', { stage: 0, x: 65, y: 16, silent: true });
  guppy.hunger = getStageDef(guppy).maxHunger * 0.35;
  shark.hunger = getStageDef(shark).maxHunger * 0.35;
  tFlakes.speed = 60;
  tFlakes.step(0.05, 1);
  assert.equal(tFlakes.foods.filter((f) => f.type === 'flakes').length, CONFIG.FLAKE_DROP_COUNT);
  assert.equal(tFlakes.foods.filter((f) => f.type === 'minnows').length, 0, 'autoFeedFlakes does not spawn minnows');

  // autoFeedSmart supplies all needed primary types (flakes + minnows + algae)
  const tSmart = new Tank(90, 32);
  tSmart.setFeature('autoFeedSmart', true);
  const g2 = tSmart.addCreature('guppy', { stage: 0, x: 25, y: 12, silent: true });
  const s2 = tSmart.addCreature('shark', { stage: 0, x: 65, y: 16, silent: true });
  const c2 = tSmart.addCreature('catfish', { stage: 0, x: 45, y: 28, silent: true });
  g2.hunger = getStageDef(g2).maxHunger * 0.35;
  s2.hunger = getStageDef(s2).maxHunger * 0.35;
  c2.hunger = getStageDef(c2).maxHunger * 0.35;
  tSmart.speed = 60;
  tSmart.step(0.05, 1);
  assert.ok(tSmart.foods.some((f) => f.type === 'flakes'), 'Smart autofeed drops flakes');
  assert.ok(tSmart.foods.some((f) => f.type === 'minnows'), 'Smart autofeed releases minnows');
  assert.ok(tSmart.foods.some((f) => f.type === 'algae'), 'Smart autofeed drops algae for bottom dwellers');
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

test('day/night cycle advances automatically with passing simulation time and supports Go to X', () => {
  const tank = new Tank(90, 32);
  tank.timeOfDaySec = 14 * 3600; // 14:00 -> day
  assert.equal(tank.getResolvedTheme(), 'day');
  assert.equal(tank.getNextCycleTarget().label, 'Night');

  // Advance 4.5 sim hours at 1h/s (90 ticks * 180s = 16200s -> 18:30 twilight)
  tank.speed = 3600;
  for (let k = 1; k <= 90; k++) tank.step(0.05, k);
  assert.equal(tank.getResolvedTheme(), 'twilight');

  // Advance another 3.5 sim hours (70 ticks -> 22:00 night)
  for (let k = 1; k <= 70; k++) tank.step(0.05, k);
  assert.equal(tank.getResolvedTheme(), 'night');
  assert.equal(tank.getNextCycleTarget().label, 'Day');

  // Manual shift jumps immediately to Day and continues advancing from there
  tank.advanceToNextCycle();
  assert.equal(tank.getResolvedTheme(), 'day');
  assert.equal(tank.getNextCycleTarget().label, 'Night');

  // Verify timeOfDaySec persists cleanly across save/load
  const restored = new Tank(90, 32);
  restored.loadFromJSON(tank.toJSON());
  assert.equal(restored.getResolvedTheme(), 'day');
});

test('12h/s rapid simulation stays biologically stable and visibly accelerates fish, food, bubbles, and seaweed', () => {
  const tank = new Tank(100, 32);
  tank.setFeature('autoFeedSmart', true);
  tank.setFeature('oldAgeDeath', true);
  tank.setFeature('autoCleanDead', true);
  tank.setFeature('naturalBreeding', true);
  tank.addCreature('guppy', { stage: 0, silent: true });
  tank.addCreature('guppy', { stage: 0, silent: true });
  tank.addCreature('shark', { stage: 0, silent: true });
  tank.addCreature('shark', { stage: 0, silent: true });

  // Compare visual pace: 1 tick at 1s/s vs 1 tick at 12h/s
  const tSlow = new Tank(100, 32);
  tSlow.spawnBubble(50, 25);
  tSlow.dropFood('flakes', 50, 5);
  tSlow.speed = 1;
  tSlow.step(0.05, 1);

  const tFast = new Tank(100, 32);
  tFast.spawnBubble(50, 25);
  tFast.dropFood('flakes', 50, 5);
  tFast.speed = 43200;
  tFast.step(0.05, 1);

  assert.ok(tFast.visualTick > tSlow.visualTick * 3, 'Seaweed/wave visualTick advances much faster at 12h/s');
  assert.ok(tFast.bubbles[0].y < tSlow.bubbles[0].y, 'Bubbles rise faster at 12h/s');
  assert.ok(tFast.foods[0].y > tSlow.foods[0].y, 'Flakes sink faster at 12h/s');

  tank.speed = 43200; // 12 hours per real second (400 ticks = 10 sim days)
  const seenThemes = new Set();
  for (let k = 1; k <= 400; k++) {
    tank.step(0.05, k);
    seenThemes.add(tank.getResolvedTheme());
  }
  assert.ok(seenThemes.has('day') && seenThemes.has('night'), 'Rapid 12h/s cycles through day and night');
  assert.ok(tank.creatures.filter((c) => c.alive && c.speciesId === 'guppy').length > 0, 'Guppies survive 10 days at 12h/s');
  assert.ok(tank.creatures.filter((c) => c.alive && c.speciesId === 'shark').length > 0, 'Sharks survive 10 days at 12h/s');

  // Verify clearTank (Reset button) wipes all fish, food, bubbles, effects, and resets days to 0
  tank.dropFood('algae', 40, 28, { settled: true });
  tank.spawnBubble(40, 20);
  tank.spawnEffect(40, 15, '♥', 'cr', 10);
  assert.ok(Math.floor(tank.elapsedSec / 86400) >= 9, 'Days passed accumulated before reset');

  tank.clearTank();
  assert.equal(tank.creatures.length, 0);
  assert.equal(tank.foods.length, 0);
  assert.equal(tank.bubbles.length, 0);
  assert.equal(tank.effects.length, 0);
  assert.equal(tank.elapsedSec, 0);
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
  tOn.speed = 600;
  for (let k = 1; k <= 1200 && tOn.creatures.length === 2; k++) {
    a1.x = 40; b1.x = 42; a1.y = 14; b1.y = 14;
    a1.hunger = getStageDef(a1).maxHunger;
    b1.hunger = getStageDef(b1).maxHunger;
    tOn.step(0.05, k);
  }
  assert.ok(tOn.creatures.length >= 4, 'Well-fed guppy pair spawns multi-offspring clutch (2-4 fry)');
  assert.equal(tOn.creatures[2].stage, 0);
  assert.equal(tOn.creatures[3].stage, 0);
});

test('livingAtmosphere toggles sunbeams/night dust and FOOD_TYPES nutrition used offline', () => {
  const pre = { innerHTML: '' };
  const renderer = new AsciiRenderer(pre);
  const tank = new Tank(90, 32);
  tank.timeOfDaySec = 11 * 3600; // daytime
  assert.equal(tank.getResolvedTheme(), 'day');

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

test('stage-scaled hunger endurance makes Elders last longer than Juveniles', () => {
  const tank = new Tank(90, 32);
  const juv = tank.addCreature('shark', { stage: 0, x: 30, y: 14, silent: true });
  const elder = tank.addCreature('shark', { stage: 2, x: 60, y: 14, silent: true });
  juv.hunger = getStageDef(juv).maxHunger;
  elder.hunger = getStageDef(elder).maxHunger;

  tank.setFeature('oldAgeDeath', false);
  tank.speed = 3600;
  // Advance 4 sim hours (80 ticks * 180s = 14400s) before Juvenile grows into Adult
  for (let k = 1; k <= 80; k++) tank.step(0.05, k);

  assert.equal(juv.stage, 0, 'Juvenile should still be stage 0 for direct comparison');
  const juvPct = juv.hunger / getStageDef(juv).maxHunger;
  const elderPct = elder.hunger / getStageDef(elder).maxHunger;
  assert.ok(elderPct > juvPct + 0.07, `Elder (${elderPct.toFixed(2)}) should retain more hunger reserve than Juvenile (${juvPct.toFixed(2)})`);
});

test('oldAgeDeath triggers by species lifespan with jitter and respects feature flag', () => {
  const t = new Tank(90, 32);
  const guppies = [];
  for (let i = 0; i < 6; i++) {
    guppies.push(t.addCreature('guppy', { stage: 2, silent: true }));
  }
  const uniqueLifespans = new Set(guppies.map((g) => g.maxLifespanSec));
  assert.ok(uniqueLifespans.size > 1, 'Lifespans should have random jitter');

  // With oldAgeDeath OFF, creature survives past maxLifespanSec
  const tImmortal = new Tank(90, 32);
  tImmortal.setFeature('oldAgeDeath', false);
  const gOff = tImmortal.addCreature('guppy', { stage: 2, ageSec: 10 * 86400, silent: true });
  gOff.hunger = getStageDef(gOff).maxHunger;
  tImmortal.speed = 1000;
  tImmortal.step(0.05, 1);
  assert.equal(gOff.alive, true, 'Creature should not die of old age when flag is disabled');

  // With oldAgeDeath ON, creature passes away peacefully once ageSec >= maxLifespanSec
  const tMortal = new Tank(90, 32);
  tMortal.setFeature('oldAgeDeath', true);
  tMortal.setFeature('autoCleanDead', false);
  const gOn = tMortal.addCreature('guppy', { stage: 2, silent: true });
  gOn.ageSec = gOn.maxLifespanSec + 10;
  gOn.hunger = getStageDef(gOn).maxHunger;
  tMortal.speed = 1;
  tMortal.step(0.05, 1);
  assert.equal(gOn.alive, false);
  assert.equal(gOn.causeOfDeath, 'old age');
});

test('autoCleanDead decomposes deceased fish automatically and lets scavengers clean sunken fish', () => {
  // Natural decomposition after DEAD_DECAY_SEC
  const tDecay = new Tank(90, 32);
  tDecay.setFeature('autoCleanDead', true);
  const deadFish = tDecay.addCreature('guppy', { stage: 0, alive: false, silent: true });
  assert.equal(tDecay.creatures.length, 1);
  tDecay.speed = 3600;
  for (let k = 1; k <= 90; k++) tDecay.step(0.05, k); // 16,200s > 14,400s (4h)
  assert.equal(tDecay.creatures.includes(deadFish), false, 'Dead fish auto-cleans after decay window');

  // When autoCleanDead is OFF, dead fish stays until manually cleared
  const tKeep = new Tank(90, 32);
  tKeep.setFeature('autoCleanDead', false);
  tKeep.addCreature('guppy', { stage: 0, alive: false, silent: true });
  tKeep.speed = 3600;
  for (let k = 1; k <= 90; k++) tKeep.step(0.05, k);
  assert.equal(tKeep.creatures.length, 1, 'Dead fish remains when autoCleanDead is off');

  // Bottom scavenger cleans up sunken dead fish
  const tScav = new Tank(90, 32);
  tScav.setFeature('autoCleanDead', true);
  const crab = tScav.addCreature('crab', { stage: 1, x: 40, y: 29, silent: true });
  crab.hunger = getStageDef(crab).maxHunger * 0.4;
  const sunken = tScav.addCreature('guppy', { stage: 0, x: 41, y: 29, alive: false, deadAgeSec: CONFIG.DEAD_FLOAT_SEC + 60, silent: true });
  tScav.speed = 1;
  for (let k = 1; k <= 20 && tScav.creatures.includes(sunken); k++) tScav.step(0.05, k);
  assert.equal(tScav.creatures.includes(sunken), false, 'Scavenger cleans sunken dead fish');
  assert.ok(crab.hunger > getStageDef(crab).maxHunger * 0.5, 'Scavenger gains nutrition from cleanup');
});

test('predators prioritize majority prey species over closer lone species and keep normal body color', () => {
  const tank = new Tank(100, 32);
  const shark = tank.addCreature('shark', { stage: 2, x: 50, y: 15, z: 0, silent: true });
  // Lone Goldfish right next to the shark (pop 1)
  const loneGoldfish = tank.addCreature('goldfish', { stage: 0, x: 53, y: 15, z: 0, silent: true });
  // Majority Neon Guppies farther away (pop 3)
  const g1 = tank.addCreature('guppy', { stage: 0, x: 72, y: 15, z: 0, silent: true });
  tank.addCreature('guppy', { stage: 0, x: 80, y: 15, z: 0, silent: true });
  tank.addCreature('guppy', { stage: 0, x: 85, y: 15, z: 0, silent: true });

  const chosen = selectMajorityPrey(shark, tank);
  assert.equal(chosen.id, g1.id, 'Predator should target nearest member of majority species instead of closer lone species');
  assert.notEqual(chosen.id, loneGoldfish.id);

  // Verify hunting shark does not switch its body color to ht
  shark.hunger = getStageDef(shark).maxHunger * 0.12;
  tank.step(0.05, 1);
  assert.equal(shark.state, 'hunting');

  const pre = { innerHTML: '' };
  const renderer = new AsciiRenderer(pre);
  renderer.render(tank, 7); // tick where blinking '!' is off so no 'ht' span appears at all
  assert.ok(pre.innerHTML.includes('class="sh"'), 'Hunting shark keeps normal sh body color');
  assert.ok(!pre.innerHTML.includes('class="ht"'), 'Hunting shark body does not turn ht red');
});

test('expanded name pools cover full 40-creature World Tank capacity without numeric suffixes', () => {
  for (const sp of Object.values(SPECIES)) {
    const pool = CREATURE_NAMES[sp.id];
    assert.ok(Array.isArray(pool) && new Set(pool).size >= CONFIG.WORLD_MAX_CREATURES, `${sp.id} needs >= ${CONFIG.WORLD_MAX_CREATURES} unique names`);

    const tank = new Tank(140, 40, { maxCreatures: CONFIG.WORLD_MAX_CREATURES });
    for (let i = 0; i < CONFIG.WORLD_MAX_CREATURES; i++) {
      const c = tank.addCreature(sp.id, { stage: 0, silent: true });
      assert.ok(c && !/\d/.test(c.name), `Expected non-numbered name for ${sp.id}, got "${c?.name}"`);
    }
    assert.equal(new Set(tank.creatures.map((c) => c.name)).size, CONFIG.WORLD_MAX_CREATURES);
  }
});

test('3D depthLayers scales and dims all species across Front/Mid/Back, prioritizes front hit-test, and flattens when disabled', () => {
  const pre = { innerHTML: '' };
  const renderer = new AsciiRenderer(pre);

  for (const sp of Object.values(SPECIES)) {
    for (let stage = 0; stage < sp.stages.length; stage++) {
      for (const z of [0, 1, 2]) {
        const tank = new Tank(96, 32);
        tank.setFeature('depthLayers', true);
        const c = tank.addCreature(sp.id, { stage, x: 48, y: 15, z, silent: true });
        tank.selectedCreatureId = c.id;
        renderer.render(tank, 12);
        assert.equal(pre.innerHTML.split('\n').length, 32);
        if (z === 1) assert.ok(pre.innerHTML.includes(' d1"'), `${sp.id} stage ${stage} at z=1 uses d1 class`);
        if (z === 2) assert.ok(pre.innerHTML.includes(' d2"'), `${sp.id} stage ${stage} at z=2 uses d2 class`);

        c.alive = false;
        renderer.render(tank, 20);
        assert.equal(pre.innerHTML.split('\n').length, 32);
      }
    }
  }

  // Front creature wins hit-test over overlapping back creature
  const tHit = new Tank(96, 32);
  tHit.setFeature('depthLayers', true);
  const backFish = tHit.addCreature('shark', { stage: 2, x: 48, y: 15, z: 2, silent: true });
  const frontFish = tHit.addCreature('goldfish', { stage: 1, x: 48, y: 15, z: 0, silent: true });
  const hit = tHit.hitTestCreature(48, 15);
  assert.equal(hit?.id, frontFish.id, 'Foreground creature should win clicks over background creature');
  assert.notEqual(hit?.id, backFish.id);

  // Disabling depthLayers flattens creatures to z=0 and removes d1/d2 classes
  tHit.setFeature('depthLayers', false);
  for (let k = 0; k < 25; k++) tHit.step(0.05);
  assert.equal(backFish.z, 0, 'Back creature flattens to z=0 when depthLayers is disabled');
  renderer.render(tHit, 10);
  assert.ok(!pre.innerHTML.includes(' d1"') && !pre.innerHTML.includes(' d2"'), 'No depth classes rendered when disabled');

  // Depth z persists across toJSON / loadFromJSON, and legacy saves without z default to 0
  const tSave = new Tank(96, 32);
  tSave.setFeature('depthLayers', true);
  tSave.addCreature('goldfish', { stage: 1, x: 40, y: 15, z: 2, silent: true });
  tSave.dropFood('algae', 50, 29.9, { settled: true, z: 1 });
  const snap = tSave.toJSON();
  assert.equal(snap.creatures[0].z, 2);
  assert.equal(snap.foods[0].z, 1);

  const tRestored = new Tank(96, 32);
  tRestored.loadFromJSON(snap);
  assert.equal(tRestored.creatures[0].z, 2);
  assert.equal(tRestored.foods[0].z, 1);

  delete snap.creatures[0].z;
  delete snap.foods[0].z;
  const tLegacy = new Tank(96, 32);
  tLegacy.loadFromJSON(snap);
  assert.equal(tLegacy.creatures[0].z, 0, 'Legacy creature save without z defaults to 0');
  assert.equal(tLegacy.foods[0].z, 0, 'Legacy food save without z defaults to 0');
});

test('avoidOverlap separates co-planar creatures while allowing cross-layer passage', () => {
  const setupPair = (depthOn, avoidOn, zA, zB) => {
    const t = new Tank(96, 32);
    t.setFeature('depthLayers', depthOn);
    t.setFeature('avoidOverlap', avoidOn);
    t.setFeature('playfulTag', false);
    t.setFeature('naturalBreeding', false);
    t.setFeature('personalities', false);
    const a = t.addCreature('goldfish', { stage: 1, x: 20, y: 15, z: zA, silent: true });
    const b = t.addCreature('goldfish', { stage: 1, x: 20.5, y: 15.2, z: zB, silent: true });
    a.targetX = 85; a.targetY = 15; a.decisionTimer = 999; a.phase = 0;
    b.targetX = 85; b.targetY = 15; b.decisionTimer = 999; b.phase = 0;
    for (let k = 0; k < 35; k++) t.step(0.05);
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  const distOn = setupPair(false, true, 0, 0);
  const distOff = setupPair(false, false, 0, 0);
  const distCrossLayer = setupPair(true, true, 0, 2);

  assert.ok(distOn > distOff + 2.5, `Expected avoidOverlap ON (${distOn.toFixed(2)}) > OFF (${distOff.toFixed(2)})`);
  assert.ok(distCrossLayer < distOn - 1.5, `Cross-layer fish (${distCrossLayer.toFixed(2)}) should pass without same-layer repulsion (${distOn.toFixed(2)})`);
});
