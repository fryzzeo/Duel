import { emptyInput } from './ai';
import { MOVES } from './moves';
import {
  WORLD,
  type Fighter,
  type FighterInput,
  type FighterSide,
  type MoveId,
} from './types';

// Internal reinforcement learning reward schedule (strictly internal, never rendered in UI).
export const RL_REWARDS = {
  // Positive reinforcement (good actions)
  APPROACH: 1, // +1 per 150px closed toward opponent (symmetric potential, cannot be farmed)
  BLOCK: 1, // +1 for cleanly blocking a strike
  DODGE: 1.5, // +1.5 for dashing with i-frames through/away from an active strike
  HIT_BLOCKED: 0.5, // +0.5 for landing pressure on the opponent's guard
  HIT_LIGHT: 2, // +2 for a clean light/aerial hit
  HIT_HEAVY: 3.5, // +3.5 for a clean heavy/sweep/roundhouse hit
  COMBO_BONUS: 1, // +1 extra for landing a chained combo hit
  COUNTER_BONUS: 1, // +1 extra for a counter-hit or guard-break punish
  GUARD_BREAK: 3, // +3 for shattering the opponent's guard
  PARRY: 4, // +4 for a timed perfect parry

  // Negative reinforcement (mistakes)
  WHIFF_CLOSE: -1.5, // -1.5 for missing a strike at close/mid range
  WHIFF_FAR: -5, // -5 for swinging at empty air far from the opponent
  GOT_HIT_LIGHT: -2.5, // -2.5 for taking a clean light hit
  GOT_HIT_HEAVY: -5, // -5 for taking a clean heavy hit / sweep / roundhouse
  GOT_GUARD_BROKEN: -5, // -5 for getting own guard shattered
  GOT_PARRIED: -5, // -5 for getting own strike parried
  BLOCK_FAR_PER_SEC: -2, // penalty for holding block far away from any threat
  CORNER_CAMP_PER_SEC: -1.5, // penalty for hiding against the rear wall far from the fight
  PASSIVE_PER_SEC: -0.4, // gentle penalty for prolonged stalling with no contact

  // Terminal round outcome
  WIN: 10, // +10 for winning the round
  LOSE: -10, // -10 for losing the round
  DRAW: -5, // -5 for a draw / stalemate
} as const;

// Discrete fighting-game action space
const ACT_IDLE = 0;
const ACT_FORWARD = 1;
const ACT_BACK = 2;
const ACT_LIGHT = 3;
const ACT_HEAVY = 4;
const ACT_SWEEP = 5;
const ACT_BLOCK = 6;
const ACT_DASH_FWD = 7;
const ACT_DASH_BACK = 8;
const ACT_JUMP = 9;
export const ACTION_COUNT = 10;

// Compact Double DQN architecture: 22 -> 32 (LeakyReLU) -> 10 (linear Q-values)
export const STATE_SIZE = 22;
export const HIDDEN_SIZE = 32;

const W1_SIZE = STATE_SIZE * HIDDEN_SIZE;
const B1_OFFSET = W1_SIZE;
const W2_OFFSET = B1_OFFSET + HIDDEN_SIZE;
const W2_SIZE = HIDDEN_SIZE * ACTION_COUNT;
const B2_OFFSET = W2_OFFSET + W2_SIZE;
const PARAM_COUNT = B2_OFFSET + ACTION_COUNT;

// Double DQN hyperparameters
const GAMMA = 0.92;
const LEARNING_RATE = 0.0045;
const ADAM_BETA1 = 0.9;
const ADAM_BETA2 = 0.999;
const ADAM_EPS = 1e-6;
const WEIGHT_DECAY = 1e-4;
const HUBER_DELTA = 3.0;
const GRAD_CLIP = 5.0;
const TARGET_TAU = 0.035;
const TARGET_CLAMP = 40;
const REWARD_STEP_MIN = -20;
const REWARD_STEP_MAX = 20;
const LEAKY_SLOPE = 0.05;

const REPLAY_CAPACITY = 3000;
const BATCH_SIZE = 16;
const MIN_REPLAY_FOR_BATCH = 8;
const END_ROUND_TRAIN_STEPS = 14;
const RECENT_EPISODE_TAIL = 24;

// Exploration schedule (epsilon-greedy)
const EPSILON_START = 0.95;
const EPSILON_MIN = 0.05;
const EPSILON_ROUND_DECAY = 0.9;

// Decision / round timing (in simulated seconds)
const HOLD_IDLE_DUR = 0.1;
const HOLD_MOVE_DUR = 0.12;
const HOLD_BLOCK_DUR = 0.17;
const HOLD_AIR_DUR = 0.11;
const JUMP_COMMIT_DUR = 0.15;
const REACTION_DELAY = 0.038;
const APPROACH_RANGE = 130;
const APPROACH_UNIT_PX = 150;
const PASSIVE_GRACE = 2.5;
const STALEMATE_NO_CONTACT = 11.0;
const STALEMATE_NO_DAMAGE = 22.0;
const ACCURACY_WINDOW = 6;

export interface NeuroHudStats {
  generation: number;
  accuracy: number;
}

interface AccuracySample {
  swings: number;
  landed: number;
}

interface RoundAccuracyStats {
  swings: number;
  landed: number;
}

