export type GameMode = 'pve' | 'eve' | 'pvp';
export type Difficulty = 'calm' | 'smart' | 'master';
export type FighterSide = 'blue' | 'red';
export type EveSpeed = 1 | 20;

export type GamePhase =
  | 'menu'
  | 'roundIntro'
  | 'fighting'
  | 'roundEnd'
  | 'matchEnd';

export type MoveId = 'jab' | 'cross' | 'roundhouse' | 'heavy' | 'sweep' | 'airKick';

export type FighterState =
  | 'idle'
  | 'walk'
  | 'jump'
  | 'guard'
  | 'attack'
  | 'dash'
  | 'hitstun'
  | 'guardBreak'
  | 'knockdown'
  | 'ko'
  | 'victory';

export interface MoveSpec {
  id: MoveId;
  startup: number;
  active: number;
  recovery: number;
  damage: number;
  chipDamage: number;
  postureDamage: number;
  staminaCost: number;
  range: number;
  minRange: number;
  hitY: number;
  hitHeight: number;
  hitstun: number;
  blockstun: number;
  knockbackX: number;
  knockbackY: number;
  lungeX: number;
  lungeAt: number;
  hitstop: number;
  isLow: boolean;
  isHeavy: boolean;
  isAerial: boolean;
  nextCombo?: MoveId;
  comboWindowStart?: number;
  arcStyle: 'jab' | 'cross' | 'roundhouse' | 'heavy' | 'sweep' | 'air';
}

export interface FighterInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  lightPressed: boolean;
  heavyPressed: boolean;
  dashPressed: boolean;
  jumpPressed: boolean;
}

export interface ClothNode {
  x: number;
  y: number;
  px: number;
  py: number;
}

export interface GhostEcho {
  x: number;
  y: number;
  facing: 1 | -1;
  dashDir: 1 | -1;
  state: FighterState;
  stateTime: number;
  moveId: MoveId | null;
  alpha: number;
  life: number;
  maxLife: number;
}

export interface Fighter {
  side: FighterSide;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  hp: number;
  trailHp: number;
  trailDelay: number;
  stamina: number;
  staminaRegenDelay: number;
  state: FighterState;
  stateTime: number;
  stateDuration: number;
  moveId: MoveId | null;
  moveHasHit: boolean;
  moveLungeDone: boolean;
  moveArcSpawned: boolean;
  comboQueued: boolean;
  bufferedAction: 'light' | 'heavy' | 'dash' | 'jump' | null;
  bufferTimer: number;
  guardStartTime: number;
  wasDown: boolean;
  parryFlash: number;
  hitFlash: number;
  dashDir: 1 | -1;
  invulnTimer: number;
  dashThroughTimer: number;
  hitHeavy: boolean;
  walkCycle: number;
  breathPhase: number;
  stepTimer: number;
  roundsWon: number;
  headbandA: ClothNode[];
  headbandB: ClothNode[];
  sash: ClothNode[];
  echoTimer: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  endSize: number;
  alpha: number;
  life: number;
  maxLife: number;
  tone: 'dark' | 'light' | 'mid';
  kind: 'dust' | 'droplet' | 'spark';
  gravity: number;
  drag: number;
  rotation: number;
  vRot: number;
}

export interface SlashArc {
  x: number;
  y: number;
  facing: 1 | -1;
  style: MoveSpec['arcStyle'];
  life: number;
  maxLife: number;
}

export interface ShockRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  lineWidth: number;
  life: number;
  maxLife: number;
  tone: 'light' | 'dark';
}

export interface ImpactSlash {
  x: number;
  y: number;
  angle: number;
  length: number;
  life: number;
  maxLife: number;
  tone: 'light' | 'dark';
}

export interface FloorScuff {
  x: number;
  width: number;
  alpha: number;
  life: number;
  maxLife: number;
}

export interface DustMote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
  alpha: number;
}

export interface Camera {
  x: number;
  y: number;
  zoom: number;
  shakeX: number;
  shakeY: number;
  shakeMag: number;
}

export interface GameConfig {
  mode: GameMode;
  difficulty: Difficulty;
  playerSide: FighterSide;
}

export interface HudSnapshot {
  phase: GamePhase;
  paused: boolean;
  round: number;
  timer: number;
  bannerText: string | null;
  bannerKey: number;
  winner: FighterSide | 'draw' | null;
  autoNextProgress: number;
  eveSpeed: EveSpeed;
  neuro: {
    generation: number;
    accuracy: number;
  };
  blue: {
    hp: number;
    trailHp: number;
    stamina: number;
    rounds: number;
    broken: boolean;
  };
  red: {
    hp: number;
    trailHp: number;
    stamina: number;
    rounds: number;
    broken: boolean;
  };
}

export const WORLD = {
  ARENA_HALF_WIDTH: 560,
  WALL_MARGIN: 38,
  MIN_SEPARATION: 56,
  GRAVITY: 2550,
  MOVE_SPEED_FWD: 365,
  MOVE_SPEED_BACK: 285,
  AIR_ACCEL: 1150,
  AIR_MAX_SPEED: 340,
  JUMP_VELOCITY: -940,
  DASH_SPEED: 880,
  DASH_DURATION: 0.22,
  DASH_COST: 26,
  PARRY_WINDOW: 0.145,
  BUFFER_WINDOW: 0.14,
  MAX_HP: 100,
  MAX_STAMINA: 100,
  STAMINA_REGEN: 32,
  ROUNDS_TO_WIN: 2,
  ROUND_DURATION: 60,
  AUTO_NEXT_DELAY: 3.2,
} as const;
