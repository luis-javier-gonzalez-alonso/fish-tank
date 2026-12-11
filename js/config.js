export const DEFAULT_FEATURES = {
  algaeReproduction: true,
  autoFeedFlakes: false,
  autoFeedSmart: false,
  oldAgeDeath: true,
  autoCleanDead: true,
  bubblePlay: true,
  playfulTag: true,
  predatorRespect: true,
  curiosityAndRest: true,
  cursorInteraction: true,
  personalities: true,
  multiColorSprites: true,
  livingAtmosphere: true,
  naturalBreeding: true,
  extraSpecies: true,
  ambientAudio: false, // Muted by default
};

export const FEATURE_META = [
  {
    group: 'Ecosystem & Feeding',
    items: [
      {
        key: 'algaeReproduction',
        label: 'Algae Reproduction',
        description: 'Uneaten settled algae slowly spreads along the sand floor (faster in daylight).',
      },
      {
        key: 'autoFeedFlakes',
        label: 'Auto-Feed Flakes',
        description: 'Automatically sprinkles flakes when flake-eating creatures get hungry.',
      },
      {
        key: 'autoFeedSmart',
        label: 'Smart Auto-Feed (All Types)',
        description: 'Automatically supplies whichever food type (flakes, minnows, algae) hungry creatures need.',
      },
      {
        key: 'naturalBreeding',
        label: 'Natural Breeding',
        description: 'Well-fed Adult/Elder same-species pairs reproduce at species-balanced rhythms.',
      },
      {
        key: 'oldAgeDeath',
        label: 'Natural Lifespan (Old Age)',
        description: 'Creatures live out species-specific lifespans (with random jitter) and pass away of old age.',
      },
      {
        key: 'autoCleanDead',
        label: 'Auto-Clean Deceased Fish',
        description: 'Deceased fish naturally decompose over time (or get cleaned up by bottom scavengers).',
      },
      {
        key: 'extraSpecies',
        label: 'Extra Relaxing Species',
        description: 'Enable adding Seahorses, Hermit Crabs, and Manta Rays to the tank.',
      },
    ],
  },
  {
    group: 'Interactions & Play',
    items: [
      {
        key: 'bubblePlay',
        label: 'Bubble Chasing & Play',
        description: 'Well-fed fish chase, pop, and surf upward through rising bubble streams.',
      },
      {
        key: 'playfulTag',
        label: 'Playful Tag & Loops',
        description: 'Fed fish of the same species initiate brief non-lethal playful chases.',
      },
      {
        key: 'predatorRespect',
        label: 'Respectful Predator Space',
        description: 'Smaller fish smoothly part ways as calm giants glide past.',
      },
      {
        key: 'curiosityAndRest',
        label: 'Curiosity, Naps & Resonance',
        description: 'Bottom dwellers nap by rocks, curious fish inspect newcomers, and night jellyfish glow in sync.',
      },
      {
        key: 'cursorInteraction',
        label: 'Cursor Ripples & Following',
        description: 'Moving the pointer leaves gentle ripples that curious fish follow and shy fish dodge.',
      },
      {
        key: 'personalities',
        label: 'Creature Personalities',
        description: 'Each creature has a subtle trait (Playful, Curious, Chill, Shy, Glutton) shaping its habits.',
      },
    ],
  },
  {
    group: 'Atmosphere & Polish',
    items: [
      {
        key: 'multiColorSprites',
        label: 'Multi-Color ASCII Accents',
        description: 'Highlight fins, whiskers, eyes, shells, and bioluminescent wingtips in distinct colors.',
      },
      {
        key: 'livingAtmosphere',
        label: 'Sunbeams & Air-Stone Bubbler',
        description: 'Daylight sunbeams, twilight shimmer, night plankton, and a rhythmic rock bubbler.',
      },
      {
        key: 'ambientAudio',
        label: 'Underwater Ambient Audio',
        description: 'Soft procedural underwater murmur and gentle bubble bloops (muted by default).',
      },
    ],
  },
];

export const TRAITS = ['Playful', 'Curious', 'Chill', 'Shy', 'Glutton'];