interface PendingSwing {
  moveId: MoveId;
  startDist: number;
  resolved: boolean;
  dodgedAwarded: boolean;
  comboOffered: boolean;
}

type ActionPhase = 'none' | 'hold' | 'attack' | 'comboWait' | 'comboStop' | 'dash' | 'jump';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function randn(): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

/**
 * Pre-allocated ring buffer storing 1-step Semi-MDP transitions (s, a, r, s', mask', done).
 */
class ReplayBuffer {
  private readonly states = new Float32Array(REPLAY_CAPACITY * STATE_SIZE);
  private readonly nextStates = new Float32Array(REPLAY_CAPACITY * STATE_SIZE);
  private readonly actions = new Uint8Array(REPLAY_CAPACITY);
  private readonly rewards = new Float32Array(REPLAY_CAPACITY);
  private readonly nextMasks = new Uint16Array(REPLAY_CAPACITY);
  private readonly dones = new Uint8Array(REPLAY_CAPACITY);

  private head = 0;
  public size = 0;

  public clear(): void {
    this.head = 0;
    this.size = 0;
  }

  public push(
    state: Float32Array,
    action: number,
    reward: number,
    nextState: Float32Array | null,
    nextMask: number,
    done: boolean
  ): number {
    const idx = this.head;
    const off = idx * STATE_SIZE;
    this.states.set(state, off);
    if (nextState) {
      this.nextStates.set(nextState, off);
    } else {
      this.nextStates.fill(0, off, off + STATE_SIZE);
    }
    this.actions[idx] = action;
    this.rewards[idx] = reward;
    this.nextMasks[idx] = nextMask;
    this.dones[idx] = done ? 1 : 0;

    this.head = (idx + 1) % REPLAY_CAPACITY;
    if (this.size < REPLAY_CAPACITY) this.size++;
    return idx;
  }

  public getStateOffset(idx: number): number {
    return idx * STATE_SIZE;
  }

  public getStates(): Float32Array {
    return this.states;
  }

  public getNextStates(): Float32Array {
    return this.nextStates;
  }

  public getAction(idx: number): number {
    return this.actions[idx];
  }

  public getReward(idx: number): number {
    return this.rewards[idx];
  }

  public getNextMask(idx: number): number {
    return this.nextMasks[idx];
  }

  public isDone(idx: number): boolean {
    return this.dones[idx] === 1;
  }
}

/**
 * Compact Double DQN agent with AdamW, Huber loss, soft target network,
 * action masking, and zero-allocation forward/backward passes.
 */
class DoubleDQNAgent {
  private readonly online = new Float32Array(PARAM_COUNT);
  private readonly target = new Float32Array(PARAM_COUNT);
  private readonly grads = new Float32Array(PARAM_COUNT);
  private readonly adamM = new Float32Array(PARAM_COUNT);
  private readonly adamV = new Float32Array(PARAM_COUNT);
  private adamStep = 0;

  // Scratch buffers
  private readonly z1 = new Float32Array(HIDDEN_SIZE);
  private readonly h1 = new Float32Array(HIDDEN_SIZE);
  private readonly qOut = new Float32Array(ACTION_COUNT);
  private readonly qNextOnline = new Float32Array(ACTION_COUNT);
  private readonly qNextTarget = new Float32Array(ACTION_COUNT);
  private readonly tmpH = new Float32Array(HIDDEN_SIZE);
  private readonly legalBuf = new Uint8Array(ACTION_COUNT);
  private readonly batchIdx = new Int32Array(BATCH_SIZE);

  private readonly replay = new ReplayBuffer();
  private readonly episodeIndices: number[] = [];

  public epsilon = EPSILON_START;

  constructor() {
    this.reset();
  }

  public reset(): void {
    // He-scaled random hidden weights and near-zero output weights (unbiased blank-slate Q ≈ 0)
    const w1Std = Math.sqrt(2 / STATE_SIZE) * 0.65;
    for (let i = 0; i < W1_SIZE; i++) {
      this.online[i] = randn() * w1Std;
    }
    for (let i = B1_OFFSET; i < W2_OFFSET; i++) {
      this.online[i] = 0;
    }
    for (let i = W2_OFFSET; i < B2_OFFSET; i++) {
      this.online[i] = randn() * 0.04;
    }
    for (let i = B2_OFFSET; i < PARAM_COUNT; i++) {
      this.online[i] = 0;
    }
    this.target.set(this.online);
    this.adamM.fill(0);
    this.adamV.fill(0);
    this.adamStep = 0;
    this.replay.clear();
    this.episodeIndices.length = 0;
    this.epsilon = EPSILON_START;
  }

  public startEpisode(): void {
    this.episodeIndices.length = 0;
  }

  public selectAction(state: Float32Array, mask: number): number {
    let legalCount = 0;
    for (let a = 0; a < ACTION_COUNT; a++) {
      if ((mask & (1 << a)) !== 0) {
        this.legalBuf[legalCount++] = a;
      }
    }
    if (legalCount === 0) return ACT_IDLE;
    if (legalCount === 1) return this.legalBuf[0];

    if (Math.random() < this.epsilon) {
      return this.legalBuf[Math.floor(Math.random() * legalCount)];
    }

    this.forward(this.online, state, 0, this.qOut, this.tmpH);
    let bestAction = this.legalBuf[0];
    let bestQ = this.qOut[bestAction];
    for (let i = 1; i < legalCount; i++) {
      const a = this.legalBuf[i];
      const q = this.qOut[a];
      if (q > bestQ) {
        bestQ = q;
        bestAction = a;
      }
    }
    return bestAction;
  }

