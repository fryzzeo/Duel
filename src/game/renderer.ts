import { MOVES } from './moves';
import {
  WORLD,
  type Camera,
  type ClothNode,
  type DustMote,
  type Fighter,
  type FighterSide,
  type FighterState,
  type FloorScuff,
  type GhostEcho,
  type ImpactSlash,
  type MoveId,
  type Particle,
  type ShockRing,
  type SlashArc,
} from './types';

export interface RenderScene {
  time: number;
  camera: Camera;
  blue: Fighter;
  red: Fighter;
  particles: Particle[];
  slashes: SlashArc[];
  rings: ShockRing[];
  impactSlashes: ImpactSlash[];
  scuffs: FloorScuff[];
  motes: DustMote[];
  echoes: GhostEcho[];
  contrastFlash: number;
}

interface Vec2 {
  x: number;
  y: number;
}

interface FighterPose {
  pelvis: Vec2;
  torsoTilt: number;
  headTilt: number;
  shoulderTwist: number;
  frontFoot: Vec2;
  backFoot: Vec2;
  frontHand: Vec2;
  backHand: Vec2;
  frontKneeBend: 1 | -1;
  backKneeBend: 1 | -1;
  frontElbowBend: 1 | -1;
  backElbowBend: 1 | -1;
  skirtFlare: number;
  wholeBodyAngle?: number;
  wholeBodyPivotY?: number;
}

interface FighterPalette {
  front: string;
  frontDark: string;
  back: string;
  backDark: string;
  torso: string;
  torsoShadow: string;
  lapel: string;
  hem: string;
  head: string;
  headShadow: string;
  band: string;
  ribbonA: string;
  ribbonB: string;
  sash: string;
  wrap: string;
  wrapShadow: string;
  rim: string;
  outline: string;
}

const PALETTES: Record<FighterSide, FighterPalette> = {
  blue: {
    front: '#1E50D8',
    frontDark: '#1438A0',
    back: '#12308A',
    backDark: '#0B1F5C',
    torso: '#1B49C8',
    torsoShadow: '#133494',
    lapel: '#0D256D',
    hem: '#163EB0',
    head: '#153BAE',
    headShadow: '#0D256E',
    band: '#0A1C54',
    ribbonA: '#2458E4',
    ribbonB: '#13369A',
    sash: '#1842B8',
    wrap: '#F2F2EF',
    wrapShadow: '#D0D0CC',
    rim: 'rgba(255, 255, 255, 0.28)',
    outline: 'rgba(8, 18, 52, 0.42)',
  },
  red: {
    front: '#C41E24',
    frontDark: '#8D1216',
    back: '#831116',
    backDark: '#570A0E',
    torso: '#B81B21',
    torsoShadow: '#841115',
    lapel: '#5E0B0F',
    hem: '#9E151B',
    head: '#9A151A',
    headShadow: '#660C10',
    band: '#4B080B',
    ribbonA: '#D2252B',
    ribbonB: '#861116',
    sash: '#AA181D',
    wrap: '#F2F2EF',
    wrapShadow: '#D0D0CC',
    rim: 'rgba(255, 255, 255, 0.26)',
    outline: 'rgba(54, 6, 9, 0.44)',
  },
};

const FLASH_PALETTE: FighterPalette = {
  front: '#F4F4F2',
  frontDark: '#E2E2DF',
  back: '#D8D8D4',
  backDark: '#C6C6C2',
  torso: '#F6F6F4',
  torsoShadow: '#E4E4E0',
  lapel: '#CECECA',
  hem: '#ECECE8',
  head: '#F6F6F4',
  headShadow: '#E2E2DE',
  band: '#D2D2CE',
  ribbonA: '#F4F4F2',
  ribbonB: '#DFDFDC',
  sash: '#ECECE8',
  wrap: '#FFFFFF',
  wrapShadow: '#E4E4E0',
  rim: 'rgba(255, 255, 255, 0.6)',
  outline: 'rgba(20, 20, 22, 0.25)',
};

const SILHOUETTE_DARK: FighterPalette = {
  front: '#161618',
  frontDark: '#161618',
  back: '#161618',
  backDark: '#161618',
  torso: '#161618',
  torsoShadow: '#161618',
  lapel: '#161618',
  hem: '#161618',
  head: '#161618',
  headShadow: '#161618',
  band: '#161618',
  ribbonA: '#161618',
  ribbonB: '#161618',
  sash: '#161618',
  wrap: '#161618',
  wrapShadow: '#161618',
  rim: 'rgba(0,0,0,0)',
  outline: 'rgba(0,0,0,0)',
};

const SILHOUETTE_REFLECT: FighterPalette = {
  front: '#5E5E62',
  frontDark: '#5E5E62',
  back: '#4C4C50',
  backDark: '#4C4C50',
  torso: '#5A5A5E',
  torsoShadow: '#525256',
  lapel: '#4A4A4E',
  hem: '#58585C',
  head: '#58585C',
  headShadow: '#4E4E52',
  band: '#4C4C50',
  ribbonA: '#5A5A5E',
  ribbonB: '#525256',
  sash: '#58585C',
  wrap: '#727276',
  wrapShadow: '#68686C',
  rim: 'rgba(0,0,0,0)',
  outline: 'rgba(0,0,0,0)',
};