export const CONFIG = {
  // Simulation timing
  TICK_MS: 50, // 20 FPS, matching POC smoothness
  BASE_HUNGER_DRAIN_SECONDS: 86400, // 24 real hours
  MAX_OFFLINE_CATCHUP_SEC: 7 * 86400, // Cap offline catch-up at 7 days
  OFFLINE_STEP_SEC: 60, // Coarse step size for offline catch-up
  HIGH_SPEED_SUBSTEP_SEC: 180, // Max 3 sim min per biological substep at 1h/s & 1d/s
  AUTOSAVE_INTERVAL_TICKS: 40, // Save every 2s when active

  // Speed presets (sim seconds per real second): Pause, 1s/s, 1m/s, 10m/s, 1h/s, 12h/s
  SPEEDS: [0, 1, 60, 600, 3600, 43200],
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
  MAX_FOODS: 48,
  MAX_ALGAE: 14,
  MAX_BUBBLES: 100,
  MAX_EFFECTS: 48,

  // Growth, breeding, lifespan & predation mechanics
  GROWTH_MIN_HUNGER_RATIO: 0.30,
  GROWTH_JITTER: 0.25,
  LIFESPAN_JITTER: 0.20, // +/- 20% lifespan jitter per creature
  BREED_COOLDOWN_JITTER: 0.25, // +/- 25% breeding cooldown jitter
  BREED_PROXIMITY_RADIUS: 16, // Distance within which ready mates can breed
  COURTSHIP_RADIUS: 34, // Distance at which ready mates gently drift toward each other
  DEAD_FLOAT_SEC: 1.5 * 3600, // Floats ~1.5 sim hours before sinking for scavengers
  DEAD_DECAY_SEC: 4 * 3600, // Auto-decomposes cleanly after ~4 sim hours
  PREY_FLEE_RADIUS: 18,
  FLAKE_DROP_COUNT: 7, // Flakes sprinkled randomly per drop
  FLAKE_LIFETIME_SEC: 5400, // Durable flakes dissolve after 90 sim minutes
  AUTOFEED_HUNGER_THRESHOLD: 0.64, // Trigger autofeed when hunger dips below 64% (healthy breeding range)
  AUTOFEED_COOLDOWN_SEC: 600, // Minimum 10 sim minutes between auto-drops of same food type
  ALGAE_SPREAD_BASE_SEC: 4.5 * 3600, // Balanced algae doubling ~4.5 sim hours (+/-25% jitter, daylight boosted)

  // Storage key
  STORAGE_KEY: 'ascii_fish_tank_v1',
};

export const STAGE_NAMES = ['Juvenile', 'Adult', 'Elder'];

// Smooth visual pace multiplier so fish, food, bubbles, waves, and seaweed all accelerate evenly with speed
export function getVisualPaceScale(speed) {
  if (speed <= 0) return 0;
  if (speed <= 1) return 1;
  if (speed <= 60) return 1.65;
  if (speed <= 600) return 2.35;
  if (speed <= 3600) return 3.15;
  return 4.1;
}

export const CREATURE_NAMES = {
  guppy: ['Pip', 'Zip', 'Glint', 'Spark', 'Lumi', 'Nibble', 'Flick', 'Azure', 'Dot', 'Fizz'],
  goldfish: ['Sunny', 'Mochi', 'Clementine', 'Nugget', 'Koi', 'Amber', 'Pebble', 'Marmalade', 'Sol', 'Yuzu'],
  jellyfish: ['Aurelia', 'Nova', 'Nebula', 'Vesper', 'Lyra', 'Astra', 'Glow', 'Drift', 'Celeste', 'Lumen'],
  catfish: ['Whiskers', 'Moss', 'Barnaby', 'Muddy', 'Scuttle', 'Bramble', 'Otto', 'Clover', 'Pebbles', 'Sprout'],
  shark: ['Finn', 'Mako', 'Riptide', 'Vex', 'Cobalt', 'Shadow', 'Bolt', 'Kira', 'Surge', 'Nautilus'],
  seahorse: ['Coral', 'Sway', 'Breeze', 'Kelp', 'Tide', 'Reed', 'Pony', 'Wisp', 'Cove', 'Pearl'],
  crab: ['Pinch', 'Sheldon', 'Clack', 'Sandy', 'Nugget', 'Pebble', 'Snap', 'Rusty', 'Dune', 'Crumb'],
  manta: ['Glide', 'Skye', 'Zephyr', 'Mantle', 'Vela', 'Sora', 'Breeze', 'Horizon', 'Cloud', 'Halo'],
};