  public observe(
    state: Float32Array,
    action: number,
    reward: number,
    nextState: Float32Array | null,
    nextMask: number,
    done: boolean
  ): void {
    const r = clamp(reward, REWARD_STEP_MIN, REWARD_STEP_MAX);
    const idx = this.replay.push(state, action, r, nextState, nextMask, done);
    this.episodeIndices.push(idx);

    // Immediate online update anchored on the newest transition + random replay
    if (this.replay.size >= MIN_REPLAY_FOR_BATCH) {
      this.trainBatch(idx, -1);
    } else {
      this.trainSingle(idx);
    }
  }

  public endEpisode(): void {
    const count = this.episodeIndices.length;
    if (this.replay.size >= MIN_REPLAY_FOR_BATCH && count > 0) {
      // Propagate terminal WIN/LOSE/DRAW reward backward through the closing sequence
      const tailLen = Math.min(count, RECENT_EPISODE_TAIL);
      for (let step = 0; step < END_ROUND_TRAIN_STEPS; step++) {
        const backA = this.episodeIndices[count - 1 - (step % tailLen)];
        const backB =
          tailLen > 1
            ? this.episodeIndices[count - 1 - ((step * 2 + 1) % tailLen)]
            : -1;
        this.trainBatch(backA, backB);
      }
    }
    this.episodeIndices.length = 0;
    this.epsilon = Math.max(EPSILON_MIN, this.epsilon * EPSILON_ROUND_DECAY);
  }

  private forward(
    params: Float32Array,
    input: Float32Array,
    inOffset: number,
    out: Float32Array,
    hid: Float32Array,
    zBuf?: Float32Array
  ): void {
    for (let j = 0; j < HIDDEN_SIZE; j++) {
      let sum = params[B1_OFFSET + j];
      const row = j * STATE_SIZE;
      for (let i = 0; i < STATE_SIZE; i++) {
        sum += params[row + i] * input[inOffset + i];
      }
      if (zBuf) zBuf[j] = sum;
      hid[j] = sum > 0 ? sum : sum * LEAKY_SLOPE;
    }

    for (let a = 0; a < ACTION_COUNT; a++) {
      let sum = params[B2_OFFSET + a];
      const row = W2_OFFSET + a * HIDDEN_SIZE;
      for (let j = 0; j < HIDDEN_SIZE; j++) {
        sum += params[row + j] * hid[j];
      }
      out[a] = sum;
    }
  }

  private argmaxMasked(q: Float32Array, mask: number): number {
    let bestA = -1;
    let bestV = -Infinity;
    for (let a = 0; a < ACTION_COUNT; a++) {
      if ((mask & (1 << a)) !== 0 && q[a] > bestV) {
        bestV = q[a];
        bestA = a;
      }
    }
    return bestA >= 0 ? bestA : ACT_IDLE;
  }

  private trainSingle(idx: number): void {
    this.batchIdx[0] = idx;
    this.runBatch(1);
  }

  private trainBatch(anchorA: number, anchorB: number): void {
    const n = this.replay.size;
    const bSize = Math.min(BATCH_SIZE, n);
    let pos = 0;
    if (anchorA >= 0 && pos < bSize) this.batchIdx[pos++] = anchorA;
    if (anchorB >= 0 && pos < bSize) this.batchIdx[pos++] = anchorB;
    while (pos < bSize) {
      this.batchIdx[pos++] = Math.floor(Math.random() * n);
    }
    this.runBatch(bSize);
  }