const LIMB = {
  TORSO_LEN: 49,
  NECK_LEN: 14,
  THIGH: 44,
  SHIN: 43,
  UPPER_ARM: 33,
  FOREARM: 32,
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutQuad(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

function easeOutExpo(t: number): number {
  const c = clamp(t, 0, 1);
  return c === 1 ? 1 : 1 - Math.pow(2, -9 * c);
}

function lerpVec(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

function lerpPose(a: FighterPose, b: FighterPose, t: number): FighterPose {
  return {
    pelvis: lerpVec(a.pelvis, b.pelvis, t),
    torsoTilt: lerp(a.torsoTilt, b.torsoTilt, t),
    headTilt: lerp(a.headTilt, b.headTilt, t),
    shoulderTwist: lerp(a.shoulderTwist, b.shoulderTwist, t),
    frontFoot: lerpVec(a.frontFoot, b.frontFoot, t),
    backFoot: lerpVec(a.backFoot, b.backFoot, t),
    frontHand: lerpVec(a.frontHand, b.frontHand, t),
    backHand: lerpVec(a.backHand, b.backHand, t),
    frontKneeBend: t < 0.5 ? a.frontKneeBend : b.frontKneeBend,
    backKneeBend: t < 0.5 ? a.backKneeBend : b.backKneeBend,
    frontElbowBend: t < 0.5 ? a.frontElbowBend : b.frontElbowBend,
    backElbowBend: t < 0.5 ? a.backElbowBend : b.backElbowBend,
    skirtFlare: lerp(a.skirtFlare, b.skirtFlare, t),
    wholeBodyAngle: lerp(a.wholeBodyAngle ?? 0, b.wholeBodyAngle ?? 0, t),
    wholeBodyPivotY: lerp(a.wholeBodyPivotY ?? -40, b.wholeBodyPivotY ?? -40, t),
  };
}

function solveIK(root: Vec2, target: Vec2, len1: number, len2: number, bendDir: 1 | -1): Vec2 {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy) || 0.0001;
  const minDist = Math.abs(len1 - len2) + 0.05;
  const maxDist = len1 + len2 - 0.05;
  const d = clamp(rawDist, minDist, maxDist);

  const baseAngle = Math.atan2(dy, dx);
  const cosAngle = clamp((len1 * len1 + d * d - len2 * len2) / (2 * len1 * d), -1, 1);
  const offsetAngle = Math.acos(cosAngle);
  const jointAngle = baseAngle - bendDir * offsetAngle;

  return {
    x: root.x + Math.cos(jointAngle) * len1,
    y: root.y + Math.sin(jointAngle) * len1,
  };
}

function baseIdlePose(breath = 0): FighterPose {
  const bob = Math.sin(breath) * 2.2;
  const sway = Math.cos(breath * 0.5) * 1.4;
  return {
    pelvis: { x: sway * 0.4, y: -79 + bob },
    torsoTilt: 0.14 + Math.sin(breath) * 0.015,
    headTilt: -0.04,
    shoulderTwist: 6,
    frontFoot: { x: 24, y: 0 },
    backFoot: { x: -24, y: 0 },
    frontHand: { x: 38 + sway, y: -116 + bob * 1.1 },
    backHand: { x: 8 - sway * 0.4, y: -112 + bob },
    frontKneeBend: 1,
    backKneeBend: 1,
    frontElbowBend: -1,
    backElbowBend: -1,
    skirtFlare: 0.12,
  };
}

function sampleMovePose(moveId: MoveId, stateTime: number): FighterPose {
  const move = MOVES[moveId];
  const idle = baseIdlePose(0);
  const s = move.startup;
  const a = move.active;
  const r = move.recovery;

  const phaseBlend = (wind: FighterPose, peak: FighterPose, follow: FighterPose = peak): FighterPose => {
    if (stateTime < s) {
      const t = stateTime / s;
      if (t < 0.62) {
        return lerpPose(idle, wind, easeOutCubic(t / 0.62));
      }
      return lerpPose(wind, peak, easeInOutQuad((t - 0.62) / 0.38));
    }
    if (stateTime < s + a) {
      return lerpPose(peak, follow, (stateTime - s) / a);
    }
    const rt = clamp((stateTime - s - a) / r, 0, 1);
    return lerpPose(follow, idle, easeOutCubic(rt));
  };

  switch (moveId) {
    case 'jab': {
      const wind: FighterPose = {
        ...idle,
        pelvis: { x: -4, y: -78 },
        torsoTilt: 0.1,
        shoulderTwist: -4,
        frontHand: { x: 22, y: -116 },
        backHand: { x: 10, y: -114 },
      };
      const peak: FighterPose = {
        ...idle,
        pelvis: { x: 12, y: -76 },
        torsoTilt: 0.3,
        headTilt: -0.1,
        shoulderTwist: 13,
        frontFoot: { x: 34, y: 0 },
        backFoot: { x: -22, y: 0 },
        frontHand: { x: 86, y: -116 },
        backHand: { x: 6, y: -118 },
        skirtFlare: 0.35,
      };
      return phaseBlend(wind, peak);
    }

    case 'cross': {
      const wind: FighterPose = {
        ...idle,
        pelvis: { x: -6, y: -75 },
        torsoTilt: 0.04,
        shoulderTwist: -11,
        frontHand: { x: 40, y: -116 },
        backHand: { x: -16, y: -112 },
      };
      const peak: FighterPose = {
        ...idle,
        pelvis: { x: 18, y: -73 },
        torsoTilt: 0.42,
        headTilt: -0.16,
        shoulderTwist: 16,
        frontFoot: { x: 38, y: 0 },
        backFoot: { x: -26, y: 0 },
        frontHand: { x: 4, y: -114 },
        backHand: { x: 94, y: -110 },
        skirtFlare: 0.5,
      };
      return phaseBlend(wind, peak);
    }

    case 'roundhouse': {
      const wind: FighterPose = {
        ...idle,
        pelvis: { x: 4, y: -82 },
        torsoTilt: -0.16,
        headTilt: 0.12,
        shoulderTwist: -10,
        frontFoot: { x: 16, y: -52 },
        backFoot: { x: -6, y: 0 },
        frontHand: { x: 26, y: -120 },
        backHand: { x: -18, y: -108 },
        skirtFlare: 0.6,
      };
      const peak: FighterPose = {
        ...idle,
        pelvis: { x: 6, y: -84 },
        torsoTilt: -0.44,
        headTilt: 0.32,
        shoulderTwist: 10,
        frontFoot: { x: 98, y: -112 },
        backFoot: { x: -8, y: 0 },
        frontHand: { x: -26, y: -114 },
        backHand: { x: 24, y: -104 },
        frontKneeBend: -1,
        skirtFlare: 0.95,
      };
      const follow: FighterPose = {
        ...peak,
        frontFoot: { x: 94, y: -96 },
        torsoTilt: -0.34,
      };
      return phaseBlend(wind, peak, follow);
    }

    case 'heavy': {
      const wind: FighterPose = {
        ...idle,
        pelvis: { x: -18, y: -68 },
        torsoTilt: -0.14,
        headTilt: 0.18,
        shoulderTwist: -15,
        frontFoot: { x: 24, y: 0 },
        backFoot: { x: -34, y: 0 },
        frontHand: { x: 36, y: -108 },
        backHand: { x: -36, y: -96 },
        skirtFlare: 0.45,
      };
      const peak: FighterPose = {
        ...idle,
        pelvis: { x: 26, y: -69 },
        torsoTilt: 0.56,
        headTilt: -0.28,
        shoulderTwist: 16,
        frontFoot: { x: 48, y: 0 },
        backFoot: { x: -34, y: 0 },
        frontHand: { x: 10, y: -94 },
        backHand: { x: 104, y: -104 },
        skirtFlare: 0.85,
      };
      return phaseBlend(wind, peak);
    }

    case 'sweep': {
      const wind: FighterPose = {
        ...idle,
        pelvis: { x: -6, y: -48 },
        torsoTilt: 0.48,
        headTilt: -0.25,
        shoulderTwist: -8,
        frontFoot: { x: 14, y: 0 },
        backFoot: { x: -22, y: 0 },
        frontHand: { x: 22, y: -66 },
        backHand: { x: -18, y: -60 },
        skirtFlare: 0.7,
      };
      const peak: FighterPose = {
        ...idle,
        pelvis: { x: 12, y: -36 },
        torsoTilt: -0.32,
        headTilt: 0.36,
        shoulderTwist: 12,
        frontFoot: { x: 100, y: -8 },
        backFoot: { x: -20, y: 0 },
        frontHand: { x: -22, y: -12 },
        backHand: { x: 32, y: -68 },
        frontKneeBend: -1,
        skirtFlare: 0.9,
      };
      return phaseBlend(wind, peak);
    }

    case 'airKick': {
      const wind: FighterPose = {
        ...idle,
        pelvis: { x: -4, y: -84 },
        torsoTilt: 0.25,
        frontFoot: { x: 14, y: -42 },
        backFoot: { x: -18, y: -38 },
        frontHand: { x: 28, y: -116 },
        backHand: { x: -12, y: -110 },
        skirtFlare: 0.7,
      };
      const peak: FighterPose = {
        ...idle,
        pelvis: { x: 4, y: -80 },
        torsoTilt: -0.42,
        headTilt: 0.3,
        frontFoot: { x: 92, y: -42 },
        backFoot: { x: -26, y: -50 },
        frontHand: { x: -30, y: -104 },
        backHand: { x: 26, y: -102 },
        skirtFlare: 1.0,
      };
      return phaseBlend(wind, peak);
    }
  }
}

export function computeFighterPose(
  state: FighterState,
  stateTime: number,
  stateDuration: number,
  moveId: MoveId | null,
  breathPhase: number,
  walkCycle: number,
  vy: number,
  vx: number,
  facing: 1 | -1,
  dashDir: 1 | -1,
  hitHeavy: boolean
): FighterPose {
  const idle = baseIdlePose(breathPhase);

  switch (state) {
    case 'idle':
      return idle;

    case 'walk': {
      const movingFwd = Math.sign(vx || facing) === facing;
      const stride = movingFwd ? 27 : 21;
      const s1 = Math.sin(walkCycle);
      const s2 = Math.sin(walkCycle + Math.PI);
      const lift1 = Math.max(0, Math.cos(walkCycle)) * 12;
      const lift2 = Math.max(0, Math.cos(walkCycle + Math.PI)) * 12;
      const bob = Math.abs(Math.sin(walkCycle)) * -3.5;
      return {
        ...idle,
        pelvis: { x: movingFwd ? 5 : -4, y: -78 + bob },
        torsoTilt: movingFwd ? 0.24 : 0.04,
        headTilt: movingFwd ? -0.1 : 0.02,
        shoulderTwist: 6 + s1 * 4,
        frontFoot: { x: s1 * stride + 4, y: -lift1 },
        backFoot: { x: s2 * stride - 4, y: -lift2 },
        frontHand: { x: 38 - s1 * 6, y: -115 + bob },
        backHand: { x: 8 + s1 * 6, y: -112 + bob },
        skirtFlare: 0.36,
      };
    }

    case 'jump': {
      const rise = clamp(-vy / 900, -1, 1);
      if (rise > 0) {
        return {
          ...idle,
          pelvis: { x: 2, y: -88 },
          torsoTilt: 0.24,
          headTilt: -0.08,
          frontFoot: { x: 26, y: -28 },
          backFoot: { x: -24, y: -18 },
          frontHand: { x: 34, y: -130 },
          backHand: { x: -16, y: -120 },
          skirtFlare: 0.72,
        };
      }
      return {
        ...idle,
        pelvis: { x: 2, y: -82 },
        torsoTilt: 0.16,
        headTilt: 0.08,
        frontFoot: { x: 24, y: -12 },
        backFoot: { x: -26, y: -26 },
        frontHand: { x: 38, y: -118 },
        backHand: { x: -20, y: -122 },
        skirtFlare: 0.85,
      };
    }

    case 'guard': {
      const t = easeOutCubic(stateTime / 0.09);
      const guardPose: FighterPose = {
        ...idle,
        pelvis: { x: -8, y: -71 },
        torsoTilt: 0.06,
        headTilt: 0.1,
        shoulderTwist: -2,
        frontFoot: { x: 26, y: 0 },
        backFoot: { x: -28, y: 0 },
        frontHand: { x: 28, y: -128 },
        backHand: { x: 20, y: -122 },
        skirtFlare: 0.22,
      };
      return lerpPose(idle, guardPose, t);
    }

    case 'dash': {
      const isFwd = dashDir === facing;
      const t = clamp(stateTime / Math.max(0.01, stateDuration), 0, 1);
      const env = Math.sin(t * Math.PI);
      const peak: FighterPose = isFwd
        ? {
            ...idle,
            pelvis: { x: 18, y: -62 },
            torsoTilt: 0.68,
            headTilt: -0.42,
            shoulderTwist: 10,
            frontFoot: { x: 38, y: -4 },
            backFoot: { x: -46, y: -10 },
            frontHand: { x: 42, y: -86 },
            backHand: { x: -34, y: -92 },
            skirtFlare: 1.0,
          }
        : {
            ...idle,
            pelvis: { x: -16, y: -66 },
            torsoTilt: -0.34,
            headTilt: 0.28,
            shoulderTwist: -6,
            frontFoot: { x: 40, y: -8 },
            backFoot: { x: -38, y: 0 },
            frontHand: { x: 46, y: -108 },
            backHand: { x: -24, y: -96 },
            skirtFlare: 0.9,
          };
      return lerpPose(idle, peak, easeOutExpo(env));
    }

    case 'attack':
      return moveId ? sampleMovePose(moveId, stateTime) : idle;

    case 'hitstun': {
      const t = clamp(stateTime / Math.max(0.01, stateDuration), 0, 1);
      const snap = Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.5) * (1 - t * 0.55);
      const mag = hitHeavy ? 1.25 : 0.85;
      const recoil: FighterPose = {
        ...idle,
        pelvis: { x: -16 * mag, y: -74 },
        torsoTilt: -0.44 * mag,
        headTilt: -0.38 * mag,
        shoulderTwist: -10,
        frontFoot: { x: 26, y: 0 },
        backFoot: { x: -30, y: 0 },
        frontHand: { x: 22, y: -132 },
        backHand: { x: -34, y: -106 },
        skirtFlare: 0.72,
      };
      return lerpPose(idle, recoil, clamp(snap, 0, 1));
    }

    case 'guardBreak': {
      const sway = Math.sin(stateTime * 11) * 5;
      return {
        ...idle,
        pelvis: { x: -12 + sway * 0.4, y: -72 },
        torsoTilt: -0.32 + sway * 0.015,
        headTilt: 0.32,
        shoulderTwist: -12,
        frontFoot: { x: 26, y: 0 },
        backFoot: { x: -28, y: 0 },
        frontHand: { x: 44, y: -92 },
        backHand: { x: -42, y: -112 },
        skirtFlare: 0.55,
      };
    }

    case 'knockdown': {
      const fallen: FighterPose = {
        ...idle,
        pelvis: { x: -6, y: -14 },
        torsoTilt: -1.46,
        headTilt: 0.16,
        shoulderTwist: 2,
        frontFoot: { x: 64, y: -4 },
        backFoot: { x: 52, y: -10 },
        frontHand: { x: -38, y: -6 },
        backHand: { x: -68, y: -10 },
        frontKneeBend: -1,
        backKneeBend: -1,
        skirtFlare: 0.4,
      };
      const fallT = easeOutCubic(stateTime / 0.22);
      if (stateTime < 0.22) {
        const mid: FighterPose = {
          ...idle,
          pelvis: { x: -18, y: -56 },
          torsoTilt: -0.85,
          frontFoot: { x: 46, y: -18 },
          backFoot: { x: 18, y: -8 },
          frontHand: { x: -12, y: -84 },
          backHand: { x: -48, y: -72 },
          skirtFlare: 0.85,
        };
        return lerpPose(mid, fallen, fallT);
      }
      const remain = stateDuration - stateTime;
      if (remain < 0.28) {
        return lerpPose(fallen, idle, easeInOutQuad(1 - remain / 0.28));
      }
      return fallen;
    }

    case 'ko': {
      const fallen: FighterPose = {
        ...idle,
        pelvis: { x: -10, y: -12 },
        torsoTilt: -1.52,
        headTilt: -0.06,
        shoulderTwist: 0,
        frontFoot: { x: 68, y: -3 },
        backFoot: { x: 56, y: -8 },
        frontHand: { x: -34, y: -4 },
        backHand: { x: -74, y: -6 },
        frontKneeBend: -1,
        backKneeBend: -1,
        skirtFlare: 0.35,
      };
      const t = easeOutCubic(stateTime / 0.36);
      const tumble: FighterPose = {
        ...idle,
        pelvis: { x: -22, y: -68 },
        torsoTilt: -0.78,
        frontFoot: { x: 48, y: -28 },
        backFoot: { x: 20, y: -14 },
        frontHand: { x: 16, y: -122 },
        backHand: { x: -44, y: -96 },
        skirtFlare: 0.9,
      };
      return lerpPose(tumble, fallen, t);
    }

    case 'victory': {
      const bowCycle = Math.sin(clamp(stateTime / 0.9, 0, 1) * Math.PI);
      const calm: FighterPose = {
        ...idle,
        pelvis: { x: 0, y: -84 },
        torsoTilt: 0.02 + bowCycle * 0.26,
        headTilt: bowCycle * 0.18,
        shoulderTwist: 0,
        frontFoot: { x: 16, y: 0 },
        backFoot: { x: -16, y: 0 },
        frontHand: { x: 18, y: -78 + bowCycle * 8 },
        backHand: { x: -16, y: -80 + bowCycle * 8 },
        skirtFlare: 0.06,
      };
      return lerpPose(idle, calm, easeOutCubic(stateTime / 0.35));
    }
  }
}

export function getFighterAnchors(fighter: Fighter): { head: Vec2; waist: Vec2 } {
  const pose = computeFighterPose(
    fighter.state,
    fighter.stateTime,
    fighter.stateDuration,
    fighter.moveId,
    fighter.breathPhase,
    fighter.walkCycle,
    fighter.vy,
    fighter.vx,
    fighter.facing,
    fighter.dashDir,
    fighter.hitHeavy
  );
  const sinT = Math.sin(pose.torsoTilt);
  const cosT = Math.cos(pose.torsoTilt);
  const neckX = pose.pelvis.x + sinT * LIMB.TORSO_LEN;
  const neckY = pose.pelvis.y - cosT * LIMB.TORSO_LEN;
  const headAngle = pose.torsoTilt + pose.headTilt;
  const sinH = Math.sin(headAngle);
  const cosH = Math.cos(headAngle);
  const headX = neckX + sinH * (LIMB.NECK_LEN + 4);
  const headY = neckY - cosH * (LIMB.NECK_LEN + 4);
  const knotLocalX = headX + (-12.2 * cosH + 5.6 * sinH);
  const knotLocalY = headY + (-12.2 * sinH - 5.6 * cosH);
  const waistLocalX = pose.pelvis.x + (-10.2 * cosT + 1.8 * sinT);
  const waistLocalY = pose.pelvis.y + (-10.2 * sinT - 1.8 * cosT);

  return {
    head: {
      x: fighter.x + knotLocalX * fighter.facing,
      y: fighter.y + knotLocalY,
    },
    waist: {
      x: fighter.x + waistLocalX * fighter.facing,
      y: fighter.y + waistLocalY,
    },
  };
}

export class ArenaRenderer {
  private grainPattern: CanvasPattern | null = null;
  private grainCanvas: HTMLCanvasElement;

  constructor() {
    this.grainCanvas = this.createGrainCanvas();
  }

  private createGrainCanvas(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d');
    if (g) {
      const img = g.createImageData(128, 128);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = (Math.random() * 255) | 0;
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    }
    return c;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    scene: RenderScene
  ): void {
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';

    const { camera } = scene;
    const camX = camera.x + camera.shakeX;
    const camY = camera.y + camera.shakeY;
    const zoom = camera.zoom;

    // Position the floor at a monumental editorial ratio (~76% down)
    const floorScreenY = height * 0.775 - camY * zoom;

    this.drawBackdrop(ctx, width, height, camX, floorScreenY, zoom, scene.time);
    this.drawFloor(ctx, width, height, camX, floorScreenY, zoom, scene.scuffs);

    // Subtle atmospheric dust motes behind fighters
    this.drawMotes(ctx, width, height, camX, floorScreenY, zoom, scene.motes, scene.time);

    // World-space pass
    ctx.save();
    ctx.translate(width * 0.5, floorScreenY);
    ctx.scale(zoom, zoom);
    ctx.translate(-camX, 0);

    // Monochrome honed-stone reflections
    this.drawReflection(ctx, scene.blue);
    this.drawReflection(ctx, scene.red);

    // Ambient-occlusion floor contact shadows
    this.drawShadow(ctx, scene.blue);
    this.drawShadow(ctx, scene.red);

    // Dash long-exposure monochrome echoes
    for (const echo of scene.echoes) {
      this.drawEcho(ctx, echo);
    }

    // Fighters — draw attacker on top for clean strike readability
    const blueOnTop =
      scene.blue.state === 'attack' && scene.red.state !== 'attack';
    if (blueOnTop) {
      this.drawFighter(ctx, scene.red, false);
      this.drawFighter(ctx, scene.blue, false);
    } else {
      this.drawFighter(ctx, scene.blue, false);
      this.drawFighter(ctx, scene.red, false);
    }

    // Crisp monochrome VFX
    this.drawSlashArcs(ctx, scene.slashes);
    this.drawShockRings(ctx, scene.rings);
    this.drawImpactSlashes(ctx, scene.impactSlashes);
    this.drawParticles(ctx, scene.particles);

    ctx.restore();

    // Subtle crisp parry/KO contrast veil (pure white, never neon)
    if (scene.contrastFlash > 0.005) {
      ctx.fillStyle = `rgba(255, 255, 255, ${scene.contrastFlash * 0.32})`;
      ctx.fillRect(0, 0, width, height);
    }

    // Delicate optical vignette & fine-art film grain
    this.drawVignetteAndGrain(ctx, width, height);

    ctx.restore();
  }

  private drawBackdrop(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    floorY: number,
    zoom: number,
    time: number
  ): void {
    // 1. Alabaster-to-stone luminous gallery sky
    const skyGrad = ctx.createLinearGradient(0, 0, 0, Math.max(1, floorY));
    skyGrad.addColorStop(0, '#EFEFED');
    skyGrad.addColorStop(0.42, '#DFDFDC');
    skyGrad.addColorStop(0.84, '#CECECA');
    skyGrad.addColorStop(1, '#BFBFBB');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, floorY + 2);

    // 2. Soft diffused overhead skylight pool
    const skyLightX = w * 0.5 - camX * 0.12 * zoom;
    const skyLight = ctx.createRadialGradient(
      skyLightX,
      floorY * 0.14,
      10,
      skyLightX,
      floorY * 0.34,
      Math.max(w, h) * 0.65
    );
    skyLight.addColorStop(0, 'rgba(255, 255, 255, 0.56)');
    skyLight.addColorStop(0.45, 'rgba(255, 255, 255, 0.14)');
    skyLight.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = skyLight;
    ctx.fillRect(0, 0, w, floorY + 2);

    // 3. Far receding architectural piers (parallax 0.14)
    const farBase = w * 0.5 - camX * 0.14 * zoom;
    const farStep = 210 * zoom;
    ctx.fillStyle = 'rgba(182, 182, 178, 0.45)';
    for (let i = -5; i <= 5; i++) {
      if (i === 0) continue;
      const px = farBase + i * farStep;
      const pw = 58 * zoom;
      ctx.fillRect(px - pw * 0.5, 0, pw, floorY);
    }

    // 4. Center monumental Zen/Gallery Oculus (parallax 0.22)
    const ocX = w * 0.5 - camX * 0.22 * zoom;
    const ocR = Math.min(w, floorY) * 0.36;
    const ocY = floorY - ocR * 1.18;

    // Subtle recessed architectural monolith disc behind the oculus
    const frameGrad = ctx.createLinearGradient(ocX, ocY - ocR, ocX, ocY + ocR);
    frameGrad.addColorStop(0, 'rgba(252, 252, 250, 0.88)');
    frameGrad.addColorStop(0.65, 'rgba(238, 238, 235, 0.58)');
    frameGrad.addColorStop(1, 'rgba(210, 210, 206, 0.28)');
    ctx.beginPath();
    ctx.arc(ocX, ocY, ocR, 0, Math.PI * 2);
    ctx.fillStyle = frameGrad;
    ctx.fill();

    // Crisp hairline stone rim around oculus
    ctx.beginPath();
    ctx.arc(ocX, ocY, ocR + 1, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(128, 128, 124, 0.26)';
    ctx.lineWidth = Math.max(1, 1.4 * zoom);
    ctx.stroke();

    // Inner quiet concentric hairline ring
    ctx.beginPath();
    ctx.arc(ocX, ocY, ocR * 0.88, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(145, 145, 140, 0.14)';
    ctx.lineWidth = Math.max(1, 1 * zoom);
    ctx.stroke();

    // Subtle upper architectural horizontal beam framing the upper gallery
    const beamY = floorY - 410 * zoom;
    if (beamY > -40) {
      ctx.fillStyle = 'rgba(150, 150, 146, 0.22)';
      ctx.fillRect(0, beamY, w, 14 * zoom);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(0, beamY + 14 * zoom, w, Math.max(1, 1 * zoom));
    }

    // 5. Mid brutalist concrete colonnade pillars (parallax 0.40)
    const midBase = w * 0.5 - camX * 0.4 * zoom;
    const pillarOffsets = [-820, -520, -295, 295, 520, 820];
    for (const off of pillarOffsets) {
      const px = midBase + off * zoom;
      const pw = (Math.abs(off) === 295 ? 54 : 68) * zoom;
      if (px + pw < -40 || px - pw > w + 40) continue;

      const faceGrad = ctx.createLinearGradient(px - pw * 0.5, 0, px + pw * 0.5, 0);
      faceGrad.addColorStop(0, '#C4C4C0');
      faceGrad.addColorStop(0.14, '#ADADA9');
      faceGrad.addColorStop(0.76, '#9B9B97');
      faceGrad.addColorStop(0.77, '#82827E');
      faceGrad.addColorStop(1, '#787874');
      ctx.fillStyle = faceGrad;
      ctx.fillRect(px - pw * 0.5, 0, pw, floorY);

      // Subtle architectural vertical flute hairline
      ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.fillRect(px - pw * 0.5, 0, Math.max(1, 1.5 * zoom), floorY);

      // Quiet stepped plinth base
      const plinthW = pw * 1.24;
      const plinthH = 26 * zoom;
      ctx.fillStyle = '#868682';
      ctx.fillRect(px - plinthW * 0.5, floorY - plinthH, plinthW, plinthH);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fillRect(px - plinthW * 0.5, floorY - plinthH, plinthW, Math.max(1, 1.2 * zoom));
    }

    // 6. Soft drifting atmospheric mist band hugging the colonnade base
    const mistH = 175 * zoom;
    const mistGrad = ctx.createLinearGradient(0, floorY - mistH, 0, floorY);
    mistGrad.addColorStop(0, 'rgba(220, 220, 216, 0)');
    mistGrad.addColorStop(0.65, 'rgba(216, 216, 212, 0.42)');
    mistGrad.addColorStop(1, 'rgba(196, 196, 192, 0.72)');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, floorY - mistH, w, mistH);

    // 7. Soft diffused diagonal skylight shafts (pure daylight white, zero glow)
    const drift = Math.sin(time * 0.18) * 14 * zoom;
    const shaftBase = w * 0.5 - camX * 0.28 * zoom + drift;
    const shafts = [
      { x: -340, topW: 110, botW: 195, alpha: 0.11 },
      { x: -40, topW: 165, botW: 270, alpha: 0.15 },
      { x: 280, topW: 95, botW: 170, alpha: 0.09 },
    ];
    for (const s of shafts) {
      const sx = shaftBase + s.x * zoom;
      const slant = 180 * zoom;
      const grad = ctx.createLinearGradient(sx, 0, sx + slant, floorY);
      grad.addColorStop(0, `rgba(255, 255, 255, ${s.alpha})`);
      grad.addColorStop(0.6, `rgba(255, 255, 255, ${s.alpha * 0.42})`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(sx - s.topW * 0.5 * zoom, 0);
      ctx.lineTo(sx + s.topW * 0.5 * zoom, 0);
      ctx.lineTo(sx + slant + s.botW * 0.5 * zoom, floorY);
      ctx.lineTo(sx + slant - s.botW * 0.5 * zoom, floorY);
      ctx.closePath();
      ctx.fill();
    }

    // 8. Low matte architectural slate parapet line (parallax 0.78)
    const parapetH = 18 * zoom;
    const pBase = w * 0.5 - camX * 0.78 * zoom;
    ctx.fillStyle = '#4B4B4E';
    ctx.fillRect(0, floorY - parapetH, w, parapetH);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.fillRect(0, floorY - parapetH, w, Math.max(1, 1.2 * zoom));

    // Crisp subtle stone joints along parapet
    ctx.fillStyle = 'rgba(18, 18, 20, 0.26)';
    for (let i = -8; i <= 8; i++) {
      const jx = pBase + i * 160 * zoom;
      ctx.fillRect(jx, floorY - parapetH, Math.max(1, 1 * zoom), parapetH);
    }

    // 9. Exact arena-bound minimalist architectural stelae (parallax 1.0)
    const wallScreen = (worldX: number) => w * 0.5 + (worldX - camX) * zoom;
    for (const sign of [-1, 1]) {
      const wx = wallScreen(sign * (WORLD.ARENA_HALF_WIDTH + 12));
      const sw = 20 * zoom;
      const sh = 240 * zoom;
      if (wx + sw < -20 || wx - sw > w + 20) continue;

      const sGrad = ctx.createLinearGradient(wx - sw * 0.5, 0, wx + sw * 0.5, 0);
      sGrad.addColorStop(0, '#3C3C40');
      sGrad.addColorStop(0.55, '#242427');
      sGrad.addColorStop(1, '#161618');
      ctx.fillStyle = sGrad;
      ctx.fillRect(wx - sw * 0.5, floorY - sh, sw, sh);

      // Subtle inlaid ivory boundary line facing inward
      const inlayX = sign === -1 ? wx + sw * 0.5 - 3 * zoom : wx - sw * 0.5 + 1.5 * zoom;
      ctx.fillStyle = 'rgba(244, 244, 240, 0.52)';
      ctx.fillRect(inlayX, floorY - sh + 16 * zoom, Math.max(1, 1.5 * zoom), sh - 28 * zoom);

      // Crisp top cap highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.fillRect(wx - sw * 0.5, floorY - sh, sw, Math.max(1, 1.5 * zoom));
    }
  }

  private drawFloor(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camX: number,
    floorY: number,
    zoom: number,
    scuffs: FloorScuff[]
  ): void {
    const floorH = Math.max(1, h - floorY);

    // Honed matte charcoal-basalt stone surface
    const floorGrad = ctx.createLinearGradient(0, floorY, 0, h);
    floorGrad.addColorStop(0, '#222225');
    floorGrad.addColorStop(0.12, '#1A1A1D');
    floorGrad.addColorStop(0.55, '#121214');
    floorGrad.addColorStop(1, '#0B0B0D');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, floorY, w, floorH + 2);

    // Subtle soft skylight sheen pooled near the horizon center of the honed stone
    const sheenX = w * 0.5 - camX * 0.25 * zoom;
    const sheen = ctx.createRadialGradient(
      sheenX,
      floorY + 12 * zoom,
      10,
      sheenX,
      floorY + 24 * zoom,
      w * 0.42
    );
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.085)');
    sheen.addColorStop(0.55, 'rgba(255, 255, 255, 0.025)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, floorY, w, floorH);

    // Perspective stone slab seams receding toward horizon
    const toScreenX = (worldX: number) => w * 0.5 + (worldX - camX) * zoom;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = 1;
    const vpX = w * 0.5;
    const spread = 1.9;
    ctx.beginPath();
    for (let wx = -1120; wx <= 1120; wx += 140) {
      const topX = toScreenX(wx);
      const botX = vpX + (topX - vpX) * spread;
      ctx.moveTo(topX, floorY);
      ctx.lineTo(botX, h + 10);
    }
    ctx.stroke();

    // Subtle horizontal stone course lines
    const rows = [0.09, 0.24, 0.48, 0.8];
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.032)';
    ctx.beginPath();
    for (const r of rows) {
      const ry = floorY + floorH * r;
      ctx.moveTo(0, ry);
      ctx.lineTo(w, ry);
    }
    ctx.stroke();

    // Minimalist inlaid matte-chalk court markings (center + starting stances + bounds)
    const centerX = toScreenX(0);
    ctx.fillStyle = 'rgba(244, 244, 240, 0.28)';
    ctx.fillRect(centerX - 0.75, floorY + 2, 1.5, 28 * zoom);

    ctx.fillStyle = 'rgba(244, 244, 240, 0.16)';
    for (const sx of [-210, 210]) {
      const px = toScreenX(sx);
      ctx.fillRect(px - 0.6, floorY + 2, 1.2, 14 * zoom);
    }

    // Outer boundary subtle double tick
    ctx.fillStyle = 'rgba(244, 244, 240, 0.34)';
    for (const bx of [-WORLD.ARENA_HALF_WIDTH + 8, WORLD.ARENA_HALF_WIDTH - 8]) {
      const px = toScreenX(bx);
      ctx.fillRect(px - 1, floorY + 1, 2, 34 * zoom);
    }

    // Fading monochrome chalk scuffs left by sliding/dashing
    for (const sc of scuffs) {
      const t = sc.life / sc.maxLife;
      const sx = toScreenX(sc.x);
      const sw = sc.width * zoom;
      ctx.fillStyle = `rgba(235, 235, 232, ${sc.alpha * t})`;
      ctx.fillRect(sx - sw * 0.5, floorY + 2.5 * zoom, sw, Math.max(1.2, 2.2 * zoom));
    }

    // Razor-sharp architectural bevel edge separating stone floor from pale gallery
    ctx.fillStyle = '#EAEAE7';
    ctx.fillRect(0, floorY - 0.8, w, Math.max(1.2, 1.6 * zoom));
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fillRect(0, floorY + 1.2 * zoom, w, Math.max(1, 2 * zoom));
  }

  private drawMotes(
    ctx: CanvasRenderingContext2D,
    w: number,
    _h: number,
    camX: number,
    floorY: number,
    zoom: number,
    motes: DustMote[],
    time: number
  ): void {
    for (const m of motes) {
      const sx = ((m.x - camX * 0.35 + 1600) % 1600) * (w / 1400);
      const sy = floorY + m.y * zoom;
      if (sy > floorY - 6 || sy < -10) continue;
      const twinkle = 0.55 + 0.45 * Math.sin(time * 1.4 + m.phase);
      ctx.fillStyle = `rgba(255, 255, 255, ${m.alpha * twinkle})`;
      ctx.beginPath();
      ctx.arc(sx, sy, m.r * Math.max(0.8, zoom), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawShadow(ctx: CanvasRenderingContext2D, f: Fighter): void {
    const height = Math.max(0, -f.y);
    const scale = clamp(1 - height / 360, 0.36, 1);
    const rx = (f.state === 'knockdown' || f.state === 'ko' ? 76 : 42) * scale;
    const ry = 7.5 * scale;
    const alpha = (f.state === 'ko' ? 0.52 : 0.62) * scale;

    ctx.save();
    ctx.translate(f.x, 4);
    const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
    grad.addColorStop(0, `rgba(0, 0, 0, ${alpha})`);
    grad.addColorStop(0.6, `rgba(0, 0, 0, ${alpha * 0.48})`);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawReflection(ctx: CanvasRenderingContext2D, f: Fighter): void {
    const height = Math.max(0, -f.y);
    const baseAlpha = clamp(0.115 - height / 1600, 0, 0.115);
    if (baseAlpha <= 0.004) return;

    // Soft stepped falloff so the honed basalt reflection dissolves naturally downward
    const bands = [
      { y: 1, h: 24, mul: 0.72 },
      { y: 25, h: 26, mul: 0.36 },
      { y: 51, h: 28, mul: 0.14 },
    ];
    for (const band of bands) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(f.x - 140, band.y, 280, band.h);
      ctx.clip();
      ctx.globalAlpha = baseAlpha * band.mul;
      ctx.translate(0, 2);
      ctx.scale(1, -0.44);
      this.drawFighterBody(ctx, f, SILHOUETTE_REFLECT, true);
      ctx.restore();
    }
  }

  private drawEcho(ctx: CanvasRenderingContext2D, echo: GhostEcho): void {
    const t = echo.life / echo.maxLife;
    if (t <= 0.01) return;
    const pose = computeFighterPose(
      echo.state,
      echo.stateTime,
      WORLD.DASH_DURATION,
      echo.moveId,
      0,
      0,
      0,
      0,
      echo.facing,
      echo.dashDir,
      false
    );
    ctx.save();
    ctx.globalAlpha = echo.alpha * t * t;
    ctx.translate(echo.x, echo.y);
    ctx.scale(echo.facing, 1);
    this.renderArticulatedPose(ctx, pose, SILHOUETTE_DARK, true);
    ctx.restore();
  }

  private drawFighter(ctx: CanvasRenderingContext2D, f: Fighter, simplified: boolean): void {
    const pal = f.hitFlash > 0 || f.parryFlash > 0 ? FLASH_PALETTE : PALETTES[f.side];
    this.drawFighterBody(ctx, f, pal, simplified);
  }

  private drawFighterBody(
    ctx: CanvasRenderingContext2D,
    f: Fighter,
    pal: FighterPalette,
    simplified: boolean
  ): void {
    const pose = computeFighterPose(
      f.state,
      f.stateTime,
      f.stateDuration,
      f.moveId,
      f.breathPhase,
      f.walkCycle,
      f.vy,
      f.vx,
      f.facing,
      f.dashDir,
      f.hitHeavy
    );

    // Back headband ribbon (world space)
    if (!simplified) {
      this.drawRibbon(ctx, f.headbandB, 5.2, 1.4, pal.ribbonB, pal.outline);
      this.drawRibbon(ctx, f.sash, 7.6, 2.8, pal.sash, pal.outline);
    }

    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.scale(f.facing, 1);
    this.renderArticulatedPose(ctx, pose, pal, simplified);
    ctx.restore();

    // Front headband ribbon (world space)
    if (!simplified) {
      this.drawRibbon(ctx, f.headbandA, 6.2, 1.6, pal.ribbonA, pal.outline);
    }
  }

  private renderArticulatedPose(
    ctx: CanvasRenderingContext2D,
    pose: FighterPose,
    pal: FighterPalette,
    simplified: boolean
  ): void {
    const sinT = Math.sin(pose.torsoTilt);
    const cosT = Math.cos(pose.torsoTilt);

    const pelvis = pose.pelvis;
    const chest: Vec2 = {
      x: pelvis.x + sinT * (LIMB.TORSO_LEN * 0.86),
      y: pelvis.y - cosT * (LIMB.TORSO_LEN * 0.86),
    };
    const neck: Vec2 = {
      x: pelvis.x + sinT * LIMB.TORSO_LEN,
      y: pelvis.y - cosT * LIMB.TORSO_LEN,
    };

    const frontShoulder: Vec2 = {
      x: chest.x + pose.shoulderTwist * 0.55,
      y: chest.y + 1,
    };
    const backShoulder: Vec2 = {
      x: chest.x - pose.shoulderTwist * 0.55 - 2,
      y: chest.y + 2,
    };
    const frontHip: Vec2 = { x: pelvis.x + 5, y: pelvis.y + 2 };
    const backHip: Vec2 = { x: pelvis.x - 5, y: pelvis.y + 2 };

    const headAngle = pose.torsoTilt + pose.headTilt;
    const headCenter: Vec2 = {
      x: neck.x + Math.sin(headAngle) * (LIMB.NECK_LEN + 4),
      y: neck.y - Math.cos(headAngle) * (LIMB.NECK_LEN + 4),
    };

    // Solve 2-bone IK for all 4 limbs
    const backElbow = solveIK(backShoulder, pose.backHand, LIMB.UPPER_ARM, LIMB.FOREARM, pose.backElbowBend);
    const frontElbow = solveIK(frontShoulder, pose.frontHand, LIMB.UPPER_ARM, LIMB.FOREARM, pose.frontElbowBend);
    const backKnee = solveIK(backHip, pose.backFoot, LIMB.THIGH, LIMB.SHIN, pose.backKneeBend);
    const frontKnee = solveIK(frontHip, pose.frontFoot, LIMB.THIGH, LIMB.SHIN, pose.frontKneeBend);

    // 1. Back arm
    this.drawTaperedLimb(ctx, backShoulder, backElbow, 8.2, 6.2, pal.back, pal.outline, simplified);
    this.drawTaperedLimb(ctx, backElbow, pose.backHand, 6.4, 4.4, pal.backDark, pal.outline, simplified);
    this.drawHand(ctx, pose.backHand, backElbow, pal.wrapShadow, 5.2);

    // 2. Back leg
    this.drawTaperedLimb(ctx, backHip, backKnee, 11.4, 8.0, pal.back, pal.outline, simplified);
    this.drawTaperedLimb(ctx, backKnee, pose.backFoot, 8.0, 5.2, pal.backDark, pal.outline, simplified);
    this.drawFoot(ctx, pose.backFoot, backKnee, pal.wrapShadow, pal.backDark);

    // 3. Neck
    this.drawTaperedLimb(ctx, chest, headCenter, 7.2, 6.2, pal.headShadow, pal.outline, true);

    // 4. Sculpted martial-arts tunic / torso
    this.drawTorso(ctx, pelvis, neck, pose.torsoTilt, pose.skirtFlare, pose.shoulderTwist, pal, simplified);

    // 5. Sleek sculpted head + headband wrap
    this.drawHead(ctx, headCenter, headAngle, pal, simplified);

    // 6. Front leg
    this.drawTaperedLimb(ctx, frontHip, frontKnee, 12.2, 8.6, pal.front, pal.outline, simplified, pal.rim);
    this.drawTaperedLimb(ctx, frontKnee, pose.frontFoot, 8.4, 5.4, pal.frontDark, pal.outline, simplified, pal.rim);
    this.drawFoot(ctx, pose.frontFoot, frontKnee, pal.wrap, pal.frontDark);

    // 7. Front arm
    this.drawTaperedLimb(ctx, frontShoulder, frontElbow, 8.8, 6.6, pal.front, pal.outline, simplified, pal.rim);
    this.drawTaperedLimb(ctx, frontElbow, pose.frontHand, 6.8, 4.6, pal.front, pal.outline, simplified, pal.rim);
    this.drawHand(ctx, pose.frontHand, frontElbow, pal.wrap, 5.8);
  }

  private drawTaperedLimb(
    ctx: CanvasRenderingContext2D,
    a: Vec2,
    b: Vec2,
    r1: number,
    r2: number,
    fill: string,
    outline: string,
    simplified: boolean,
    rim?: string
  ): void {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 0.001;
    const nx = -dy / len;
    const ny = dx / len;
    const angle = Math.atan2(dy, dx);

    ctx.beginPath();
    ctx.arc(a.x, a.y, r1, angle + Math.PI * 0.5, angle - Math.PI * 0.5, false);
    ctx.lineTo(b.x - nx * r2, b.y - ny * r2);
    ctx.arc(b.x, b.y, r2, angle - Math.PI * 0.5, angle + Math.PI * 0.5, false);
    ctx.closePath();

    ctx.fillStyle = fill;
    ctx.fill();

    if (!simplified) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.1;
      ctx.stroke();
      if (rim) {
        // Subtle top-side daylight edge catch-light
        ctx.beginPath();
        ctx.moveTo(a.x - nx * (r1 - 1.2), a.y - ny * (r1 - 1.2));
        ctx.lineTo(b.x - nx * (r2 - 1.0), b.y - ny * (r2 - 1.0));
        ctx.strokeStyle = rim;
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }
  }

  private drawHand(
    ctx: CanvasRenderingContext2D,
    hand: Vec2,
    elbow: Vec2,
    wrapColor: string,
    r: number
  ): void {
    const angle = Math.atan2(hand.y - elbow.y, hand.x - elbow.x);
    ctx.save();
    ctx.translate(hand.x, hand.y);
    ctx.rotate(angle);
    // Crisp cloth wrist tape
    ctx.fillStyle = wrapColor;
    ctx.beginPath();
    ctx.roundRect(-8, -r * 0.72, 13.5, r * 1.44, r * 0.65);
    ctx.fill();
    ctx.restore();
  }

  private drawFoot(
    ctx: CanvasRenderingContext2D,
    foot: Vec2,
    knee: Vec2,
    wrapColor: string,
    shoeColor: string
  ): void {
    const angle = Math.atan2(foot.y - knee.y, foot.x - knee.x);
    // Subtle ankle wrap
    const wx = foot.x - Math.cos(angle) * 6;
    const wy = foot.y - Math.sin(angle) * 6;
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(angle);
    ctx.fillStyle = wrapColor;
    ctx.fillRect(-3, -4.6, 6.5, 9.2);
    ctx.restore();

    // Sleek martial slipper / boot
    const grounded = foot.y >= -6;
    const shoeAngle = grounded ? 0 : angle - Math.PI * 0.2;
    ctx.save();
    ctx.translate(foot.x, foot.y - (grounded ? 3.2 : 1.0));
    ctx.rotate(shoeAngle);
    ctx.fillStyle = shoeColor;
    ctx.beginPath();
    ctx.moveTo(-6, -3.5);
    ctx.lineTo(13, -1.5);
    ctx.quadraticCurveTo(16.5, 1, 13.5, 3.2);
    ctx.lineTo(-6.5, 3.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawTorso(
    ctx: CanvasRenderingContext2D,
    pelvis: Vec2,
    _neck: Vec2,
    tilt: number,
    skirtFlare: number,
    twist: number,
    pal: FighterPalette,
    simplified: boolean
  ): void {
    ctx.save();
    ctx.translate(pelvis.x, pelvis.y);
    ctx.rotate(tilt);

    const h = LIMB.TORSO_LEN;
    const shoulderHalf = 15.5 + Math.abs(twist) * 0.14;
    const waistHalf = 10.6;
    const hemDrop = 21;
    const hemFlare = 14 + skirtFlare * 10;

    // Flared martial gi tunic skirt (coattail)
    ctx.beginPath();
    ctx.moveTo(-waistHalf, 0);
    ctx.lineTo(waistHalf, 0);
    ctx.quadraticCurveTo(hemFlare * 0.85, hemDrop * 0.55, hemFlare, hemDrop);
    ctx.lineTo(2, hemDrop - 2);
    ctx.lineTo(-1, 4);
    ctx.lineTo(-4, hemDrop - 1);
    ctx.lineTo(-hemFlare - skirtFlare * 4, hemDrop + 1);
    ctx.quadraticCurveTo(-hemFlare * 0.85, hemDrop * 0.5, -waistHalf, 0);
    ctx.closePath();
    ctx.fillStyle = pal.hem;
    ctx.fill();
    if (!simplified) {
      ctx.strokeStyle = pal.outline;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }

    // Tapered athletic gi upper torso
    const grad = ctx.createLinearGradient(-shoulderHalf, -h, shoulderHalf, 0);
    grad.addColorStop(0, pal.torsoShadow);
    grad.addColorStop(0.45, pal.torso);
    grad.addColorStop(1, pal.front);

    ctx.beginPath();
    ctx.moveTo(-waistHalf, 2);
    ctx.quadraticCurveTo(-shoulderHalf * 0.92, -h * 0.52, -shoulderHalf, -h + 4);
    ctx.quadraticCurveTo(0, -h - 4, shoulderHalf, -h + 4);
    ctx.quadraticCurveTo(shoulderHalf * 0.92, -h * 0.52, waistHalf, 2);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    if (!simplified) {
      // Crisp crossed martial gi lapel accent
      ctx.beginPath();
      ctx.moveTo(-6, -h + 2);
      ctx.lineTo(6 + twist * 0.2, -h * 0.35);
      ctx.lineTo(-2 + twist * 0.2, -h * 0.35);
      ctx.closePath();
      ctx.fillStyle = pal.lapel;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(7, -h + 2);
      ctx.lineTo(-3 + twist * 0.2, -h * 0.28);
      ctx.strokeStyle = pal.lapel;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Overhead skylight shoulder catch-light
      ctx.beginPath();
      ctx.moveTo(-shoulderHalf + 2, -h + 4);
      ctx.quadraticCurveTo(0, -h - 2.5, shoulderHalf - 2, -h + 4);
      ctx.strokeStyle = pal.rim;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.strokeStyle = pal.outline;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-waistHalf, 2);
      ctx.quadraticCurveTo(-shoulderHalf * 0.92, -h * 0.52, -shoulderHalf, -h + 4);
      ctx.quadraticCurveTo(0, -h - 4, shoulderHalf, -h + 4);
      ctx.quadraticCurveTo(shoulderHalf * 0.92, -h * 0.52, waistHalf, 2);
      ctx.stroke();
    }

    // Crisp matte ivory-white obi belt wrapping the waist
    ctx.fillStyle = pal.wrap;
    ctx.beginPath();
    ctx.roundRect(-waistHalf - 1.2, -5.5, (waistHalf + 1.2) * 2, 7.2, 2.5);
    ctx.fill();
    if (!simplified) {
      ctx.strokeStyle = 'rgba(18, 18, 20, 0.22)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
      // Subtle belt knot
      ctx.fillStyle = pal.wrapShadow;
      ctx.beginPath();
      ctx.ellipse(-waistHalf + 3, -1.8, 3.2, 3.6, -0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawHead(
    ctx: CanvasRenderingContext2D,
    center: Vec2,
    angle: number,
    pal: FighterPalette,
    simplified: boolean
  ): void {
    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.rotate(angle);

    // Sleek sculpted martial silhouette head
    const grad = ctx.createLinearGradient(-11, -13, 12, 12);
    grad.addColorStop(0, pal.headShadow);
    grad.addColorStop(0.55, pal.head);
    grad.addColorStop(1, pal.front);

    ctx.beginPath();
    ctx.moveTo(0, -14.5);
    ctx.bezierCurveTo(10.5, -14.5, 13.5, -6, 12.2, 3);
    ctx.bezierCurveTo(11.2, 9.8, 6.2, 13.5, 0.5, 13.5);
    ctx.bezierCurveTo(-7.8, 13.5, -12.8, 7.6, -12.6, -1);
    ctx.bezierCurveTo(-12.4, -9.8, -7.8, -14.5, 0, -14.5);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    if (!simplified) {
      // Crisp darker headband wrapping forehead
      ctx.beginPath();
      ctx.roundRect(-12.8, -8.2, 25.4, 5.2, 2.2);
      ctx.fillStyle = pal.band;
      ctx.fill();

      // Minimalist back headband knot
      ctx.beginPath();
      ctx.arc(-12.4, -5.6, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = pal.band;
      ctx.fill();

      // Subtle overhead crown catch-light
      ctx.beginPath();
      ctx.arc(1, -2, 11.2, -Math.PI * 0.78, -Math.PI * 0.24);
      ctx.strokeStyle = pal.rim;
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.strokeStyle = pal.outline;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(0, -14.5);
      ctx.bezierCurveTo(10.5, -14.5, 13.5, -6, 12.2, 3);
      ctx.bezierCurveTo(11.2, 9.8, 6.2, 13.5, 0.5, 13.5);
      ctx.bezierCurveTo(-7.8, 13.5, -12.8, 7.6, -12.6, -1);
      ctx.bezierCurveTo(-12.4, -9.8, -7.8, -14.5, 0, -14.5);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawRibbon(
    ctx: CanvasRenderingContext2D,
    nodes: ClothNode[],
    startWidth: number,
    endWidth: number,
    fill: string,
    outline: string
  ): void {
    if (nodes.length < 2) return;
    const leftPts: Vec2[] = [];
    const rightPts: Vec2[] = [];

    for (let i = 0; i < nodes.length; i++) {
      const curr = nodes[i];
      const prev = nodes[Math.max(0, i - 1)];
      const next = nodes[Math.min(nodes.length - 1, i + 1)];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const t = i / (nodes.length - 1);
      const halfW = lerp(startWidth, endWidth, t) * 0.5;
      leftPts.push({ x: curr.x + nx * halfW, y: curr.y + ny * halfW });
      rightPts.push({ x: curr.x - nx * halfW, y: curr.y - ny * halfW });
    }

    ctx.beginPath();
    ctx.moveTo(leftPts[0].x, leftPts[0].y);
    for (let i = 1; i < leftPts.length; i++) {
      ctx.lineTo(leftPts[i].x, leftPts[i].y);
    }
    for (let i = rightPts.length - 1; i >= 0; i--) {
      ctx.lineTo(rightPts[i].x, rightPts[i].y);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  private drawSlashArcs(ctx: CanvasRenderingContext2D, slashes: SlashArc[]): void {
    for (const s of slashes) {
      const t = s.life / s.maxLife;
      const ease = easeOutCubic(t);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.scale(s.facing, 1);

      if (s.style === 'jab' || s.style === 'cross' || s.style === 'heavy') {
        const len = s.style === 'heavy' ? 116 : s.style === 'cross' ? 92 : 76;
        const thick = s.style === 'heavy' ? 13 : s.style === 'cross' ? 8.5 : 6.5;
        const yOff = s.style === 'heavy' ? -104 : s.style === 'cross' ? -110 : -116;
        const startX = s.style === 'heavy' ? 24 : 28;

        // Crisp tapered monochrome speed-brush thrust streak
        ctx.beginPath();
        ctx.moveTo(startX, yOff);
        ctx.quadraticCurveTo(startX + len * 0.55, yOff - thick * ease, startX + len, yOff);
        ctx.quadraticCurveTo(startX + len * 0.55, yOff + thick * 0.7 * ease, startX, yOff);
        ctx.closePath();
        ctx.fillStyle =
          s.style === 'heavy'
            ? `rgba(18, 18, 20, ${0.46 * ease})`
            : `rgba(255, 255, 255, ${0.68 * ease})`;
        ctx.fill();

        // Crisp inner hairline core
        ctx.beginPath();
        ctx.moveTo(startX + 12, yOff);
        ctx.lineTo(startX + len + 10, yOff);
        ctx.strokeStyle =
          s.style === 'heavy'
            ? `rgba(255, 255, 255, ${0.82 * ease})`
            : `rgba(20, 20, 22, ${0.32 * ease})`;
        ctx.lineWidth = s.style === 'heavy' ? 2.2 * ease : 1.3 * ease;
        ctx.stroke();
      } else {
        // Tapered sumi-e crescent arc for kicks & sweeps
        const cx = s.style === 'sweep' ? 20 : 12;
        const cy = s.style === 'sweep' ? -18 : s.style === 'air' ? -66 : -88;
        const rx = s.style === 'roundhouse' ? 96 : s.style === 'sweep' ? 90 : 88;
        const ry = s.style === 'roundhouse' ? 56 : s.style === 'sweep' ? 22 : 48;
        const a0 = s.style === 'sweep' ? 0.5 : s.style === 'air' ? -0.9 : 0.75;
        const a1 = s.style === 'sweep' ? -0.75 : s.style === 'air' ? 0.85 : -1.05;
        const steps = 14;
        const widthMax = s.style === 'roundhouse' ? 16 : 12;

        const outer: Vec2[] = [];
        const inner: Vec2[] = [];
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const ang = lerp(a0, a1, u);
          const taper = Math.sin(u * Math.PI) * widthMax * ease;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          outer.push({ x: cx + ca * (rx + taper * 0.5), y: cy + sa * (ry + taper * 0.5) });
          inner.push({ x: cx + ca * (rx - taper * 0.5), y: cy + sa * (ry - taper * 0.5) });
        }

        ctx.beginPath();
        ctx.moveTo(outer[0].x, outer[0].y);
        for (let i = 1; i < outer.length; i++) ctx.lineTo(outer[i].x, outer[i].y);
        for (let i = inner.length - 1; i >= 0; i--) ctx.lineTo(inner[i].x, inner[i].y);
        ctx.closePath();
        ctx.fillStyle = `rgba(250, 250, 248, ${0.72 * ease})`;
        ctx.fill();

        // Dark ink trailing edge accent
        ctx.beginPath();
        ctx.moveTo(inner[2].x, inner[2].y);
        for (let i = 3; i < inner.length - 1; i++) ctx.lineTo(inner[i].x, inner[i].y);
        ctx.strokeStyle = `rgba(18, 18, 20, ${0.42 * ease})`;
        ctx.lineWidth = Math.max(1, 2.2 * ease);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private drawShockRings(ctx: CanvasRenderingContext2D, rings: ShockRing[]): void {
    for (const r of rings) {
      const progress = 1 - r.life / r.maxLife;
      const radius = lerp(r.radius, r.maxRadius, easeOutCubic(progress));
      const alpha = (1 - progress) * (1 - progress);
      ctx.beginPath();
      ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      ctx.strokeStyle =
        r.tone === 'light'
          ? `rgba(255, 255, 255, ${alpha * 0.9})`
          : `rgba(18, 18, 20, ${alpha * 0.72})`;
      ctx.lineWidth = Math.max(0.8, r.lineWidth * (1 - progress * 0.7));
      ctx.stroke();
    }
  }

  private drawImpactSlashes(ctx: CanvasRenderingContext2D, slashes: ImpactSlash[]): void {
    for (const s of slashes) {
      const t = s.life / s.maxLife;
      const len = s.length * (0.45 + 0.55 * (1 - t));
      const w = 3.2 * t;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.beginPath();
      ctx.moveTo(-len, 0);
      ctx.lineTo(0, -w);
      ctx.lineTo(len, 0);
      ctx.lineTo(0, w);
      ctx.closePath();
      ctx.fillStyle =
        s.tone === 'light'
          ? `rgba(255, 255, 255, ${t * 0.94})`
          : `rgba(16, 16, 18, ${t * 0.85})`;
      ctx.fill();
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
    for (const p of particles) {
      const t = p.life / p.maxLife;
      const alpha = p.alpha * t;
      const size = lerp(p.endSize, p.size, t);
      const rgb =
        p.tone === 'light'
          ? '246, 246, 244'
          : p.tone === 'dark'
            ? '20, 20, 22'
            : '142, 142, 138';

      ctx.fillStyle = `rgba(${rgb}, ${alpha})`;

      if (p.kind === 'dust') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.5, size), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'spark') {
        const ang = Math.atan2(p.vy, p.vx);
        const speed = Math.min(28, Math.hypot(p.vx, p.vy) * 0.035 + 5);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(ang);
        ctx.fillRect(-speed * 0.5, -Math.max(0.7, size * 0.35), speed, Math.max(1.4, size * 0.7));
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillRect(-size * 0.5, -size * 0.5, size, size);
        ctx.restore();
      }
    }
  }

  private drawVignetteAndGrain(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const vig = ctx.createRadialGradient(
      w * 0.5,
      h * 0.48,
      Math.min(w, h) * 0.36,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.76
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(10, 10, 12, 0.22)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    if (!this.grainPattern) {
      this.grainPattern = ctx.createPattern(this.grainCanvas, 'repeat');
    }
    if (this.grainPattern) {
      ctx.save();
      ctx.globalAlpha = 0.026;
      ctx.fillStyle = this.grainPattern;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }
}
