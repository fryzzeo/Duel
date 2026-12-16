import { FighterAI, emptyInput } from './ai';
import { sound } from './audio';
import { MOVES, moveDuration } from './moves';
import { ReinforcementArena } from './rl';
import { ArenaRenderer, getFighterAnchors } from './renderer';
import {
  WORLD,
  type Camera,
  type ClothNode,
  type DustMote,
  type EveSpeed,
  type Fighter,
  type FighterInput,
  type FighterSide,
  type FloorScuff,
  type GameConfig,
  type GamePhase,
  type GhostEcho,
  type HudSnapshot,
  type ImpactSlash,
  type MoveId,
  type Particle,
  type ShockRing,
  type SlashArc,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function createRibbon(x: number, y: number, count: number, segLen: number, dir: number): ClothNode[] {
  const nodes: ClothNode[] = [];
  for (let i = 0; i < count; i++) {
    const nx = x - dir * i * segLen;
    const ny = y + i * 2;
    nodes.push({ x: nx, y: ny, px: nx, py: ny });
  }
  return nodes;
}

function createFighter(side: FighterSide): Fighter {
  const isBlue = side === 'blue';
  const startX = isBlue ? -210 : 210;
  const facing: 1 | -1 = isBlue ? 1 : -1;
  return {
    side,
    x: startX,
    y: 0,
    vx: 0,
    vy: 0,
    facing,
    grounded: true,
    hp: WORLD.MAX_HP,
    trailHp: WORLD.MAX_HP,
    trailDelay: 0,
    stamina: WORLD.MAX_STAMINA,
    staminaRegenDelay: 0,
    state: 'idle',
    stateTime: 0,
    stateDuration: 0,
    moveId: null,
    moveHasHit: false,
    moveLungeDone: false,
    moveArcSpawned: false,
    comboQueued: false,
    bufferedAction: null,
    bufferTimer: 0,
    guardStartTime: -10,
    wasDown: false,
    parryFlash: 0,
    hitFlash: 0,
    dashDir: facing,
    invulnTimer: 0,
    dashThroughTimer: 0,
    hitHeavy: false,
    walkCycle: 0,
    breathPhase: isBlue ? 0 : Math.PI * 0.85,
    stepTimer: 0,
    roundsWon: 0,
    headbandA: createRibbon(startX - facing * 12, -148, 8, 7.5, facing),
    headbandB: createRibbon(startX - facing * 12, -148, 6, 7.0, facing),
    sash: createRibbon(startX - facing * 8, -78, 7, 6.2, facing),
    echoTimer: 0,
  };
}

function snapRibbons(f: Fighter): void {
  const anchors = getFighterAnchors(f);
  f.headbandA = createRibbon(anchors.head.x, anchors.head.y, 8, 7.5, f.facing);
  f.headbandB = createRibbon(anchors.head.x, anchors.head.y, 6, 7.0, f.facing);
  f.sash = createRibbon(anchors.waist.x, anchors.waist.y, 7, 6.2, f.facing);
}

function createMotes(): DustMote[] {
  const motes: DustMote[] = [];
  for (let i = 0; i < 30; i++) {
    motes.push({
      x: Math.random() * 1600,
      y: -30 - Math.random() * 440,
      r: 0.9 + Math.random() * 1.6,
      vx: 4 + Math.random() * 9,
      vy: -2 + Math.random() * 4,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.16 + Math.random() * 0.28,
    });
  }
  return motes;
}

interface PendingInput {
  light: boolean;
  heavy: boolean;
  dash: boolean;
  jump: boolean;
}

interface HeldInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private renderer = new ArenaRenderer();
  private onHud: (snap: HudSnapshot) => void;

  private rafId: number | null = null;
  private lastFrameTs = 0;
  private accumulator = 0;
  private width = 1280;
  private height = 720;

  private time = 0;
  private hitstop = 0;
  private timeScale = 1;
  private contrastFlash = 0;

  private config: GameConfig = {
    mode: 'pve',
    difficulty: 'smart',
    playerSide: 'blue',
  };

  private phase: GamePhase = 'menu';
  private paused = false;
  private round = 1;
  private timer: number = WORLD.ROUND_DURATION;
  private phaseTimer = 0;
  private bannerText: string | null = null;
  private bannerKey = 0;
  private winner: FighterSide | 'draw' | null = null;

  private blue: Fighter = createFighter('blue');
  private red: Fighter = createFighter('red');
  private aiBlue = new FighterAI(0.28);
  private aiRed = new FighterAI(-0.22);
  private neuro = new ReinforcementArena();
  private eveSpeed: EveSpeed = 1;

  private heldP1: HeldInput = { left: false, right: false, up: false, down: false };
  private heldP2: HeldInput = { left: false, right: false, up: false, down: false };
  private pendingP1: PendingInput = { light: false, heavy: false, dash: false, jump: false };
  private pendingP2: PendingInput = { light: false, heavy: false, dash: false, jump: false };

  private camera: Camera = {
    x: 0,
    y: 0,
    zoom: 1,
    shakeX: 0,
    shakeY: 0,
    shakeMag: 0,
  };

  private particles: Particle[] = [];
  private slashes: SlashArc[] = [];
  private rings: ShockRing[] = [];
  private impactSlashes: ImpactSlash[] = [];
  private scuffs: FloorScuff[] = [];
  private echoes: GhostEcho[] = [];
  private motes: DustMote[] = createMotes();

  private hudEmitTimer = 0;

  constructor(canvas: HTMLCanvasElement, onHud: (snap: HudSnapshot) => void) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D context unavailable');
    this.ctx = ctx;
    this.onHud = onHud;

    snapRibbons(this.blue);
    snapRibbons(this.red);
    this.resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
    this.updateCamera(1);
    sound.setSilent(true);
    this.emitHud(true);
  }

  public resize(width: number, height: number): void {
    const w = Math.max(320, Math.floor(width));
    const h = Math.max(240, Math.floor(height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastFrameTs = performance.now();
    const tick = (ts: number) => {
      const rawDt = Math.min(0.05, Math.max(0, (ts - this.lastFrameTs) / 1000));
      this.lastFrameTs = ts;
      this.frame(rawDt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public setConfig(config: GameConfig): void {
    const prevMode = this.config.mode;
    this.config = { ...config };
    if (prevMode !== this.config.mode && this.isNeuroActive()) {
      this.neuro.beginRound();
    }
    this.syncAudioSilence();
    if (this.phase !== 'menu') {
      this.emitHud(true);
    }
  }

  public setEveSpeed(speed: EveSpeed): void {
    if (this.eveSpeed === speed) return;
    this.eveSpeed = speed;
    this.syncAudioSilence();
    if (speed === 1) {
      this.bannerText = null;
      this.contrastFlash = 0;
    } else if (this.config.mode === 'eve' && this.phase === 'matchEnd') {
      this.startMatch();
      return;
    }
    this.emitHud(true);
  }

  public resetNeuro(): void {
    this.neuro.reset();
    if (this.config.mode === 'eve' && this.phase !== 'menu') {
      this.startMatch();
    } else {
      this.emitHud(true);
    }
  }

  private isNeuroActive(): boolean {
    return this.config.mode === 'eve' && this.phase !== 'menu';
  }

  private getEffectiveSpeed(): EveSpeed {
    return this.isNeuroActive() ? this.eveSpeed : 1;
  }

  private syncAudioSilence(): void {
    sound.setSilent(this.phase === 'menu' || this.getEffectiveSpeed() > 1);
  }

  public startMatch(config?: GameConfig): void {
    if (config) this.config = { ...config };
    sound.unlock();
    this.paused = false;
    this.round = 1;
    this.winner = null;
    this.blue.roundsWon = 0;
    this.red.roundsWon = 0;
    this.scuffs = [];
    this.clearPendingInputs();
    this.phase = 'roundIntro';
    this.syncAudioSilence();
    this.beginRound();
    this.emitHud(true);
  }

  public returnToMenu(): void {
    this.paused = false;
    this.phase = 'menu';
    this.winner = null;
    this.bannerText = null;
    this.timeScale = 1;
    this.hitstop = 0;
    this.clearVfx();
    this.clearPendingInputs();
    this.resetFightersForRound();
    this.syncAudioSilence();
    this.emitHud(true);
  }

  public setPaused(paused: boolean): void {
    if (this.phase === 'menu' || this.phase === 'matchEnd') return;
    this.paused = paused;
    if (paused) this.clearHeldAndPending();
    this.emitHud(true);
  }

  public togglePause(): void {
    this.setPaused(!this.paused);
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  public setHeld(player: 1 | 2, dir: keyof HeldInput, value: boolean): void {
    const target = player === 1 ? this.heldP1 : this.heldP2;
    target[dir] = value;
  }

  public triggerAction(player: 1 | 2, action: keyof PendingInput): void {
    const target = player === 1 ? this.pendingP1 : this.pendingP2;
    target[action] = true;
  }

  public clearHeldAndPending(): void {
    this.heldP1 = { left: false, right: false, up: false, down: false };
    this.heldP2 = { left: false, right: false, up: false, down: false };
    this.clearPendingInputs();
  }

  private clearPendingInputs(): void {
    this.pendingP1 = { light: false, heavy: false, dash: false, jump: false };
    this.pendingP2 = { light: false, heavy: false, dash: false, jump: false };
  }

  private clearVfx(): void {
    this.particles = [];
    this.slashes = [];
    this.rings = [];
    this.impactSlashes = [];
    this.echoes = [];
    this.contrastFlash = 0;
  }

  private resetFightersForRound(): void {
    const blueWins = this.blue.roundsWon;
    const redWins = this.red.roundsWon;
    this.blue = createFighter('blue');
    this.red = createFighter('red');
    this.blue.roundsWon = blueWins;
    this.red.roundsWon = redWins;
    snapRibbons(this.blue);
    snapRibbons(this.red);
    this.aiBlue.reset();
    this.aiRed.reset();
  }

  private showBanner(text: string): void {
    this.bannerText = text;
    this.bannerKey++;
  }

  private beginRound(): void {
    const fast = this.config.mode === 'eve' && this.eveSpeed > 1;
    this.phase = 'roundIntro';
    this.phaseTimer = fast ? 0.2 : 1.15;
    this.timer = WORLD.ROUND_DURATION;
    this.timeScale = 1;
    this.hitstop = 0;
    this.clearVfx();
    this.resetFightersForRound();
    if (this.config.mode === 'eve') {
      this.neuro.beginRound();
    }
    if (!fast) {
      this.showBanner(`РАУНД ${this.round}`);
      sound.playGong(false);
    } else {
      this.bannerText = null;
    }
  }

  private frame(rawDt: number): void {
    if (!this.paused) {
      const speed = this.getEffectiveSpeed();
      if (speed === 1) {
        if (this.hitstop > 0) {
          this.hitstop = Math.max(0, this.hitstop - rawDt);
          this.updateCameraShake(rawDt);
          this.contrastFlash = Math.max(0, this.contrastFlash - rawDt * 4.5);
        } else {
          // Recover slow-motion gracefully
          if (this.timeScale < 1) {
            this.timeScale = Math.min(1, this.timeScale + rawDt * 0.92);
          }
          const scaledDt = rawDt * this.timeScale;
          const step = 1 / 120;
          this.accumulator = Math.min(0.08, this.accumulator + scaledDt);
          while (this.accumulator >= step) {
            this.fixedUpdate(step);
            this.accumulator -= step;
          }
          this.updatePhase(rawDt);
        }
      } else {
        // Accelerated simulation for 20x AI vs AI evolution (identical 1/120 physics)
        const step = 1 / 120;
        let budget = Math.min(0.04, rawDt) * speed;
        let steps = 0;
        const maxSteps = 96;
        while (budget >= step && steps < maxSteps && !this.paused && this.getEffectiveSpeed() > 1) {
          budget -= step;
          steps++;
          if (this.hitstop > 0) {
            this.hitstop = Math.max(0, this.hitstop - step);
            this.contrastFlash = 0;
          } else {
            this.timeScale = 1;
            this.fixedUpdate(step);
            this.updatePhase(step);
          }
        }
        this.contrastFlash = 0;
      }
      this.updateCamera(rawDt);
      this.hudEmitTimer -= rawDt;
      if (this.hudEmitTimer <= 0) {
        this.emitHud(false);
        this.hudEmitTimer = 1 / 30;
      }
    }

    this.renderer.render(this.ctx, this.width, this.height, {
      time: this.time,
      camera: this.camera,
      blue: this.blue,
      red: this.red,
      particles: this.particles,
      slashes: this.slashes,
      rings: this.rings,
      impactSlashes: this.impactSlashes,
      scuffs: this.scuffs,
      motes: this.motes,
      echoes: this.echoes,
      contrastFlash: this.contrastFlash,
    });
  }

  private updatePhase(rawDt: number): void {
    const fast = this.getEffectiveSpeed() > 1;
    if (this.phase === 'roundIntro') {
      this.phaseTimer -= rawDt;
      if (this.phaseTimer <= 0) {
        this.phase = 'fighting';
        if (!fast) this.showBanner('БОЙ');
        this.notifyHud(true);
      }
    } else if (this.phase === 'fighting') {
      this.timer = Math.max(0, this.timer - rawDt);
      const timedOut = this.timer <= 0 || (this.isNeuroActive() && this.neuro.isStalemate());
      if (timedOut) {
        if (this.blue.hp > this.red.hp) {
          this.finishRound('blue');
        } else if (this.red.hp > this.blue.hp) {
          this.finishRound('red');
        } else {
          this.finishRound('draw');
        }
      }
    } else if (this.phase === 'roundEnd') {
      this.phaseTimer -= rawDt;
      if (this.phaseTimer <= 0) {
        if (
          this.blue.roundsWon >= WORLD.ROUNDS_TO_WIN ||
          this.red.roundsWon >= WORLD.ROUNDS_TO_WIN
        ) {
          if (this.config.mode === 'eve' && fast) {
            // Keep accelerated evolution running continuously without flickering match-end overlay
            this.blue.roundsWon = 0;
            this.red.roundsWon = 0;
            this.round = 1;
            this.scuffs = [];
            this.beginRound();
            this.notifyHud(true);
          } else {
            this.phase = 'matchEnd';
            this.phaseTimer = WORLD.AUTO_NEXT_DELAY;
            this.bannerText = null;
            if (this.blue.roundsWon > this.red.roundsWon) this.winner = 'blue';
            else if (this.red.roundsWon > this.blue.roundsWon) this.winner = 'red';
            else this.winner = 'draw';
            this.notifyHud(true);
          }
        } else {
          this.round++;
          this.beginRound();
          this.notifyHud(true);
        }
      }
    } else if (this.phase === 'matchEnd') {
      if (this.config.mode === 'eve') {
        this.phaseTimer -= rawDt;
        if (this.phaseTimer <= 0) {
          this.startMatch();
        }
      }
    }
  }

  private finishRound(roundWinner: FighterSide | 'draw'): void {
    if (this.phase !== 'fighting') return;
    const fast = this.getEffectiveSpeed() > 1;
    this.phase = 'roundEnd';
    this.phaseTimer = fast ? 0.35 : 2.05;
    this.clearPendingInputs();

    if (roundWinner === 'blue') {
      this.blue.roundsWon++;
      if (this.blue.state !== 'ko') {
        this.blue.state = 'victory';
        this.blue.stateTime = 0;
        this.blue.vx *= 0.2;
      }
      if (!fast) this.showBanner('СИНИЙ');
    } else if (roundWinner === 'red') {
      this.red.roundsWon++;
      if (this.red.state !== 'ko') {
        this.red.state = 'victory';
        this.red.stateTime = 0;
        this.red.vx *= 0.2;
      }
      if (!fast) this.showBanner('КРАСНЫЙ');
    } else {
      this.blue.roundsWon = Math.min(WORLD.ROUNDS_TO_WIN - 1, this.blue.roundsWon + 1);
      this.red.roundsWon = Math.min(WORLD.ROUNDS_TO_WIN - 1, this.red.roundsWon + 1);
      if (!fast) this.showBanner('НИЧЬЯ');
    }

    if (this.isNeuroActive()) {
      this.neuro.finishRound(roundWinner);
    }

    if (!fast) sound.playGong(true);
    this.notifyHud(true);
  }

  private gatherInput(side: FighterSide, dt: number): FighterInput {
    const canFight = this.phase === 'fighting' || this.phase === 'menu';
    if (!canFight) return emptyInput();

    if (this.phase === 'menu') {
      return side === 'blue'
        ? this.aiBlue.update(dt, this.blue, this.red, 'smart')
        : this.aiRed.update(dt, this.red, this.blue, 'smart');
    }

    if (this.config.mode === 'eve') {
      return side === 'blue'
        ? this.neuro.getInput('blue', dt, this.blue, this.red)
        : this.neuro.getInput('red', dt, this.red, this.blue);
    }

    if (this.config.mode === 'pvp') {
      const held = side === 'blue' ? this.heldP1 : this.heldP2;
      const pend = side === 'blue' ? this.pendingP1 : this.pendingP2;
      const out: FighterInput = {
        left: held.left,
        right: held.right,
        up: held.up,
        down: held.down,
        lightPressed: pend.light,
        heavyPressed: pend.heavy,
        dashPressed: pend.dash,
        jumpPressed: pend.jump,
      };
      pend.light = false;
      pend.heavy = false;
      pend.dash = false;
      pend.jump = false;
      return out;
    }

    // PvE
    if (side === this.config.playerSide) {
      const out: FighterInput = {
        left: this.heldP1.left,
        right: this.heldP1.right,
        up: this.heldP1.up,
        down: this.heldP1.down,
        lightPressed: this.pendingP1.light,
        heavyPressed: this.pendingP1.heavy,
        dashPressed: this.pendingP1.dash,
        jumpPressed: this.pendingP1.jump,
      };
      this.clearPendingInputs();
      return out;
    }

    return side === 'blue'
      ? this.aiBlue.update(dt, this.blue, this.red, this.config.difficulty)
      : this.aiRed.update(dt, this.red, this.blue, this.config.difficulty);
  }

  private fixedUpdate(dt: number): void {
    this.time += dt;
    this.contrastFlash = Math.max(0, this.contrastFlash - dt * 4.5);

    const inputBlue = this.gatherInput('blue', dt);
    const inputRed = this.gatherInput('red', dt);
    if (this.phase !== 'fighting') {
      this.clearPendingInputs();
    }

    this.updateFighter(this.blue, this.red, inputBlue, dt);
    this.updateFighter(this.red, this.blue, inputRed, dt);

    // Keep fighters from overlapping horizontally (unless dashing through or jumping high)
    this.resolvePushbox();

    // Track step rewards, whiffs, dodges & stalemate timer for RL in AI vs AI
    if (this.phase === 'fighting' && this.isNeuroActive()) {
      this.neuro.recordStep(dt, this.blue, this.red);
    }

    // Check active attack hitboxes
    if (this.phase === 'fighting' || this.phase === 'menu') {
      this.checkAttackHit(this.blue, this.red);
      this.checkAttackHit(this.red, this.blue);
    }

    // In menu attract mode, gently keep fighters alive for endless serene sparring
    if (this.phase === 'menu') {
      for (const f of [this.blue, this.red]) {
        if (f.hp < 35) f.hp = WORLD.MAX_HP;
        if (f.trailHp < f.hp) f.trailHp = f.hp;
        if (f.state === 'ko') {
          f.state = 'knockdown';
          f.stateDuration = 0.7;
          f.hp = WORLD.MAX_HP;
        }
      }
    }

    // Update Verlet cloth ribbons
    this.updateFighterRibbons(this.blue, dt);
    this.updateFighterRibbons(this.red, dt);

    // Update VFX
    this.updateVfx(dt);
  }

  private updateFighter(f: Fighter, opp: Fighter, input: FighterInput, dt: number): void {
    f.stateTime += dt;
    f.breathPhase += dt * 3.2;
    f.hitFlash = Math.max(0, f.hitFlash - dt);
    f.parryFlash = Math.max(0, f.parryFlash - dt);
    f.invulnTimer = Math.max(0, f.invulnTimer - dt);
    f.dashThroughTimer = Math.max(0, f.dashThroughTimer - dt);
    f.staminaRegenDelay = Math.max(0, f.staminaRegenDelay - dt);

    // Smooth delayed damage bar
    if (f.trailDelay > 0) {
      f.trailDelay -= dt;
    } else if (f.trailHp > f.hp) {
      f.trailHp = Math.max(f.hp, f.trailHp - dt * 44);
    }

    // Stamina regeneration when not blocking/attacking/broken
    if (
      f.staminaRegenDelay <= 0 &&
      f.state !== 'guard' &&
      f.state !== 'dash' &&
      f.state !== 'guardBreak' &&
      f.state !== 'ko'
    ) {
      const rate = f.state === 'attack' ? WORLD.STAMINA_REGEN * 0.25 : WORLD.STAMINA_REGEN;
      f.stamina = Math.min(WORLD.MAX_STAMINA, f.stamina + rate * dt);
    }

    // Record fresh guard press timestamp (holding block cannot auto-parry follow-ups)
    const freshGuardPress = input.down && !f.wasDown;
    f.wasDown = input.down;

    // Input buffering
    if (input.dashPressed) {
      f.bufferedAction = 'dash';
      f.bufferTimer = WORLD.BUFFER_WINDOW;
    } else if (input.heavyPressed) {
      f.bufferedAction = 'heavy';
      f.bufferTimer = WORLD.BUFFER_WINDOW;
    } else if (input.lightPressed) {
      f.bufferedAction = 'light';
      f.bufferTimer = WORLD.BUFFER_WINDOW;
    } else if (input.jumpPressed) {
      f.bufferedAction = 'jump';
      f.bufferTimer = WORLD.BUFFER_WINDOW;
    } else if (f.bufferTimer > 0) {
      f.bufferTimer -= dt;
      if (f.bufferTimer <= 0) f.bufferedAction = null;
    }

    const dirToOpp: 1 | -1 = opp.x >= f.x ? 1 : -1;
    const moveAxis = (input.right ? 1 : 0) - (input.left ? 1 : 0);

    // Auto-face opponent in neutral states
    if (f.state === 'idle' || f.state === 'walk' || f.state === 'guard' || f.state === 'victory') {
      f.facing = dirToOpp;
    }

    // State machine
    switch (f.state) {
      case 'idle':
      case 'walk':
      case 'guard': {
        if (this.tryConsumeAction(f, input, moveAxis)) break;

        if (input.down && f.grounded && f.stamina > 4) {
          if (f.state !== 'guard') {
            f.state = 'guard';
            f.stateTime = 0;
          }
          if (freshGuardPress) {
            f.guardStartTime = this.time;
          }
          f.vx *= Math.pow(0.0008, dt);
        } else if (moveAxis !== 0) {
          if (f.state !== 'walk') {
            f.state = 'walk';
            f.stateTime = 0;
          }
          const forward = moveAxis === f.facing;
          const speed = forward ? WORLD.MOVE_SPEED_FWD : WORLD.MOVE_SPEED_BACK;
          f.vx += (moveAxis * speed - f.vx) * Math.min(1, dt * 19);
          f.walkCycle += dt * (forward ? 12.5 : 10.5) * (forward ? 1 : -1);
          f.stepTimer -= dt;
          if (f.stepTimer <= 0) {
            f.stepTimer = forward ? 0.25 : 0.3;
            sound.playStep(false);
            this.spawnDustBurst(f.x, 0, -moveAxis, 2, 'mid', 0.45);
          }
        } else {
          if (f.state !== 'idle') {
            f.state = 'idle';
            f.stateTime = 0;
          }
          f.vx *= Math.pow(0.0004, dt);
          if (Math.abs(f.vx) < 2) f.vx = 0;
        }
        break;
      }

      case 'jump': {
        // Gentle air steering
        if (moveAxis !== 0) {
          f.vx = clamp(
            f.vx + moveAxis * WORLD.AIR_ACCEL * dt,
            -WORLD.AIR_MAX_SPEED,
            WORLD.AIR_MAX_SPEED
          );
        }
        if ((f.bufferedAction === 'light' || f.bufferedAction === 'heavy') && f.stateTime > 0.05) {
          f.bufferedAction = null;
          f.bufferTimer = 0;
          f.facing = dirToOpp;
          this.startMove(f, 'airKick');
        }
        break;
      }

      case 'dash': {
        const progress = f.stateTime / f.stateDuration;
        const speed = WORLD.DASH_SPEED * (1 - progress * 0.62);
        f.vx = f.dashDir * speed;
        f.echoTimer -= dt;
        if (f.echoTimer <= 0 && progress < 0.78) {
          f.echoTimer = 0.048;
          this.echoes.push({
            x: f.x,
            y: f.y,
            facing: f.facing,
            dashDir: f.dashDir,
            state: 'dash',
            stateTime: f.stateTime,
            moveId: null,
            alpha: 0.12,
            life: 0.18,
            maxLife: 0.18,
          });
        }
        if (f.stateTime >= f.stateDuration) {
          f.state = f.grounded ? 'idle' : 'jump';
          f.stateTime = 0;
          f.vx *= 0.42;
        }
        break;
      }

      case 'attack': {
        const move = f.moveId ? MOVES[f.moveId] : null;
        if (!move) {
          f.state = 'idle';
          break;
        }
        // Trigger forward momentum lunge
        if (!f.moveLungeDone && f.stateTime >= move.lungeAt) {
          f.moveLungeDone = true;
          if (!move.isAerial) {
            f.vx = f.facing * move.lungeX;
          } else {
            f.vx += f.facing * move.lungeX;
            f.vy = Math.max(f.vy, 110);
          }
          if (!move.isAerial && move.isHeavy) {
            this.spawnDustBurst(f.x - f.facing * 18, 0, -f.facing, 5, 'light', 0.7);
            this.spawnScuff(f.x - f.facing * 12, 26);
          }
        }

        // Spawn monochrome brush arc & whoosh right at strike extension
        if (!f.moveArcSpawned && f.stateTime >= Math.max(0.02, move.startup - 0.028)) {
          f.moveArcSpawned = true;
          sound.playWhoosh(move.isHeavy ? 'heavy' : 'light');
          this.slashes.push({
            x: f.x,
            y: f.y,
            facing: f.facing,
            style: move.arcStyle,
            life: move.isHeavy ? 0.19 : 0.13,
            maxLife: move.isHeavy ? 0.19 : 0.13,
          });
        }

        if (!move.isAerial) {
          f.vx *= Math.pow(0.0018, dt);
        }

        // Queue next link in 3-hit light combo
        if (
          move.nextCombo &&
          f.stateTime >= (move.comboWindowStart ?? 0.08) &&
          f.bufferedAction === 'light'
        ) {
          f.comboQueued = true;
          f.bufferedAction = null;
          f.bufferTimer = 0;
        }

        // Execute combo link cleanly right as active phase finishes
        if (
          move.nextCombo &&
          f.comboQueued &&
          f.stateTime >= move.startup + move.active + 0.015
        ) {
          f.facing = dirToOpp;
          this.startMove(f, move.nextCombo);
          break;
        }

        // End of attack
        if (f.stateTime >= f.stateDuration) {
          f.moveId = null;
          f.state = f.grounded ? 'idle' : 'jump';
          f.stateTime = 0;
        }
        break;
      }

      case 'hitstun':
      case 'guardBreak': {
        f.vx *= Math.pow(f.grounded ? 0.0025 : 0.35, dt);
        if (f.grounded && Math.abs(f.vx) > 220 && Math.random() < dt * 18) {
          this.spawnDustBurst(f.x, 0, -Math.sign(f.vx), 1, 'light', 0.5);
          this.spawnScuff(f.x, 14);
        }
        if (f.stateTime >= f.stateDuration && f.grounded) {
          if (f.state === 'guardBreak') {
            f.stamina = Math.max(f.stamina, 55);
          }
          f.state = 'idle';
          f.stateTime = 0;
        }
        break;
      }

      case 'knockdown': {
        f.vx *= Math.pow(f.grounded ? 0.002 : 0.5, dt);
        if (f.stateTime >= f.stateDuration && f.grounded) {
          f.state = 'idle';
          f.stateTime = 0;
          f.invulnTimer = 0.22;
        }
        break;
      }

      case 'ko': {
        f.vx *= Math.pow(f.grounded ? 0.003 : 0.6, dt);
        break;
      }

      case 'victory': {
        f.vx *= Math.pow(0.001, dt);
        break;
      }
    }

    // Integrate physics
    const wasGrounded = f.grounded;
    f.x += f.vx * dt;
    if (!f.grounded || f.vy < 0) {
      f.vy += WORLD.GRAVITY * dt;
      f.y += f.vy * dt;
    }

    // Floor collision
    if (f.y >= 0) {
      f.y = 0;
      if (!wasGrounded) {
        f.grounded = true;
        const impact = Math.abs(f.vy);
        if (impact > 260) {
          sound.playStep(true);
          this.spawnDustBurst(f.x, 0, 0, impact > 620 ? 8 : 5, 'light', 0.65);
          if (f.state === 'ko' || f.state === 'knockdown') {
            this.addShake(impact > 520 ? 5.5 : 3);
            this.spawnScuff(f.x, 38);
          }
        }
        if (f.state === 'jump' || (f.state === 'attack' && f.moveId === 'airKick')) {
          f.moveId = null;
          f.state = 'idle';
          f.stateTime = 0;
          f.vx *= 0.45;
        }
      }
      f.vy = 0;
    } else {
      f.grounded = false;
    }

    // Arena wall clamp
    const limit = WORLD.ARENA_HALF_WIDTH - WORLD.WALL_MARGIN;
    if (f.x < -limit) {
      f.x = -limit;
      if (f.vx < -280 && (f.state === 'hitstun' || f.state === 'knockdown' || f.state === 'ko')) {
        f.vx = -f.vx * 0.28;
        this.addShake(4);
      } else if (f.vx < 0) {
        f.vx = 0;
      }
    } else if (f.x > limit) {
      f.x = limit;
      if (f.vx > 280 && (f.state === 'hitstun' || f.state === 'knockdown' || f.state === 'ko')) {
        f.vx = -f.vx * 0.28;
        this.addShake(4);
      } else if (f.vx > 0) {
        f.vx = 0;
      }
    }
  }

  private tryConsumeAction(f: Fighter, input: FighterInput, moveAxis: number): boolean {
    if (!f.bufferedAction) return false;
    const action = f.bufferedAction;

    if (action === 'dash' && f.stamina >= WORLD.DASH_COST) {
      f.bufferedAction = null;
      f.bufferTimer = 0;
      f.stamina -= WORLD.DASH_COST;
      f.staminaRegenDelay = 0.35;
      f.state = 'dash';
      f.stateTime = 0;
      f.stateDuration = WORLD.DASH_DURATION;
      f.dashDir = moveAxis !== 0 ? (moveAxis > 0 ? 1 : -1) : f.facing;
      f.invulnTimer = 0.14;
      f.dashThroughTimer = f.dashDir === f.facing ? 0.18 : 0;
      f.echoTimer = 0.01;
      sound.playWhoosh('dash');
      this.spawnDustBurst(f.x, 0, -f.dashDir, 7, 'light', 0.72);
      this.spawnScuff(f.x, 32);
      return true;
    }

    if (action === 'jump' && f.grounded) {
      f.bufferedAction = null;
      f.bufferTimer = 0;
      f.state = 'jump';
      f.stateTime = 0;
      f.grounded = false;
      f.vy = WORLD.JUMP_VELOCITY;
      f.vx = moveAxis * WORLD.AIR_MAX_SPEED * 0.88;
      sound.playWhoosh('light');
      this.spawnDustBurst(f.x, 0, 0, 6, 'light', 0.62);
      return true;
    }

    if (action === 'heavy') {
      f.bufferedAction = null;
      f.bufferTimer = 0;
      this.startMove(f, input.down ? 'sweep' : 'heavy');
      return true;
    }

    if (action === 'light') {
      f.bufferedAction = null;
      f.bufferTimer = 0;
      this.startMove(f, 'jab');
      return true;
    }

    return false;
  }

  private startMove(f: Fighter, moveId: MoveId): void {
    const move = MOVES[moveId];
    f.state = 'attack';
    f.moveId = moveId;
    f.stateTime = 0;
    f.stateDuration = moveDuration(move);
    f.moveHasHit = false;
    f.moveLungeDone = false;
    f.moveArcSpawned = false;
    f.comboQueued = false;
    f.stamina = Math.max(0, f.stamina - move.staminaCost);
    f.staminaRegenDelay = 0.42;
    if (this.phase === 'fighting' && this.isNeuroActive()) {
      this.neuro.recordSwing(f.side, Math.abs(this.blue.x - this.red.x), moveId);
    }
  }

  private resolvePushbox(): void {
    const a = this.blue;
    const b = this.red;
    if (a.dashThroughTimer > 0 || b.dashThroughTimer > 0) return;
    if (Math.abs(a.y - b.y) > 95) return;

    const dx = b.x - a.x;
    const dist = Math.abs(dx);
    if (dist < WORLD.MIN_SEPARATION) {
      const overlap = (WORLD.MIN_SEPARATION - dist) * 0.5;
      const sign = dx === 0 ? 1 : Math.sign(dx);
      a.x -= sign * overlap;
      b.x += sign * overlap;

      const limit = WORLD.ARENA_HALF_WIDTH - WORLD.WALL_MARGIN;
      if (a.x < -limit) {
        const diff = -limit - a.x;
        a.x = -limit;
        b.x += diff;
      } else if (b.x > limit) {
        const diff = b.x - limit;
        b.x = limit;
        a.x -= diff;
      }
      if (b.x < -limit) {
        const diff = -limit - b.x;
        b.x = -limit;
        a.x += diff;
      } else if (a.x > limit) {
        const diff = a.x - limit;
        a.x = limit;
        b.x -= diff;
      }
    }
  }

  private checkAttackHit(att: Fighter, def: Fighter): void {
    if (att.state !== 'attack' || !att.moveId || att.moveHasHit) return;
    if (def.invulnTimer > 0 || def.state === 'ko' || def.state === 'knockdown') return;

    const move = MOVES[att.moveId];
    if (att.stateTime < move.startup || att.stateTime > move.startup + move.active) return;

    const relX = (def.x - att.x) * att.facing;
    if (relX < move.minRange - 26 || relX > move.range + 22) return;

    // Vertical overlap check (defender hurtbox spans [def.y - 152, def.y])
    const hitTop = att.y + move.hitY - move.hitHeight * 0.5;
    const hitBot = att.y + move.hitY + move.hitHeight * 0.5;
    const defTop = def.y - 152;
    const defBot = def.y;
    if (hitBot < defTop || hitTop > defBot) return;

    att.moveHasHit = true;

    const contactX = clamp(att.x + att.facing * (relX * 0.68), Math.min(att.x, def.x) - 10, Math.max(att.x, def.x) + 10);
    const contactY = att.y + move.hitY;

    const facingAttacker = def.facing !== att.facing;
    const isGuarding = def.state === 'guard' && facingAttacker;

    // 1. Perfect Parry
    if (isGuarding && this.time - def.guardStartTime <= WORLD.PARRY_WINDOW) {
      def.parryFlash = 0.09;
      def.stamina = Math.min(WORLD.MAX_STAMINA, def.stamina + 28);
      def.vx = -att.facing * 120;
      att.moveId = null;
      att.state = 'guardBreak';
      att.stateTime = 0;
      att.stateDuration = 0.62;
      att.vx = -att.facing * 260;
      this.hitstop = 0.1;
      this.contrastFlash = 0.72;
      this.addShake(6.5);
      sound.playParry();
      this.spawnParryFx(contactX, contactY);
      if (this.phase === 'fighting' && this.isNeuroActive()) {
        this.neuro.recordParry(att.side, def.side);
      }
      return;
    }

    // 2. Standard Guard Block
    if (isGuarding) {
      def.stamina = Math.max(0, def.stamina - move.postureDamage);
      def.staminaRegenDelay = 0.65;
      def.hp = Math.max(1, def.hp - move.chipDamage);
      def.trailDelay = 0.2;
      def.vx = att.facing * move.knockbackX * 0.52;
      att.vx = -att.facing * 95;
      this.hitstop = move.hitstop * 0.62;
      this.addShake(move.isHeavy ? 4.2 : 2.2);

      if (def.stamina <= 0) {
        // Posture shattered!
        def.state = 'guardBreak';
        def.stateTime = 0;
        def.stateDuration = 0.78;
        def.hitFlash = 0.055;
        this.hitstop = 0.095;
        this.addShake(7);
        sound.playGuardBreak();
        this.spawnGuardBreakFx(contactX, contactY);
      } else {
        def.state = 'hitstun';
        def.stateTime = 0;
        def.stateDuration = move.blockstun;
        def.hitHeavy = false;
        sound.playBlock();
        this.spawnBlockFx(contactX, contactY, att.facing);
      }
      if (this.phase === 'fighting' && this.isNeuroActive()) {
        this.neuro.recordBlockedHit(att.side, def.side, def.stamina <= 0);
      }
      this.notifyHud(false);
      return;
    }

    // 3. Clean Hit
    const counterBonus = def.state === 'attack' || def.state === 'guardBreak' ? 1.2 : 1;
    const damage = Math.round(move.damage * counterBonus);
    def.hp = Math.max(0, def.hp - damage);
    def.trailDelay = 0.24;
    def.hitFlash = 0.048;
    def.moveId = null;
    def.comboQueued = false;
    def.facing = att.facing === 1 ? -1 : 1;
    def.hitHeavy = move.isHeavy || counterBonus > 1;
    def.vx = att.facing * move.knockbackX * (counterBonus > 1 ? 1.15 : 1);
    if (move.knockbackY < 0) {
      def.vy = move.knockbackY;
      def.grounded = false;
    }
    att.vx *= 0.45;

    if (this.phase === 'fighting' && this.isNeuroActive()) {
      this.neuro.recordCleanHit(att.side, def.side, def, counterBonus > 1, move.isHeavy, move.id);
    }

    const isKo = def.hp <= 0 && this.phase === 'fighting';

    if (isKo) {
      def.state = 'ko';
      def.stateTime = 0;
      def.stateDuration = 99;
      def.vx = att.facing * Math.max(460, move.knockbackX * 1.18);
      def.vy = Math.min(-340, move.knockbackY - 120);
      def.grounded = false;
      this.hitstop = 0.19;
      this.timeScale = 0.22;
      this.contrastFlash = 0.92;
      this.addShake(14);
      sound.playHit(true, true);
      this.spawnHitFx(contactX, contactY, att.facing, true, true);
      this.finishRound(att.side);
    } else {
      if (move.isLow || (move.isHeavy && counterBonus > 1 && def.hp < 45)) {
        def.state = 'knockdown';
        def.stateTime = 0;
        def.stateDuration = 0.78;
      } else {
        def.state = 'hitstun';
        def.stateTime = 0;
        def.stateDuration = move.hitstun * (counterBonus > 1 ? 1.15 : 1);
      }
      this.hitstop = move.hitstop;
      this.addShake(move.isHeavy ? 7.5 : 3.2);
      sound.playHit(move.isHeavy, false);
      this.spawnHitFx(contactX, contactY, att.facing, move.isHeavy, false);
    }

    this.notifyHud(false);
  }

  private updateFighterRibbons(f: Fighter, dt: number): void {
    const anchors = getFighterAnchors(f);
    const breeze = Math.sin(this.time * 2.1 + (f.side === 'blue' ? 0 : 1.7)) * 42 + 18;
    const windX = breeze - f.vx * 0.42 - f.facing * 26;
    const windY = -f.vy * 0.18 + 380;

    this.stepRibbon(f.headbandA, anchors.head.x, anchors.head.y, 7.5, windX, windY, 0.92, dt);
    this.stepRibbon(
      f.headbandB,
      anchors.head.x,
      anchors.head.y + 1.5,
      7.0,
      windX * 0.85,
      windY * 1.18,
      0.9,
      dt
    );
    this.stepRibbon(
      f.sash,
      anchors.waist.x,
      anchors.waist.y,
      6.2,
      windX * 0.48,
      620 - f.vy * 0.14,
      0.88,
      dt
    );
  }

  private stepRibbon(
    nodes: ClothNode[],
    ax: number,
    ay: number,
    segLen: number,
    accelX: number,
    accelY: number,
    damping: number,
    dt: number
  ): void {
    if (nodes.length === 0) return;
    nodes[0].x = ax;
    nodes[0].y = ay;
    nodes[0].px = ax;
    nodes[0].py = ay;

    const dt2 = dt * dt;
    for (let i = 1; i < nodes.length; i++) {
      const n = nodes[i];
      const vx = clamp((n.x - n.px) * damping, -18, 18);
      const vy = clamp((n.y - n.py) * damping, -18, 18);
      n.px = n.x;
      n.py = n.y;
      n.x += vx + accelX * dt2;
      n.y += vy + accelY * dt2;
      if (n.y > -2) n.y = -2;
    }

    for (let iter = 0; iter < 4; iter++) {
      nodes[0].x = ax;
      nodes[0].y = ay;
      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.0001;
        const diff = (d - segLen) / d;
        if (i === 0) {
          b.x -= dx * diff;
          b.y -= dy * diff;
        } else {
          a.x += dx * diff * 0.35;
          a.y += dy * diff * 0.35;
          b.x -= dx * diff * 0.65;
          b.y -= dy * diff * 0.65;
        }
        if (b.y > -2) b.y = -2;
      }
    }
  }

  private spawnHitFx(x: number, y: number, dir: 1 | -1, heavy: boolean, ko: boolean): void {
    // Crisp hairline shockwave ring (pure white & ink black)
    this.rings.push({
      x,
      y,
      radius: 6,
      maxRadius: ko ? 128 : heavy ? 74 : 42,
      lineWidth: ko ? 4.2 : heavy ? 3 : 2,
      life: ko ? 0.42 : heavy ? 0.24 : 0.16,
      maxLife: ko ? 0.42 : heavy ? 0.24 : 0.16,
      tone: 'light',
    });
    if (heavy || ko) {
      this.rings.push({
        x,
        y,
        radius: 10,
        maxRadius: ko ? 168 : 96,
        lineWidth: ko ? 2.4 : 1.6,
        life: ko ? 0.5 : 0.28,
        maxLife: ko ? 0.5 : 0.28,
        tone: 'dark',
      });
    }

    // Sharp geometric impact diamond slashes
    const slashCount = ko ? 6 : heavy ? 4 : 2;
    for (let i = 0; i < slashCount; i++) {
      this.impactSlashes.push({
        x,
        y,
        angle: (Math.random() - 0.5) * Math.PI * 1.4,
        length: (ko ? 88 : heavy ? 54 : 32) * (0.75 + Math.random() * 0.5),
        life: ko ? 0.24 : 0.13,
        maxLife: ko ? 0.24 : 0.13,
        tone: i % 2 === 0 ? 'light' : 'dark',
      });
    }

    // Crisp monochrome sparks & ink droplets
    const count = ko ? 34 : heavy ? 18 : 10;
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * (ko ? Math.PI * 2 : 1.75);
      const speed = (ko ? 420 : heavy ? 320 : 220) * (0.45 + Math.random() * 0.95);
      const isSpark = i % 3 !== 0;
      this.particles.push({
        x,
        y,
        vx: Math.cos(spread) * speed * (ko ? 1 : dir) + (Math.random() - 0.5) * 60,
        vy: Math.sin(spread) * speed - (isSpark ? 30 : 80),
        size: isSpark ? 2.2 + Math.random() * 2.2 : 3 + Math.random() * 3.5,
        endSize: 0.4,
        alpha: 0.92,
        life: (ko ? 0.55 : heavy ? 0.34 : 0.22) * (0.75 + Math.random() * 0.45),
        maxLife: ko ? 0.55 : heavy ? 0.34 : 0.22,
        tone: i % 2 === 0 ? 'light' : 'dark',
        kind: isSpark ? 'spark' : 'droplet',
        gravity: isSpark ? 320 : 980,
        drag: isSpark ? 0.92 : 0.96,
        rotation: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 14,
      });
    }
  }

  private spawnBlockFx(x: number, y: number, dir: 1 | -1): void {
    this.rings.push({
      x,
      y,
      radius: 4,
      maxRadius: 34,
      lineWidth: 2.2,
      life: 0.15,
      maxLife: 0.15,
      tone: 'light',
    });
    this.impactSlashes.push({
      x,
      y,
      angle: Math.PI * 0.5 + (Math.random() - 0.5) * 0.2,
      length: 34,
      life: 0.11,
      maxLife: 0.11,
      tone: 'light',
    });
    for (let i = 0; i < 6; i++) {
      const ang = (Math.random() - 0.5) * 2.2;
      const spd = 120 + Math.random() * 160;
      this.particles.push({
        x,
        y,
        vx: -dir * Math.cos(ang) * spd * 0.6,
        vy: Math.sin(ang) * spd,
        size: 2.2 + Math.random() * 1.8,
        endSize: 0.4,
        alpha: 0.78,
        life: 0.22,
        maxLife: 0.22,
        tone: i % 2 === 0 ? 'light' : 'mid',
        kind: 'spark',
        gravity: 220,
        drag: 0.9,
        rotation: 0,
        vRot: 0,
      });
    }
  }

  private spawnParryFx(x: number, y: number): void {
    this.rings.push({
      x,
      y,
      radius: 8,
      maxRadius: 94,
      lineWidth: 3.4,
      life: 0.3,
      maxLife: 0.3,
      tone: 'light',
    });
    this.rings.push({
      x,
      y,
      radius: 14,
      maxRadius: 68,
      lineWidth: 1.8,
      life: 0.24,
      maxLife: 0.24,
      tone: 'dark',
    });
    // Crisp symmetric cross flash
    this.impactSlashes.push({ x, y, angle: 0, length: 78, life: 0.18, maxLife: 0.18, tone: 'light' });
    this.impactSlashes.push({ x, y, angle: Math.PI * 0.5, length: 92, life: 0.18, maxLife: 0.18, tone: 'light' });
    this.impactSlashes.push({ x, y, angle: Math.PI * 0.25, length: 42, life: 0.16, maxLife: 0.16, tone: 'dark' });
    this.impactSlashes.push({ x, y, angle: -Math.PI * 0.25, length: 42, life: 0.16, maxLife: 0.16, tone: 'dark' });

    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const spd = 220 + Math.random() * 180;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2.2,
        endSize: 0.4,
        alpha: 0.92,
        life: 0.28,
        maxLife: 0.28,
        tone: i % 2 === 0 ? 'light' : 'dark',
        kind: 'spark',
        gravity: 80,
        drag: 0.9,
        rotation: 0,
        vRot: 0,
      });
    }
  }

  private spawnGuardBreakFx(x: number, y: number): void {
    this.rings.push({
      x,
      y,
      radius: 10,
      maxRadius: 88,
      lineWidth: 2.8,
      life: 0.28,
      maxLife: 0.28,
      tone: 'dark',
    });
    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 160 + Math.random() * 240;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        size: 4 + Math.random() * 3.5,
        endSize: 0.8,
        alpha: 0.85,
        life: 0.38,
        maxLife: 0.38,
        tone: i % 2 === 0 ? 'dark' : 'light',
        kind: 'droplet',
        gravity: 780,
        drag: 0.95,
        rotation: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 16,
      });
    }
  }

  private spawnDustBurst(
    x: number,
    y: number,
    dir: number,
    count: number,
    tone: 'light' | 'mid',
    alpha: number
  ): void {
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.1;
      const spd = 45 + Math.random() * 110;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 16,
        y: y - 2 - Math.random() * 6,
        vx: (dir === 0 ? Math.random() * 2 - 1 : dir * (0.6 + Math.random() * 0.7)) * spd,
        vy: -24 - Math.random() * 65 + spread * 15,
        size: 4 + Math.random() * 4.5,
        endSize: 12 + Math.random() * 8,
        alpha,
        life: 0.32 + Math.random() * 0.24,
        maxLife: 0.56,
        tone,
        kind: 'dust',
        gravity: -18,
        drag: 0.92,
        rotation: 0,
        vRot: 0,
      });
    }
  }

  private spawnScuff(x: number, width: number): void {
    this.scuffs.push({
      x,
      width,
      alpha: 0.14 + Math.random() * 0.08,
      life: 5.5,
      maxLife: 5.5,
    });
    if (this.scuffs.length > 26) this.scuffs.shift();
  }

  private updateVfx(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      const d = Math.pow(p.drag, dt * 60);
      p.vx *= d;
      p.vy = p.vy * d + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.vRot * dt;
      if (p.kind !== 'dust' && p.y > 0) {
        p.y = 0;
        p.vy *= -0.3;
        p.vx *= 0.6;
      }
    }

    for (let i = this.slashes.length - 1; i >= 0; i--) {
      this.slashes[i].life -= dt;
      if (this.slashes[i].life <= 0) this.slashes.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].life -= dt;
      if (this.rings[i].life <= 0) this.rings.splice(i, 1);
    }
    for (let i = this.impactSlashes.length - 1; i >= 0; i--) {
      this.impactSlashes[i].life -= dt;
      if (this.impactSlashes[i].life <= 0) this.impactSlashes.splice(i, 1);
    }
    for (let i = this.echoes.length - 1; i >= 0; i--) {
      this.echoes[i].life -= dt;
      if (this.echoes[i].life <= 0) this.echoes.splice(i, 1);
    }
    for (let i = this.scuffs.length - 1; i >= 0; i--) {
      this.scuffs[i].life -= dt;
      if (this.scuffs[i].life <= 0) this.scuffs.splice(i, 1);
    }
    for (const m of this.motes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x > 1600) m.x -= 1600;
      if (m.y > -20) m.y = -440;
      if (m.y < -460) m.y = -30;
    }
  }

  private addShake(amount: number): void {
    const scaled = this.getEffectiveSpeed() > 1 ? amount * 0.25 : amount;
    this.camera.shakeMag = Math.min(18, Math.max(this.camera.shakeMag, scaled));
  }

  private updateCameraShake(dt: number): void {
    if (this.camera.shakeMag > 0.08) {
      const ang = Math.random() * Math.PI * 2;
      this.camera.shakeX = Math.cos(ang) * this.camera.shakeMag;
      this.camera.shakeY = Math.sin(ang) * this.camera.shakeMag * 0.7;
      this.camera.shakeMag *= Math.pow(0.0005, dt);
    } else {
      this.camera.shakeMag = 0;
      this.camera.shakeX = 0;
      this.camera.shakeY = 0;
    }
  }

  private updateCamera(dt: number): void {
    const midX = (this.blue.x + this.red.x) * 0.5;
    const minY = Math.min(this.blue.y, this.red.y);
    const span = Math.abs(this.blue.x - this.red.x);

    const desiredWidth = Math.max(640, span + 390);
    const zoomByWidth = this.width / desiredWidth;
    const zoomByHeight = (this.height * 0.56) / 285;
    const baseZoom = Math.min(zoomByWidth, zoomByHeight);
    const maxZoom = Math.max(0.65, Math.min(1.6, this.height / 400));
    const minZoom = Math.min(maxZoom, Math.max(0.42, Math.min(this.width / 1380, this.height / 560)));
    const targetZoom = clamp(baseZoom, minZoom, maxZoom);

    // Clamp horizontal camera pan softly inside the architectural gallery
    const visibleHalfW = (this.width * 0.5) / targetZoom;
    const maxPan = Math.max(0, WORLD.ARENA_HALF_WIDTH + 110 - visibleHalfW);
    const targetX = clamp(midX, -maxPan, maxPan);
    const targetY = clamp(minY * 0.16, -42, 0);

    const smooth = 1 - Math.pow(0.0006, dt);
    this.camera.x += (targetX - this.camera.x) * smooth;
    this.camera.y += (targetY - this.camera.y) * smooth;
    this.camera.zoom += (targetZoom - this.camera.zoom) * smooth;

    this.updateCameraShake(dt);
  }

  private notifyHud(force: boolean): void {
    if (this.getEffectiveSpeed() > 1) {
      this.hudEmitTimer = 0;
      return;
    }
    this.emitHud(force);
  }

  private emitHud(force: boolean): void {
    const autoNextProgress =
      this.phase === 'matchEnd' && this.config.mode === 'eve'
        ? clamp(1 - this.phaseTimer / WORLD.AUTO_NEXT_DELAY, 0, 1)
        : 0;

    if (!force && this.phase === 'menu') return;

    this.onHud({
      phase: this.phase,
      paused: this.paused,
      round: this.round,
      timer: Math.ceil(this.timer),
      bannerText: this.bannerText,
      bannerKey: this.bannerKey,
      winner: this.winner,
      autoNextProgress,
      eveSpeed: this.eveSpeed,
      neuro: this.neuro.getStats(),
      blue: {
        hp: this.blue.hp,
        trailHp: this.blue.trailHp,
        stamina: this.blue.stamina,
        rounds: this.blue.roundsWon,
        broken: this.blue.state === 'guardBreak',
      },
      red: {
        hp: this.red.hp,
        trailHp: this.red.trailHp,
        stamina: this.red.stamina,
        rounds: this.red.roundsWon,
        broken: this.red.state === 'guardBreak',
      },
    });
  }
}