  private runBatch(bSize: number): void {
    const grads = this.grads;
    grads.fill(0);

    const states = this.replay.getStates();
    const nextStates = this.replay.getNextStates();
    const invB = 1 / bSize;

    for (let b = 0; b < bSize; b++) {
      const idx = this.batchIdx[b];
      const off = this.replay.getStateOffset(idx);
      const action = this.replay.getAction(idx);
      const reward = this.replay.getReward(idx);
      const done = this.replay.isDone(idx);

      let y = reward;
      if (!done) {
        const nextMask = this.replay.getNextMask(idx);
        // Double DQN: online network selects best next action, target network evaluates it
        this.forward(this.online, nextStates, off, this.qNextOnline, this.tmpH);
        const bestNext = this.argmaxMasked(this.qNextOnline, nextMask);
        this.forward(this.target, nextStates, off, this.qNextTarget, this.tmpH);
        y = clamp(reward + GAMMA * this.qNextTarget[bestNext], -TARGET_CLAMP, TARGET_CLAMP);
      }

      this.forward(this.online, states, off, this.qOut, this.h1, this.z1);
      const err = this.qOut[action] - y;
      const dQ =
        (Math.abs(err) <= HUBER_DELTA ? err : HUBER_DELTA * (err > 0 ? 1 : -1)) * invB;

      grads[B2_OFFSET + action] += dQ;
      const w2Row = W2_OFFSET + action * HIDDEN_SIZE;
      for (let j = 0; j < HIDDEN_SIZE; j++) {
        grads[w2Row + j] += dQ * this.h1[j];
        const dh = dQ * this.online[w2Row + j];
        const dz = this.z1[j] > 0 ? dh : dh * LEAKY_SLOPE;
        grads[B1_OFFSET + j] += dz;
        const w1Row = j * STATE_SIZE;
        for (let i = 0; i < STATE_SIZE; i++) {
          grads[w1Row + i] += dz * states[off + i];
        }
      }
    }

    // AdamW parameter update + soft Polyak target sync
    this.adamStep++;
    const bc1 = 1 - Math.pow(ADAM_BETA1, this.adamStep);
    const bc2 = 1 - Math.pow(ADAM_BETA2, this.adamStep);
    const online = this.online;
    const target = this.target;
    const m = this.adamM;
    const v = this.adamV;

    for (let p = 0; p < PARAM_COUNT; p++) {
      const g = clamp(grads[p], -GRAD_CLIP, GRAD_CLIP);
      const mp = ADAM_BETA1 * m[p] + (1 - ADAM_BETA1) * g;
      const vp = ADAM_BETA2 * v[p] + (1 - ADAM_BETA2) * g * g;
      m[p] = mp;
      v[p] = vp;
      const mHat = mp / bc1;
      const vHat = vp / bc2;
      const isBias = (p >= B1_OFFSET && p < W2_OFFSET) || p >= B2_OFFSET;
      const decay = isBias ? 0 : WEIGHT_DECAY * online[p];
      const next = online[p] - LEARNING_RATE * (mHat / (Math.sqrt(vHat) + ADAM_EPS) + decay);
      online[p] = Number.isFinite(next) ? clamp(next, -12, 12) : 0;
      target[p] += TARGET_TAU * (online[p] - target[p]);
    }
  }
}

/**
 * Semi-MDP controller wrapping a DoubleDQNAgent so rewards and penalties are
 * credited directly to the exact combat decision that caused them.
 */
class RLFighterController {
  public readonly agent = new DoubleDQNAgent();

  private readonly curState = new Float32Array(STATE_SIZE);
  private readonly nextState = new Float32Array(STATE_SIZE);

  private curAction = -1;
  private curReward = 0;
  private curElapsed = 0;
  private holdDuration = 0;
  private actionPhase: ActionPhase = 'none';
  private startedCommitted = false;
  private expectedMoveId: MoveId | null = null;
  private pendingSwing: PendingSwing | null = null;

  private prevSelfX: number | null = null;
  private prevOppX: number | null = null;
  private oppAttackSeq = 0;
  private prevOppState = '';
  private prevOppMoveId: MoveId | null = null;
  private reactedOppAttackSeq = -1;
  private justParried = false;

  public stats: RoundAccuracyStats = { swings: 0, landed: 0 };

  public resetAll(): void {
    this.agent.reset();
    this.beginRound();
  }

  public beginRound(): void {
    this.curAction = -1;
    this.curReward = 0;
    this.curElapsed = 0;
    this.holdDuration = 0;
    this.actionPhase = 'none';
    this.startedCommitted = false;
    this.expectedMoveId = null;
    this.pendingSwing = null;
    this.prevSelfX = null;
    this.prevOppX = null;
    this.oppAttackSeq = 0;
    this.prevOppState = '';
    this.prevOppMoveId = null;
    this.reactedOppAttackSeq = -1;
    this.justParried = false;
    this.stats = { swings: 0, landed: 0 };
    this.agent.startEpisode();
  }

  public addReward(amount: number): void {
    if (this.curAction >= 0) {
      this.curReward += amount;
    }
  }

  public onSwingStarted(moveId: MoveId, dist: number): void {
    // If a previous swing wasn't resolved yet (e.g. rapid combo cancel on whiff), resolve it now
    if (this.pendingSwing && !this.pendingSwing.resolved) {
      this.resolveWhiff(this.pendingSwing, dist);
    }
    this.stats.swings++;
    this.pendingSwing = {
      moveId,
      startDist: dist,
      resolved: false,
      dodgedAwarded: false,
      comboOffered: false,
    };
  }

  public onSwingConnected(): void {
    if (this.pendingSwing && !this.pendingSwing.resolved) {
      this.pendingSwing.resolved = true;
    }
    this.stats.landed++;
  }

  public onInterrupted(self: Fighter): void {
    if (this.pendingSwing && !this.pendingSwing.resolved) {
      const move = MOVES[this.pendingSwing.moveId];
      // Only ignore whiff penalty if interrupted before finishing active frames
      if (self.stateTime <= move.startup + move.active) {
        this.pendingSwing.resolved = true;
      }
    }
  }

  public onParrySuccess(): void {
    this.justParried = true;
  }

