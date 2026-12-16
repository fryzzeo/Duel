import { MOVES } from './moves';
import { WORLD, type Difficulty, type Fighter, type FighterInput } from './types';

interface DifficultyProfile {
  decisionInterval: [number, number];
  reactionDelay: number;
  guardChance: number;
  parryChance: number;
  comboChance: number;
  whiffPunishChance: number;
  dashEvadeChance: number;
  aggression: number;
}

const PROFILES: Record<Difficulty, DifficultyProfile> = {
  calm: {
    decisionInterval: [0.22, 0.42],
    reactionDelay: 0.16,
    guardChance: 0.34,
    parryChance: 0.06,
    comboChance: 0.46,
    whiffPunishChance: 0.25,
    dashEvadeChance: 0.16,
    aggression: 0.52,
  },
  smart: {
    decisionInterval: [0.12, 0.26],
    reactionDelay: 0.085,
    guardChance: 0.58,
    parryChance: 0.19,
    comboChance: 0.76,
    whiffPunishChance: 0.62,
    dashEvadeChance: 0.34,
    aggression: 0.68,
  },
  master: {
    decisionInterval: [0.065, 0.15],
    reactionDelay: 0.04,
    guardChance: 0.78,
    parryChance: 0.34,
    comboChance: 0.92,
    whiffPunishChance: 0.86,
    dashEvadeChance: 0.48,
    aggression: 0.8,
  },
};

type Intent = 'approach' | 'circle' | 'retreat' | 'guard' | 'wait';

export function emptyInput(): FighterInput {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    lightPressed: false,
    heavyPressed: false,
    dashPressed: false,
    jumpPressed: false,
  };
}

export class FighterAI {
  private decisionTimer = 0.2;
  private intent: Intent = 'approach';
  private intentTimer = 0.4;
  private guardHoldTimer = 0;
  private reactCooldown = 0;
  private comboDelay = 0;
  private seenAttackId = -1;
  private attackCounter = 0;
  private lastOppState = '';
  private styleBias: number;

  // Quiet internal habit estimators (strictly internal, never rendered)
  private oppGuardHabit = 0.25;
  private oppAggroHabit = 0.4;
  private oppJumpHabit = 0.12;
  private oppSweepHabit = 0.15;

  constructor(styleBias = 0) {
    this.styleBias = styleBias;
  }

  public reset(): void {
    this.decisionTimer = 0.18 + Math.random() * 0.18;
    this.intent = 'approach';
    this.intentTimer = 0.35;
    this.guardHoldTimer = 0;
    this.reactCooldown = 0;
    this.comboDelay = 0;
    this.seenAttackId = -1;
    this.attackCounter = 0;
    this.lastOppState = '';
  }

  private rand(min: number, max: number): number {
    return min + Math.random() * (max - min);
  }

