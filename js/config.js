export const CONFIG = {
  // Simulation timing
  TICK_MS: 50, // 20 FPS, matching POC smoothness
  BASE_HUNGER_DRAIN_SECONDS: 86400, // 24 real hours for 100% -> 0% at 1x (same as POC)
  MAX_OFFLINE_CATCHUP_SEC: 7 * 86400, // Cap offline catch-up at 7 days
  OFFLINE_STEP_SEC: 60, // Coarse step size for offline catch-up
  AUTOSAVE_INTERVAL_TICKS: 40, // Save every 2s

  // Speed presets
  SPEEDS: [0, 1, 10, 60, 300],
  DEFAULT_SPEED: 1,

  // Tank grid sizing constraints
  MIN_COLS: 72,
  MAX_COLS: 180,
  MIN_ROWS: 26,
  MAX_ROWS: 54,
  BASE_FONT_SIZE: 13.5,
  MIN_FONT_SIZE: 7.2,

  // Ecosystem limits
  MAX_CREATURES: 24,
  MAX_FOODS: 36,
  MAX_ALGAE: 14,
  MAX_BUBBLES: 90,
  MAX_EVENTS: 24,

  // Growth & predation mechanics
  GROWTH_MIN_HUNGER_RATIO: 0.30, // Must be at least 30% fed to grow
  GROWTH_JITTER: 0.25, // +/- 25% random jitter per creature per stage
  PREY_FLEE_RADIUS: 18, // Distance at which smaller fish detect a hunting predator
  FOOD_LIFETIME_SEC: 900, // Expiring foods (flakes, pellets) dissolve after 15 sim minutes
  ALGAE_SPREAD_BASE_SEC: 1800, // Uneaten settled algae reproduces ~every 30 sim min (+/-25% jitter)

  // Storage key
  STORAGE_KEY: 'ascii_fish_tank_v1',
};

export const STAGE_NAMES = ['Juvenile', 'Adult', 'Elder'];

export const CREATURE_NAMES = {
  guppy: ['Pip', 'Zip', 'Glint', 'Spark', 'Lumi', 'Nibble', 'Flick', 'Azure', 'Dot', 'Fizz'],
  goldfish: ['Sunny', 'Mochi', 'Clementine', 'Nugget', 'Koi', 'Amber', 'Pebble', 'Marmalade', 'Sol', 'Yuzu'],
  jellyfish: ['Aurelia', 'Nova', 'Nebula', 'Vesper', 'Lyra', 'Astra', 'Glow', 'Drift', 'Celeste', 'Lumen'],
  catfish: ['Whiskers', 'Moss', 'Barnaby', 'Muddy', 'Scuttle', 'Bramble', 'Otto', 'Clover', 'Pebbles', 'Sprout'],
  shark: ['Finn', 'Mako', 'Riptide', 'Vex', 'Cobalt', 'Shadow', 'Bolt', 'Kira', 'Surge', 'Nautilus'],
};