  public stepEnvironment(
    dt: number,
    self: Fighter,
    opp: Fighter,
    oppCtrl: RLFighterController,
    noContactTimer: number
  ): void {
    const dist = Math.abs(opp.x - self.x);
    const dirToOpp: 1 | -1 = opp.x >= self.x ? 1 : -1;
    const limit = WORLD.ARENA_HALF_WIDTH - WORLD.WALL_MARGIN;
    const backWall = dirToOpp === 1 ? self.x + limit : limit - self.x;

    // 1. Track opponent's distinct attack starts for reactive decision timing
    if (
      opp.state === 'attack' &&
      (this.prevOppState !== 'attack' || opp.moveId !== this.prevOppMoveId)
    ) {
      this.oppAttackSeq++;
    }
    this.prevOppState = opp.state;
    this.prevOppMoveId = opp.moveId;

    // 2. Resolve active swing (dodge detection & whiff penalty)
    const ps = this.pendingSwing;
    if (ps && !ps.resolved) {
      const move = MOVES[ps.moveId];
      if (self.state === 'attack' && self.moveId === ps.moveId) {
        if (self.moveHasHit) {
          ps.resolved = true;
        } else if (
          !ps.dodgedAwarded &&
          self.stateTime >= move.startup &&
          self.stateTime <= move.startup + move.active &&
          opp.state === 'dash' &&
          opp.invulnTimer > 0 &&
          dist <= move.range + 30
        ) {
          ps.dodgedAwarded = true;
          oppCtrl.addReward(RL_REWARDS.DODGE);
        } else if (self.stateTime > move.startup + move.active) {
          this.resolveWhiff(ps, dist);
        }
      } else {
        // Exited attack early (e.g. airKick touched ground or interrupted)
        const stunned =
          self.state === 'hitstun' ||
          self.state === 'guardBreak' ||
          self.state === 'knockdown' ||
          self.state === 'ko';
        if (stunned) {
          ps.resolved = true;
        } else {
          this.resolveWhiff(ps, dist);
        }
      }
    }

    // 3. Potential-based approach shaping (strictly from self's own voluntary movement)
    const voluntary =
      self.state === 'idle' ||
      self.state === 'walk' ||
      self.state === 'dash' ||
      self.state === 'jump' ||
      self.state === 'guard';
    if (this.prevSelfX !== null && this.prevOppX !== null && voluntary) {
      const prevGap = Math.max(0, Math.abs(this.prevOppX - this.prevSelfX) - APPROACH_RANGE);
      const currGap = Math.max(0, Math.abs(this.prevOppX - self.x) - APPROACH_RANGE);
      const delta = (prevGap - currGap) / APPROACH_UNIT_PX;
      if (delta !== 0) {
        this.addReward(delta * RL_REWARDS.APPROACH);
      }
    }
    this.prevSelfX = self.x;
    this.prevOppX = opp.x;

    // 4. Small continuous penalties for clearly unproductive habits
    if (self.state === 'guard' && dist > 235 && opp.state !== 'attack') {
      this.addReward(RL_REWARDS.BLOCK_FAR_PER_SEC * dt);
    }
    if (backWall < 65 && dist > 200 && voluntary) {
      this.addReward(RL_REWARDS.CORNER_CAMP_PER_SEC * dt);
    }
    if (noContactTimer > PASSIVE_GRACE && voluntary) {
      this.addReward(RL_REWARDS.PASSIVE_PER_SEC * dt);
    }
  }

  private resolveWhiff(ps: PendingSwing, endDist: number): void {
    ps.resolved = true;
    const move = MOVES[ps.moveId];
    const effectiveReach = move.range + (move.isHeavy ? 68 : 48);
    const isFar = ps.startDist > effectiveReach && endDist > move.range + 35;
    this.addReward(isFar ? RL_REWARDS.WHIFF_FAR : RL_REWARDS.WHIFF_CLOSE);
  }