  public update(
    dt: number,
    self: Fighter,
    opp: Fighter,
    difficulty: Difficulty
  ): FighterInput {
    const input = emptyInput();
    const prof = PROFILES[difficulty];
    const dx = opp.x - self.x;
    const dist = Math.abs(dx);
    const dirToOpp: 1 | -1 = dx >= 0 ? 1 : -1;
    const nearWall =
      Math.abs(self.x) > WORLD.ARENA_HALF_WIDTH - WORLD.WALL_MARGIN - 95;
    const cornered = nearWall && Math.sign(self.x) === -dirToOpp;

    // Quietly update opponent habit model
    const decay = Math.min(1, dt * 0.35);
    this.oppGuardHabit += ((opp.state === 'guard' ? 1 : 0) - this.oppGuardHabit) * decay;
    this.oppAggroHabit += ((opp.state === 'attack' ? 1 : 0) - this.oppAggroHabit) * decay;
    if (opp.state !== this.lastOppState) {
      if (opp.state === 'jump') {
        this.oppJumpHabit = Math.min(0.85, this.oppJumpHabit + 0.12);
      } else {
        this.oppJumpHabit = Math.max(0.05, this.oppJumpHabit - 0.015);
      }
      if (opp.state === 'attack') {
        this.attackCounter++;
        if (opp.moveId === 'sweep') {
          this.oppSweepHabit = Math.min(0.8, this.oppSweepHabit + 0.16);
        } else {
          this.oppSweepHabit = Math.max(0.06, this.oppSweepHabit - 0.02);
        }
      }
      this.lastOppState = opp.state;
    }

    this.decisionTimer -= dt;
    this.intentTimer -= dt;
    this.guardHoldTimer = Math.max(0, this.guardHoldTimer - dt);
    this.reactCooldown = Math.max(0, this.reactCooldown - dt);
    this.comboDelay = Math.max(0, this.comboDelay - dt);

    // 1. Mid-combo hit confirm
    if (self.state === 'attack' && self.moveId && this.comboDelay <= 0) {
      const move = MOVES[self.moveId];
      if (
        move.nextCombo &&
        self.moveHasHit &&
        !self.comboQueued &&
        dist < 145
      ) {
        const oppVulnerable = opp.state === 'hitstun' || opp.state === 'guardBreak';
        const chance = oppVulnerable
          ? prof.comboChance
          : prof.comboChance * 0.42;
        if (Math.random() < chance) {
          input.lightPressed = true;
        }
        this.comboDelay = 0.22;
      }
    }

    // 2. Aerial attack when descending near opponent
    if (!self.grounded && self.state === 'jump' && self.vy > -60 && dist < 135 && self.y > -175) {
      if (Math.random() < 0.72) {
        input.lightPressed = true;
      }
    }

    // 3. Reactive defense against incoming attack
    const canAct =
      self.state === 'idle' || self.state === 'walk' || self.state === 'guard';

    if (
      canAct &&
      self.grounded &&
      opp.state === 'attack' &&
      opp.moveId &&
      opp.facing === -dirToOpp
    ) {
      const oppMove = MOVES[opp.moveId];
      const timeToHit = oppMove.startup - opp.stateTime;
      const inThreatRange = dist <= oppMove.range + 54;

      if (
        inThreatRange &&
        this.seenAttackId !== this.attackCounter &&
        timeToHit <= Math.max(0.04, oppMove.startup - prof.reactionDelay) &&
        timeToHit > -0.02 &&
        this.reactCooldown <= 0
      ) {
        this.seenAttackId = this.attackCounter;
        const roll = Math.random();
        const parryBoost = this.oppAggroHabit > 0.55 ? 0.08 : 0;

        if (roll < prof.parryChance + parryBoost && timeToHit <= WORLD.PARRY_WINDOW + 0.03) {
          // Crisp timed parry: start guard right before impact
          this.guardHoldTimer = 0.16;
          this.intent = 'guard';
          this.reactCooldown = 0.18;
        } else if (
          roll < prof.parryChance + prof.dashEvadeChance &&
          self.stamina >= WORLD.DASH_COST + 12
        ) {
          // Evade back or slip through if cornered
          const evadeDir: 1 | -1 = cornered ? dirToOpp : ((dirToOpp === 1 ? -1 : 1));
          if (evadeDir < 0) input.left = true;
          else input.right = true;
          input.dashPressed = true;
          this.reactCooldown = 0.36;
          return input;
        } else if (roll < prof.parryChance + prof.dashEvadeChance + prof.guardChance) {
          if (oppMove.isLow && Math.random() < 0.4 + this.oppSweepHabit * 0.4) {
            input.jumpPressed = true;
            this.reactCooldown = 0.3;
          } else if (self.stamina > 18) {
            this.guardHoldTimer = Math.max(0.2, timeToHit + oppMove.active + 0.08);
            this.intent = 'guard';
          }
        }
      }
    }

    // Hold active guard if defending
    if (this.guardHoldTimer > 0 && canAct && self.stamina > 10) {
      input.down = true;
      return input;
    }

    // 4. Tactical decision making
    const preferredRange = 128 - this.styleBias * 18;
    const effectiveAggro = Math.min(
      0.95,
      Math.max(0.28, prof.aggression + this.styleBias * 0.14)
    );

    if (canAct && self.grounded && this.decisionTimer <= 0) {
      this.decisionTimer = this.rand(prof.decisionInterval[0], prof.decisionInterval[1]);

      const oppRecovering =
        (opp.state === 'attack' &&
          opp.moveId !== null &&
          opp.stateTime > MOVES[opp.moveId].startup + MOVES[opp.moveId].active * 0.7) ||
        opp.state === 'guardBreak' ||
        (opp.state === 'knockdown' && opp.stateTime > opp.stateDuration - 0.18);

      // Whiff punish / capitalize on guard break
      if (oppRecovering && dist < 195 && Math.random() < prof.whiffPunishChance) {
        if (dist > 135 && self.stamina >= WORLD.DASH_COST + 10) {
          if (dirToOpp < 0) input.left = true;
          else input.right = true;
          input.dashPressed = true;
          this.decisionTimer = 0.2;
          return input;
        }
        if (opp.state === 'guardBreak' || dist > 112) {
          input.heavyPressed = true;
        } else {
          input.lightPressed = true;
        }
        return input;
      }

      // Close range engagement
      if (dist < 118) {
        const r = Math.random();
        if (opp.state === 'guard' && r < 0.44 + this.oppGuardHabit * 0.38) {
          // Break guard with heavy or sweep
          if (Math.random() < 0.56) {
            input.heavyPressed = true;
          } else {
            input.down = true;
            input.heavyPressed = true;
          }
          return input;
        }
        if (r < effectiveAggro * 0.56) {
          input.lightPressed = true;
          return input;
        }
        if (r < effectiveAggro * 0.72) {
          input.down = true;
          input.heavyPressed = true;
          return input;
        }
        if (r < effectiveAggro * 0.84) {
          input.heavyPressed = true;
          return input;
        }
        // Reset spacing cleanly
        if (cornered && self.stamina >= WORLD.DASH_COST + 10) {
          if (dirToOpp < 0) input.left = true;
          else input.right = true;
          input.dashPressed = true;
          return input;
        }
        this.intent = 'retreat';
        this.intentTimer = this.rand(0.18, 0.34);
      } else if (dist < 168) {
        // Footsies sweet spot
        const r = Math.random();
        if (r < effectiveAggro * 0.26) {
          input.heavyPressed = true;
          return input;
        }
        if (r < effectiveAggro * 0.42) {
          input.down = true;
          input.heavyPressed = true;
          return input;
        }
        if (r < effectiveAggro * 0.62) {
          this.intent = 'approach';
          this.intentTimer = this.rand(0.16, 0.3);
        } else if (r < 0.78 && !nearWall) {
          this.intent = 'retreat';
          this.intentTimer = this.rand(0.15, 0.28);
        } else if (r < 0.87 && self.stamina > 50) {
          if (dirToOpp < 0) input.left = true;
          else input.right = true;
          input.jumpPressed = true;
          return input;
        } else {
          this.intent = 'wait';
          this.intentTimer = this.rand(0.12, 0.24);
        }
      } else {
        // Mid/far spacing — close in purposefully with occasional dash or jump-in
        const r = Math.random();
        if (dist > 260 && r < 0.28 * effectiveAggro && self.stamina >= WORLD.DASH_COST + 26) {
          if (dirToOpp < 0) input.left = true;
          else input.right = true;
          input.dashPressed = true;
          return input;
        }
        if (dist < 280 && r < 0.14 && self.stamina > 40) {
          if (dirToOpp < 0) input.left = true;
          else input.right = true;
          input.jumpPressed = true;
          return input;
        }
        if (r < 0.84) {
          this.intent = 'approach';
          this.intentTimer = this.rand(0.28, 0.55);
        } else {
          this.intent = 'wait';
          this.intentTimer = this.rand(0.14, 0.26);
        }
      }

      // Low stamina recovery breath
      if (self.stamina < 24 && dist > 130 && !cornered) {
        this.intent = 'retreat';
        this.intentTimer = this.rand(0.32, 0.55);
      }

      // Subtle adaptation against frequent jumpers
      if (!opp.grounded && dist < 145 && this.oppJumpHabit > 0.22 && Math.random() < 0.45) {
        input.lightPressed = true;
        return input;
      }

      // Corner escape dash-through
      if (cornered && dist < 130 && self.stamina >= WORLD.DASH_COST + 16 && Math.random() < 0.38) {
        if (dirToOpp < 0) input.left = true;
        else input.right = true;
        input.dashPressed = true;
        return input;
      }
    }

    // Apply movement intent
    if (this.intentTimer <= 0) {
      this.intent = dist > preferredRange + 24 ? 'approach' : 'wait';
      this.intentTimer = 0.2;
    }

    if (this.intent === 'approach' && dist > 86) {
      if (dirToOpp < 0) input.left = true;
      else input.right = true;
    } else if (this.intent === 'retreat' && !nearWall) {
      if (dirToOpp < 0) input.right = true;
      else input.left = true;
    }

    return input;
  }
}
