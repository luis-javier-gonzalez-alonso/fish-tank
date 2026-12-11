export const SPECIES = {
  guppy: {
    id: 'guppy',
    name: 'Neon Guppy',
    icon: '🐟',
    diet: ['flakes'],
    colorClass: 'ng',
    metabolism: 1.05,
    desperationThreshold: 0, // Peaceful herbivore/planktivore, never hunts fish
    minHuntStage: 99,
    swimmingStyle: 'school',
    baseSpeed: 0.36,
    burstSpeed: 0.62,
    depthRange: [0.12, 0.78], // Fraction of water height
    stages: [
      {
        sizeTier: 1,
        maxHunger: 16,
        growthBaseSec: 3.5 * 3600, // ~3.5h at 1x (~42s at 300x)
        halfW: 2,
        halfH: 1,
        right: ['>°>'],
        left: ['<°<'],
        deadRight: ['>x>'],
        deadLeft: ['<x<'],
      },
      {
        sizeTier: 1,
        maxHunger: 20,
        growthBaseSec: 8 * 3600, // ~8h at 1x (~96s at 300x)
        halfW: 2,
        halfH: 1,
        right: ['><°>'],
        left: ['<°><'],
        deadRight: ['><x>'],
        deadLeft: ['<x><'],
      },
      {
        sizeTier: 2,
        maxHunger: 24,
        growthBaseSec: Infinity,
        halfW: 3,
        halfH: 1,
        right: ['><((°>'],
        left: ['<°))><'],
        deadRight: ['><((x>'],
        deadLeft: ['<x))><'],
      },
    ],
  },

  goldfish: {
    id: 'goldfish',
    name: 'Goldfish',
    icon: '🐠',
    diet: ['flakes', 'pellets', 'algae'],
    colorClass: 'gd',
    metabolism: 1.0,
    desperationThreshold: 0.16, // Only desperate when starving hard, and only as Elder
    minHuntStage: 2,
    swimmingStyle: 'cruise',
    baseSpeed: 0.27,
    burstSpeed: 0.48,
    depthRange: [0.15, 0.84],
    stages: [
      {
        sizeTier: 1,
        maxHunger: 20,
        growthBaseSec: 4.5 * 3600,
        halfW: 3,
        halfH: 1,
        right: ['>=(°>'],
        left: ['<°)=<'],
        deadRight: ['>=(x>'],
        deadLeft: ['<x)=<'],
      },
      {
        sizeTier: 2,
        maxHunger: 26,
        growthBaseSec: 11 * 3600,
        halfW: 4,
        halfH: 2,
        right: [
          '  ,-._ ',
          '>=(  °>',
          '  `-´  ',
        ],
        left: [
          ' _.-,  ',
          '<°  )=<',
          '  `-´  ',
        ],
        deadRight: [
          '  ,-._ ',
          '>=(  x>',
          '  `-´  ',
        ],
        deadLeft: [
          ' _.-,  ',
          '<x  )=<',
          '  `-´  ',
        ],
      },
      {
        sizeTier: 3,
        maxHunger: 34,
        growthBaseSec: Infinity,
        halfW: 5,
        halfH: 2,
        right: [
          '  _.-""-. ',
          '}>=(   ° >',
          '  `-.__.-´',
        ],
        left: [
          ' .-""-._  ',
          '< °   )=<{',
          '`-.__.-´  ',
        ],
        deadRight: [
          '  _.-""-. ',
          '}>=(   x >',
          '  `-.__.-´',
        ],
        deadLeft: [
          ' .-""-._  ',
          '< x   )=<{',
          '`-.__.-´  ',
        ],
      },
    ],
  },

  jellyfish: {
    id: 'jellyfish',
    name: 'Jellyfish',
    icon: '🪼',
    diet: ['minnows', 'pellets'],
    colorClass: 'j',
    metabolism: 1.0, // Matches POC's 24h full-to-empty decay
    desperationThreshold: 0.28, // Hunts smaller fish when hunger drops below 28% and no food available
    minHuntStage: 0,
    swimmingStyle: 'jellyfish',
    baseSpeed: 0.58,
    burstSpeed: 1.05,
    depthRange: [0.14, 0.78],
    stages: [
      {
        sizeTier: 2,
        maxHunger: 20,
        growthBaseSec: 5 * 3600,
        halfW: 6,
        halfH: 4,
        customRenderer: 'jellyfish',
      },
      {
        sizeTier: 3,
        maxHunger: 25, // Exact POC capacity
        growthBaseSec: 12 * 3600,
        halfW: 9,
        halfH: 6,
        customRenderer: 'jellyfish',
      },
      {
        sizeTier: 4,
        maxHunger: 35,
        growthBaseSec: Infinity,
        halfW: 11,
        halfH: 7,
        customRenderer: 'jellyfish',
      },
    ],
  },

  catfish: {
    id: 'catfish',
    name: 'Bottom Catfish',
    icon: '🐡',
    diet: ['algae', 'pellets', 'flakes'],
    colorClass: 'cf',
    metabolism: 0.85,
    desperationThreshold: 0, // Bottom scavenger, never hunts live fish
    minHuntStage: 99,
    swimmingStyle: 'bottom',
    baseSpeed: 0.24,
    burstSpeed: 0.44,
    depthRange: [0.76, 0.96],
    stages: [
      {
        sizeTier: 1,
        maxHunger: 20,
        growthBaseSec: 4.5 * 3600,
        halfW: 3,
        halfH: 1,
        right: ['~=<°='],
        left: ['=°>=~'],
        deadRight: ['~=<x='],
        deadLeft: ['=x>=~'],
      },
      {
        sizeTier: 2,
        maxHunger: 28,
        growthBaseSec: 11 * 3600,
        halfW: 4,
        halfH: 1,
        right: [
          ' .--._  ',
          '>=___°}=',
        ],
        left: [
          '  _.--. ',
          '={°___=<',
        ],
        deadRight: [
          ' .--._  ',
          '>=___x}=',
        ],
        deadLeft: [
          '  _.--. ',
          '={x___=<',
        ],
      },
      {
        sizeTier: 3,
        maxHunger: 36,
        growthBaseSec: Infinity,
        halfW: 6,
        halfH: 2,
        right: [
          '   _..--._ ',
          '}>(_____°}=',
          '   `-----´ ',
        ],
        left: [
          ' _.--.._   ',
          '={°_____)<{',
          ' `-----´   ',
        ],
        deadRight: [
          '   _..--._ ',
          '}>(_____x}=',
          '   `-----´ ',
        ],
        deadLeft: [
          ' _.--.._   ',
          '={x_____)<{',
          ' `-----´   ',
        ],
      },
    ],
  },

  shark: {
    id: 'shark',
    name: 'Reef Shark',
    icon: '🦈',
    diet: ['pellets', 'minnows'],
    colorClass: 'sh',
    metabolism: 1.15,
    desperationThreshold: 0.30, // Primary predator if neglected
    minHuntStage: 0,
    swimmingStyle: 'cruise',
    baseSpeed: 0.38,
    burstSpeed: 0.72,
    depthRange: [0.18, 0.82],
    stages: [
      {
        sizeTier: 2,
        maxHunger: 24,
        growthBaseSec: 6 * 3600,
        halfW: 4,
        halfH: 1,
        right: [
          '   /\\  ',
          '>-(__°>',
        ],
        left: [
          '  /\\   ',
          '<°__)-<',
        ],
        deadRight: [
          '   /\\  ',
          '>-(__x>',
        ],
        deadLeft: [
          '  /\\   ',
          '<x__)-<',
        ],
      },
      {
        sizeTier: 3,
        maxHunger: 34,
        growthBaseSec: 14 * 3600,
        halfW: 5,
        halfH: 2,
        right: [
          '    _/\\__ ',
          '\\__(____°>',
          '/   `---´ ',
        ],
        left: [
          '  __/\\_   ',
          '<°____)__/',
          ' `---´   \\',
        ],
        deadRight: [
          '    _/\\__ ',
          '\\__(____x>',
          '/   `---´ ',
        ],
        deadLeft: [
          '  __/\\_   ',
          '<x____)__/',
          ' `---´   \\',
        ],
      },
      {
        sizeTier: 4,
        maxHunger: 46,
        growthBaseSec: Infinity,
        halfW: 8,
        halfH: 2,
        right: [
          '      _/\\___    ',
          '\\   /       `-._',
          ' >=(________°__>',
          '/   \\______..--´',
        ],
        left: [
          '    ___/\\_      ',
          '_.-´       \\   /',
          '<__°________)=< ',
          '`--..______/   \\',
        ],
        deadRight: [
          '      _/\\___    ',
          '\\   /       `-._',
          ' >=(________x__>',
          '/   \\______..--´',
        ],
        deadLeft: [
          '    ___/\\_      ',
          '_.-´       \\   /',
          '<__x________)=< ',
          '`--..______/   \\',
        ],
      },
    ],
  },
};

export const SPECIES_LIST = Object.values(SPECIES);