  public getInput(dt: number, self: Fighter, opp: Fighter): FighterInput {
    const input = emptyInput();
    this.curElapsed += dt;

    const dirToOpp: 1 | -1 = opp.x >= self.x ? 1 : -1;
    const neutral =
      self.grounded &&
      (self.state === 'idle' || self.state === 'walk' || self.state === 'guard');
    const airborne = !self.grounded && self.state === 'jump';

    // Check if we can make a combo-link decision right after a comboable attack resolves
    let comboWindow = false;
    if (
      this.actionPhase === 'attack' &&
      self.state === 'attack' &&
      self.moveId &&
      this.pendingSwing &&
      this.pendingSwing.moveId === self.moveId &&
      !this.pendingSwing.comboOffered
    ) {
      const move = MOVES[self.moveId];
      if (move.nextCombo) {
        const readyOnHit = self.moveHasHit && self.stateTime >= move.startup + move.active * 0.55;
        const readyOnWhiff = self.stateTime > move.startup + move.active + 0.002;
        if (readyOnHit || readyOnWhiff) {
          comboWindow = true;
          this.pendingSwing.comboOffered = true;
        }
      }
    }

    let needDecision = false;
    if (this.curAction < 0) {
      needDecision = neutral || airborne;
    } else if (comboWindow) {
      needDecision = true;
    } else {
      switch (this.actionPhase) {
        case 'none':
          needDecision = neutral || airborne;
          break;

        case 'hold': {
          if (neutral || airborne) {
            if (this.curElapsed >= this.holdDuration) {
              needDecision = true;
            } else if (this.justParried && this.curElapsed >= 0.025) {
              // Let the agent immediately punish a parried opponent
              needDecision = true;
            } else if (
              this.curAction !== ACT_BLOCK &&
              neutral &&
              this.curElapsed >= 0.025 &&
              this.shouldReactToIncomingAttack(self, opp)
            ) {
              this.reactedOppAttackSeq = this.oppAttackSeq;
              needDecision = true;
            }
          }
          break;
        }

        case 'attack': {
          if (self.state === 'attack') {
            this.startedCommitted = true;
          } else if (
            self.state === 'hitstun' ||
            self.state === 'guardBreak' ||
            self.state === 'knockdown'
          ) {
            this.startedCommitted = true;
          } else if ((this.startedCommitted || this.curElapsed > 0.08) && (neutral || airborne)) {
            needDecision = true;
          }
          break;
        }

        case 'comboWait': {
          if (self.state === 'attack' && self.moveId === this.expectedMoveId) {
            this.actionPhase = 'attack';
            this.startedCommitted = true;
            this.expectedMoveId = null;
          } else if (
            self.state === 'hitstun' ||
            self.state === 'guardBreak' ||
            self.state === 'knockdown'
          ) {
            this.actionPhase = 'attack';
            this.startedCommitted = true;
            this.expectedMoveId = null;
          } else if (neutral || airborne) {
            needDecision = true;
          }
          break;
        }

        case 'comboStop': {
          if (neutral || airborne) {
            needDecision = true;
          }
          break;
        }

        case 'dash': {
          if (
            self.state === 'dash' ||
            self.state === 'hitstun' ||
            self.state === 'guardBreak' ||
            self.state === 'knockdown'
          ) {
            this.startedCommitted = true;
          } else if ((this.startedCommitted || this.curElapsed > 0.06) && (neutral || airborne)) {
            needDecision = true;
          }
          break;
        }

        case 'jump': {
          if (this.curElapsed >= JUMP_COMMIT_DUR && (airborne || neutral)) {
            needDecision = true;
          }
          break;
        }
      }
    }

    if (needDecision) {
      this.justParried = false;
      const mask = this.computeActionMask(self, comboWindow);
      this.encodeState(self, opp, comboWindow, this.nextState);

      if (this.curAction >= 0) {
        this.agent.observe(
          this.curState,
          this.curAction,
          this.curReward,
          this.nextState,
          mask,
          false
        );
      }

      const action = this.agent.selectAction(this.nextState, mask);
      this.curState.set(this.nextState);
      this.curAction = action;
      this.curReward = 0;
      this.curElapsed = 0;
      this.startedCommitted = false;
      this.expectedMoveId = null;

      // Mark current incoming attack as seen so we don't re-interrupt on the next tick
      if (opp.state === 'attack') {
        this.reactedOppAttackSeq = this.oppAttackSeq;
      }

      this.beginAction(action, self, dirToOpp, comboWindow, input);
    } else {
      this.continueAction(dirToOpp, input);
    }

    return input;
  }

  public finishRound(terminalReward: number): void {
    if (this.curAction >= 0) {
      this.curReward += terminalReward;
      this.agent.observe(this.curState, this.curAction, this.curReward, null, 0, true);
    }
    this.agent.endEpisode();
    this.curAction = -1;
    this.curReward = 0;
    this.actionPhase = 'none';
    this.pendingSwing = null;
  }

  private shouldReactToIncomingAttack(self: Fighter, opp: Fighter): boolean {
    if (opp.state !== 'attack' || !opp.moveId) return false;
    if (this.reactedOppAttackSeq === this.oppAttackSeq) return false;
    const move = MOVES[opp.moveId];
    if (opp.stateTime < REACTION_DELAY || opp.stateTime >= move.startup) return false;
    const dist = Math.abs(opp.x - self.x);
    return dist <= move.range + 95;
  }

  private computeActionMask(self: Fighter, comboWindow: boolean): number {
    if (comboWindow) {
      // Either continue the combo (LIGHT) or stop and recover (IDLE)
      return (1 << ACT_IDLE) | (1 << ACT_LIGHT);
    }
    if (!self.grounded) {
      // Airborne: steer, drift, or throw air kick
      return (1 << ACT_IDLE) | (1 << ACT_FORWARD) | (1 << ACT_BACK) | (1 << ACT_LIGHT);
    }
    let mask =
      (1 << ACT_IDLE) |
      (1 << ACT_FORWARD) |
      (1 << ACT_BACK) |
      (1 << ACT_LIGHT) |
      (1 << ACT_HEAVY) |
      (1 << ACT_SWEEP) |
      (1 << ACT_JUMP);
    if (self.stamina > 4) {
      mask |= 1 << ACT_BLOCK;
    }
    if (self.stamina >= WORLD.DASH_COST) {
      mask |= (1 << ACT_DASH_FWD) | (1 << ACT_DASH_BACK);
    }
    return mask;
  }

