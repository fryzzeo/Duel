import { useCallback, useEffect, useRef, useState } from 'react';
import { Hud } from './components/Hud';
import { Overlays } from './components/Overlays';
import { sound } from './game/audio';
import { GameEngine } from './game/engine';
import { WORLD, type EveSpeed, type GameConfig, type HudSnapshot } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'menu',
  paused: false,
  round: 1,
  timer: WORLD.ROUND_DURATION,
  bannerText: null,
  bannerKey: 0,
  winner: null,
  autoNextProgress: 0,
  eveSpeed: 1,
  neuro: { generation: 1, accuracy: 0 },
  blue: { hp: WORLD.MAX_HP, trailHp: WORLD.MAX_HP, stamina: WORLD.MAX_STAMINA, rounds: 0, broken: false },
  red: { hp: WORLD.MAX_HP, trailHp: WORLD.MAX_HP, stamina: WORLD.MAX_STAMINA, rounds: 0, broken: false },
};

const INITIAL_CONFIG: GameConfig = {
  mode: 'pve',
  difficulty: 'smart',
  playerSide: 'blue',
};

const PREVENT_CODES = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const configRef = useRef<GameConfig>(INITIAL_CONFIG);
  const keysDownRef = useRef<Set<string>>(new Set());

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [config, setConfig] = useState<GameConfig>(INITIAL_CONFIG);
  const [muted, setMuted] = useState(false);

  const syncHeldDirections = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const keys = keysDownRef.current;
    const mode = configRef.current.mode;

    if (mode === 'pvp') {
      engine.setHeld(1, 'left', keys.has('KeyA'));
      engine.setHeld(1, 'right', keys.has('KeyD'));
      engine.setHeld(1, 'up', keys.has('KeyW'));
      engine.setHeld(1, 'down', keys.has('KeyS'));

      engine.setHeld(2, 'left', keys.has('ArrowLeft'));
      engine.setHeld(2, 'right', keys.has('ArrowRight'));
      engine.setHeld(2, 'up', keys.has('ArrowUp'));
      engine.setHeld(2, 'down', keys.has('ArrowDown'));
    } else {
      engine.setHeld(1, 'left', keys.has('KeyA') || keys.has('ArrowLeft'));
      engine.setHeld(1, 'right', keys.has('KeyD') || keys.has('ArrowRight'));
      engine.setHeld(1, 'up', keys.has('KeyW') || keys.has('ArrowUp'));
      engine.setHeld(1, 'down', keys.has('KeyS') || keys.has('ArrowDown'));

      engine.setHeld(2, 'left', false);
      engine.setHeld(2, 'right', false);
      engine.setHeld(2, 'up', false);
      engine.setHeld(2, 'down', false);
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const engine = new GameEngine(canvas, (snap) => {
      setHud(snap);
    });
    engine.setConfig(configRef.current);
    engineRef.current = engine;
    engine.start();

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        engine.resize(width, height);
      }
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      if (PREVENT_CODES.has(code)) {
        e.preventDefault();
      }
      if (e.repeat) return;

      const engine = engineRef.current;
      if (!engine) return;
      const phase = engine.getPhase();
      const mode = configRef.current.mode;

      if (code === 'Escape') {
        if (phase !== 'menu' && phase !== 'matchEnd') {
          engine.togglePause();
        }
        return;
      }

      if (code === 'Enter') {
        if (phase === 'menu' || phase === 'matchEnd') {
          engine.startMatch(configRef.current);
          return;
        }
      }

      keysDownRef.current.add(code);
      syncHeldDirections();

      if (phase !== 'fighting' && phase !== 'roundIntro') return;
      sound.unlock();

      if (mode === 'pvp') {
        if (code === 'KeyW') engine.triggerAction(1, 'jump');
        else if (code === 'KeyF') engine.triggerAction(1, 'light');
        else if (code === 'KeyG') engine.triggerAction(1, 'heavy');
        else if (code === 'KeyH') engine.triggerAction(1, 'dash');

        if (code === 'ArrowUp') engine.triggerAction(2, 'jump');
        else if (code === 'KeyJ' || code === 'Numpad1') engine.triggerAction(2, 'light');
        else if (code === 'KeyK' || code === 'Numpad2') engine.triggerAction(2, 'heavy');
        else if (code === 'KeyL' || code === 'Numpad3') engine.triggerAction(2, 'dash');
      } else if (mode === 'pve') {
        if (code === 'KeyW' || code === 'ArrowUp') engine.triggerAction(1, 'jump');
        else if (code === 'KeyJ' || code === 'KeyZ' || code === 'KeyF' || code === 'Space') {
          engine.triggerAction(1, 'light');
        } else if (code === 'KeyK' || code === 'KeyX' || code === 'KeyG') {
          engine.triggerAction(1, 'heavy');
        } else if (
          code === 'KeyL' ||
          code === 'KeyC' ||
          code === 'KeyH' ||
          code === 'ShiftLeft' ||
          code === 'ShiftRight'
        ) {
          engine.triggerAction(1, 'dash');
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysDownRef.current.delete(e.code);
      syncHeldDirections();
    };

    const onBlur = () => {
      keysDownRef.current.clear();
      const engine = engineRef.current;
      if (!engine) return;
      engine.clearHeldAndPending();
      if (engine.getPhase() === 'fighting' && configRef.current.mode !== 'eve') {
        engine.setPaused(true);
      }
    };

    const onVisibility = () => {
      if (document.hidden) onBlur();
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [syncHeldDirections]);

  const handleChangeConfig = useCallback(
    (next: GameConfig) => {
      configRef.current = next;
      setConfig(next);
      engineRef.current?.setConfig(next);
      keysDownRef.current.clear();
      engineRef.current?.clearHeldAndPending();
      syncHeldDirections();
    },
    [syncHeldDirections]
  );

  const handleStart = useCallback(() => {
    keysDownRef.current.clear();
    engineRef.current?.startMatch(configRef.current);
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.setPaused(false);
  }, []);

  const handleRestart = useCallback(() => {
    keysDownRef.current.clear();
    engineRef.current?.startMatch(configRef.current);
  }, []);

  const handleMenu = useCallback(() => {
    keysDownRef.current.clear();
    engineRef.current?.returnToMenu();
  }, []);

  const handleToggleMute = useCallback(() => {
    sound.unlock();
    const next = !sound.isMuted();
    sound.setMuted(next);
    setMuted(next);
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleSetEveSpeed = useCallback((speed: EveSpeed) => {
    sound.unlock();
    engineRef.current?.setEveSpeed(speed);
  }, []);

  const handleResetNeuro = useCallback(() => {
    engineRef.current?.resetNeuro();
  }, []);

  const handleTouchDir = useCallback((dir: 'left' | 'right' | 'down', active: boolean) => {
    sound.unlock();
    engineRef.current?.setHeld(1, dir, active);
  }, []);

  const handleTouchAction = useCallback((action: 'light' | 'heavy' | 'dash' | 'jump') => {
    sound.unlock();
    engineRef.current?.triggerAction(1, action);
  }, []);

  return (
    <main
      ref={containerRef}
      className="relative h-screen w-screen overflow-hidden bg-[#d8d8d4]"
    >
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none"
      />

      <Hud
        hud={hud}
        config={config}
        muted={muted}
        onToggleMute={handleToggleMute}
        onTogglePause={handleTogglePause}
        onSetEveSpeed={handleSetEveSpeed}
        onResetNeuro={handleResetNeuro}
        onTouchDir={handleTouchDir}
        onTouchAction={handleTouchAction}
      />

      <Overlays
        hud={hud}
        config={config}
        onChangeConfig={handleChangeConfig}
        onStart={handleStart}
        onResume={handleResume}
        onRestart={handleRestart}
        onMenu={handleMenu}
      />
    </main>
  );
}