  private beginAction(
    action: number,
    self: Fighter,
    dirToOpp: 1 | -1,
    comboWindow: boolean,
    input: FighterInput
  ): void {
    if (comboWindow) {
      if (action === ACT_LIGHT && self.moveId) {
        input.lightPressed = true;
        this.actionPhase = 'comboWait';
        this.expectedMoveId = MOVES[self.moveId].nextCombo ?? null;
      } else {
        this.actionPhase = 'comboStop';
      }
      return;
    }

    switch (action) {
      case ACT_IDLE:
        this.actionPhase = 'hold';
        this.holdDuration = self.grounded ? HOLD_IDLE_DUR : HOLD_AIR_DUR;
        break;

      case ACT_FORWARD:
        this.actionPhase = 'hold';
        this.holdDuration = self.grounded ? HOLD_MOVE_DUR : HOLD_AIR_DUR;
        this.applyDir(input, dirToOpp);
        break;

      case ACT_BACK:
        this.actionPhase = 'hold';
        this.holdDuration = self.grounded ? HOLD_MOVE_DUR : HOLD_AIR_DUR;
        this.applyDir(input, dirToOpp === 1 ? -1 : 1);
        break;

      case ACT_LIGHT:
        this.actionPhase = 'attack';
        input.lightPressed = true;
        break;

      case ACT_HEAVY:
        this.actionPhase = 'attack';
        input.heavyPressed = true;
        break;

      case ACT_SWEEP:
        this.actionPhase = 'attack';
        input.down = true;
        input.heavyPressed = true;
        break;

      case ACT_BLOCK:
        this.actionPhase = 'hold';
        this.holdDuration = HOLD_BLOCK_DUR;
        input.down = true;
        break;

      case ACT_DASH_FWD:
        this.actionPhase = 'dash';
        this.applyDir(input, dirToOpp);
        input.dashPressed = true;
        break;

      case ACT_DASH_BACK:
        this.actionPhase = 'dash';
        this.applyDir(input, dirToOpp === 1 ? -1 : 1);
        input.dashPressed = true;
        break;

      case ACT_JUMP:
        this.actionPhase = 'jump';
        this.applyDir(input, dirToOpp);
        input.jumpPressed = true;
        break;
    }
  }

  private continueAction(dirToOpp: 1 | -1, input: FighterInput): void {
    if (this.actionPhase !== 'hold') return;
    if (this.curAction === ACT_FORWARD) {
      this.applyDir(input, dirToOpp);
    } else if (this.curAction === ACT_BACK) {
      this.applyDir(input, dirToOpp === 1 ? -1 : 1);
    } else if (this.curAction === ACT_BLOCK) {
      input.down = true;
    }
  }

  private applyDir(input: FighterInput, dir: 1 | -1): void {
    if (dir > 0) input.right = true;
    else input.left = true;
  }

  private encodeState(
    self: Fighter,
    opp: Fighter,
    comboWindow: boolean,
    out: Float32Array
  ): void {
    const dx = opp.x - self.x;
    const dist = Math.abs(dx);
    const dirToOpp: 1 | -1 = dx >= 0 ? 1 : -1;
    const limit = WORLD.ARENA_HALF_WIDTH - WORLD.WALL_MARGIN;
    const backWall = dirToOpp === 1 ? self.x + limit : limit - self.x;
    const frontWall = dirToOpp === 1 ? limit - self.x : self.x + limit;

    let oppStartup = 0;
    let oppActive = 0;
    let oppRecovery = 0;
    let oppHeavy = 0;
    if (opp.state === 'attack' && opp.moveId) {
      const m = MOVES[opp.moveId];
      if (opp.stateTime < m.startup) oppStartup = 1;
      else if (opp.stateTime <= m.startup + m.active) oppActive = 1;
      else oppRecovery = 1;
      if (m.isHeavy) oppHeavy = 1;
    }

    // Distance basis + smooth normalized distance
    out[0] = dist <= 125 ? 1 : clamp(1 - (dist - 125) / 50, 0, 1);
    out[1] = clamp(1 - Math.abs(dist - 155) / 55, 0, 1);
    out[2] = clamp((dist - 185) / 140, 0, 1);
    out[3] = clamp((dist - 56) / 560, 0, 1) * 2 - 1;

    // Arena edge proximity (symmetric to facing)
    out[4] = clamp(1 - backWall / 180, 0, 1);
    out[5] = clamp(1 - frontWall / 220, 0, 1);

    // Opponent current action / vulnerability
    out[6] = oppStartup;
    out[7] = oppActive;
    out[8] = oppRecovery;
    out[9] = oppHeavy;
    out[10] = opp.state === 'guard' ? 1 : 0;
    out[11] = opp.state === 'hitstun' || opp.state === 'guardBreak' ? 1 : 0;
    out[12] = opp.state === 'knockdown' || opp.invulnTimer > 0 ? 1 : 0;
    out[13] = !opp.grounded || opp.state === 'dash' ? 1 : 0;

    // Own & opponent resources / posture
    out[14] = clamp(self.stamina / WORLD.MAX_STAMINA, 0, 1) * 2 - 1;
    out[15] = self.stamina < 28 ? 1 : 0;
    out[16] = !self.grounded ? 1 : 0;
    out[17] = comboWindow && self.moveHasHit ? 1 : 0;
    out[18] = comboWindow && !self.moveHasHit ? 1 : 0;
    out[19] = self.state === 'guard' ? 1 : 0;
    out[20] = clamp((self.hp - opp.hp) / WORLD.MAX_HP, -1, 1);
    out[21] = opp.stamina < 38 ? 1 : 0;
  }
}

/**
 * Coordinates two independent online Reinforcement Learning (Double DQN) fighters
 * for the "ИИ vs ИИ" mode.
 */
export class ReinforcementArena {
  private generation = 1;
  private readonly blueCtrl = new RLFighterController();
  private readonly redCtrl = new RLFighterController();

  private noContactTimer = 0;
  private noDamageTimer = 0;
  private accuracyHistory: AccuracySample[] = [];
  private roundFinished = false;

  public reset(): void {
    this.generation = 1;
    this.accuracyHistory = [];
    this.noContactTimer = 0;
    this.noDamageTimer = 0;
    this.roundFinished = false;
    this.blueCtrl.resetAll();
    this.redCtrl.resetAll();
  }

  public beginRound(): void {
    this.noContactTimer = 0;
    this.noDamageTimer = 0;
    this.roundFinished = false;
    this.blueCtrl.beginRound();
    this.redCtrl.beginRound();
  }

  public getInput(side: FighterSide, dt: number, self: Fighter, opp: Fighter): FighterInput {
    return side === 'blue'
      ? this.blueCtrl.getInput(dt, self, opp)
      : this.redCtrl.getInput(dt, self, opp);
  }

  public recordStep(dt: number, blue: Fighter, red: Fighter): void {
    this.noContactTimer += dt;
    this.noDamageTimer += dt;
    this.blueCtrl.stepEnvironment(dt, blue, red, this.redCtrl, this.noContactTimer);
    this.redCtrl.stepEnvironment(dt, red, blue, this.blueCtrl, this.noContactTimer);
  }

  public isStalemate(): boolean {
    return (
      this.noContactTimer >= STALEMATE_NO_CONTACT || this.noDamageTimer >= STALEMATE_NO_DAMAGE
    );
  }

  public recordSwing(side: FighterSide, dist: number, moveId: MoveId): void {
    this.ctrlOf(side).onSwingStarted(moveId, dist);
  }

  public recordCleanHit(
    attacker: FighterSide,
    defender: FighterSide,
    defenderFighter: Fighter,
    isCounter: boolean,
    isHeavy: boolean,
    moveId: MoveId
  ): void {
    const att = this.ctrlOf(attacker);
    const def = this.ctrlOf(defender);

    att.onSwingConnected();
    def.onInterrupted(defenderFighter);

    const isCombo = moveId === 'cross' || moveId === 'roundhouse';
    let attReward = isHeavy ? RL_REWARDS.HIT_HEAVY : RL_REWARDS.HIT_LIGHT;
    if (isCombo) attReward += RL_REWARDS.COMBO_BONUS;
    if (isCounter) attReward += RL_REWARDS.COUNTER_BONUS;
    att.addReward(attReward);

    def.addReward(isHeavy ? RL_REWARDS.GOT_HIT_HEAVY : RL_REWARDS.GOT_HIT_LIGHT);

    this.noContactTimer = 0;
    this.noDamageTimer = 0;
  }

  public recordBlockedHit(
    attacker: FighterSide,
    defender: FighterSide,
    guardBroken: boolean
  ): void {
    const att = this.ctrlOf(attacker);
    const def = this.ctrlOf(defender);

    att.onSwingConnected();
    if (guardBroken) {
      att.addReward(RL_REWARDS.GUARD_BREAK);
      def.addReward(RL_REWARDS.GOT_GUARD_BROKEN);
    } else {
      att.addReward(RL_REWARDS.HIT_BLOCKED);
      def.addReward(RL_REWARDS.BLOCK);
    }

    this.noContactTimer = 0;
  }

  public recordParry(attacker: FighterSide, defender: FighterSide): void {
    const att = this.ctrlOf(attacker);
    const def = this.ctrlOf(defender);

    att.onSwingConnected();
    att.addReward(RL_REWARDS.GOT_PARRIED);
    def.addReward(RL_REWARDS.PARRY);
    def.onParrySuccess();

    this.noContactTimer = 0;
  }

  public finishRound(winner: FighterSide | 'draw'): void {
    if (this.roundFinished) return;
    this.roundFinished = true;

    const swings = this.blueCtrl.stats.swings + this.redCtrl.stats.swings;
    const landed = this.blueCtrl.stats.landed + this.redCtrl.stats.landed;
    if (swings > 0) {
      this.accuracyHistory.push({ swings, landed });
      if (this.accuracyHistory.length > ACCURACY_WINDOW) {
        this.accuracyHistory.shift();
      }
    }

    const blueTerminal =
      winner === 'blue' ? RL_REWARDS.WIN : winner === 'red' ? RL_REWARDS.LOSE : RL_REWARDS.DRAW;
    const redTerminal =
      winner === 'red' ? RL_REWARDS.WIN : winner === 'blue' ? RL_REWARDS.LOSE : RL_REWARDS.DRAW;

    this.blueCtrl.finishRound(blueTerminal);
    this.redCtrl.finishRound(redTerminal);

    this.generation++;
  }

  public getStats(): NeuroHudStats {
    let swings = 0;
    let landed = 0;
    for (const s of this.accuracyHistory) {
      swings += s.swings;
      landed += s.landed;
    }
    if (!this.roundFinished) {
      swings += this.blueCtrl.stats.swings + this.redCtrl.stats.swings;
      landed += this.blueCtrl.stats.landed + this.redCtrl.stats.landed;
    }
    const accuracy = swings > 0 ? Math.round(clamp((landed / swings) * 100, 0, 100)) : 0;
    return {
      generation: this.generation,
      accuracy,
    };
  }

  private ctrlOf(side: FighterSide): RLFighterController {
    return side === 'blue' ? this.blueCtrl : this.redCtrl;
  }
}
