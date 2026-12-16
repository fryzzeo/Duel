import type { EveSpeed, GameConfig, HudSnapshot } from '../game/types';
import { WORLD } from '../game/types';
import { PauseIcon, PlayIcon, VolumeOffIcon, VolumeOnIcon } from './Icons';

interface HudProps {
  hud: HudSnapshot;
  config: GameConfig;
  muted: boolean;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onSetEveSpeed: (speed: EveSpeed) => void;
  onResetNeuro: () => void;
  onTouchDir: (dir: 'left' | 'right' | 'down', active: boolean) => void;
  onTouchAction: (action: 'light' | 'heavy' | 'dash' | 'jump') => void;
}

function RoundPips({ count, align }: { count: number; align: 'left' | 'right' }) {
  const indices = align === 'left' ? [0, 1] : [1, 0];
  return (
    <div className="flex items-center gap-1.5">
      {indices.map((idx) => {
        const won = count > idx;
        return (
          <span
            key={idx}
            className={`block h-[7px] w-[7px] rounded-full transition-all duration-300 ${
              won
                ? 'bg-[#141416] scale-100'
                : 'border border-[#141416]/30 bg-white/30 scale-95'
            }`}
          />
        );
      })}
    </div>
  );
}

export function Hud({
  hud,
  config,
  muted,
  onToggleMute,
  onTogglePause,
  onSetEveSpeed,
  onResetNeuro,
  onTouchDir,
  onTouchAction,
}: HudProps) {
  if (hud.phase === 'menu') return null;

  const blueHp = Math.max(0, Math.min(100, (hud.blue.hp / WORLD.MAX_HP) * 100));
  const blueTrail = Math.max(blueHp, Math.min(100, (hud.blue.trailHp / WORLD.MAX_HP) * 100));
  const blueStam = Math.max(0, Math.min(100, (hud.blue.stamina / WORLD.MAX_STAMINA) * 100));

  const redHp = Math.max(0, Math.min(100, (hud.red.hp / WORLD.MAX_HP) * 100));
  const redTrail = Math.max(redHp, Math.min(100, (hud.red.trailHp / WORLD.MAX_HP) * 100));
  const redStam = Math.max(0, Math.min(100, (hud.red.stamina / WORLD.MAX_STAMINA) * 100));

  const isPlayerBlue = config.mode === 'pve' && config.playerSide === 'blue';
  const isPlayerRed = config.mode === 'pve' && config.playerSide === 'red';
  const isEve = config.mode === 'eve';

  const showTouchControls =
    config.mode === 'pve' &&
    !hud.paused &&
    (hud.phase === 'fighting' || hud.phase === 'roundIntro');

  return (
    <>
      {/* Top floating monochrome frosted-glass bar */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col items-center px-3 pt-3 sm:px-6 sm:pt-5">
        <div className="flex w-full max-w-[780px] items-center gap-2.5 sm:gap-3">
          <div className="glass-surface flex flex-1 items-center gap-3 rounded-2xl px-3.5 py-2.5 sm:gap-5 sm:px-5 sm:py-3">
            {/* Blue fighter bar (left) */}
            <div className="min-w-0 flex-1">
              <div className="mb-1.5 flex items-center justify-between gap-1.5 sm:gap-2">
                <span className="truncate text-[10px] font-semibold tracking-[0.12em] text-[#141416] sm:text-[11px] sm:tracking-[0.2em]">
                  СИНИЙ
                  {isPlayerBlue && (
                    <span className="ml-1.5 font-medium text-[#141416]/45 max-[400px]:hidden">
                      ВЫ
                    </span>
                  )}
                </span>
                <RoundPips count={hud.blue.rounds} align="left" />
              </div>
              <div className="relative h-[8px] w-full overflow-hidden rounded-full bg-black/[0.13] ring-1 ring-inset ring-black/[0.06]">
                <div
                  className="absolute inset-y-0 right-0 rounded-full bg-black/30 transition-[width] duration-75 ease-linear"
                  style={{ width: `${blueTrail}%` }}
                />
                <div
                  className="absolute inset-y-0 right-0 rounded-full bg-gradient-to-b from-[#2c2c30] to-[#111113] shadow-[inset_0_1px_0_rgba(255,255,255,0.28)] transition-[width] duration-75 ease-out"
                  style={{ width: `${blueHp}%` }}
                />
              </div>
              <div className="relative mt-1.5 h-[2px] w-full overflow-hidden rounded-full bg-black/[0.09]">
                <div
                  className={`absolute inset-y-0 right-0 rounded-full transition-[width] duration-75 ${
                    hud.blue.broken ? 'bg-white/80' : 'bg-[#141416]/45'
                  }`}
                  style={{ width: `${blueStam}%` }}
                />
              </div>
            </div>

            {/* Center timer */}
            <div className="flex w-10 shrink-0 flex-col items-center justify-center border-x border-black/[0.08] py-0.5 sm:w-14">
              <span className="text-[20px] leading-none font-semibold tracking-tight text-[#121214] tabular-nums sm:text-[24px]">
                {String(hud.timer).padStart(2, '0')}
              </span>
            </div>

            {/* Red fighter bar (right) */}
            <div className="min-w-0 flex-1">
              <div className="mb-1.5 flex items-center justify-between gap-1.5 sm:gap-2">
                <RoundPips count={hud.red.rounds} align="right" />
                <span className="truncate text-right text-[10px] font-semibold tracking-[0.12em] text-[#141416] sm:text-[11px] sm:tracking-[0.2em]">
                  {isPlayerRed && (
                    <span className="mr-1.5 font-medium text-[#141416]/45 max-[400px]:hidden">
                      ВЫ
                    </span>
                  )}
                  КРАСНЫЙ
                </span>
              </div>
              <div className="relative h-[8px] w-full overflow-hidden rounded-full bg-black/[0.13] ring-1 ring-inset ring-black/[0.06]">
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-black/30 transition-[width] duration-75 ease-linear"
                  style={{ width: `${redTrail}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-b from-[#2c2c30] to-[#111113] shadow-[inset_0_1px_0_rgba(255,255,255,0.28)] transition-[width] duration-75 ease-out"
                  style={{ width: `${redHp}%` }}
                />
              </div>
              <div className="relative mt-1.5 h-[2px] w-full overflow-hidden rounded-full bg-black/[0.09]">
                <div
                  className={`absolute inset-y-0 left-0 rounded-full transition-[width] duration-75 ${
                    hud.red.broken ? 'bg-white/80' : 'bg-[#141416]/45'
                  }`}
                  style={{ width: `${redStam}%` }}
                />
              </div>
            </div>
          </div>

          {/* Only two minimal glass action icons */}
          <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Включить звук' : 'Выключить звук'}
              className="glass-icon-btn flex h-10 w-10 items-center justify-center rounded-full text-[#141416] sm:h-11 sm:w-11"
            >
              {muted ? <VolumeOffIcon /> : <VolumeOnIcon />}
            </button>
            <button
              type="button"
              onClick={onTogglePause}
              aria-label={hud.paused ? 'Продолжить' : 'Пауза'}
              className="glass-icon-btn flex h-10 w-10 items-center justify-center rounded-full text-[#141416] sm:h-11 sm:w-11"
            >
              {hud.paused ? <PlayIcon /> : <PauseIcon />}
            </button>
          </div>
        </div>

        {/* Minimalist neuroevolution indicator (strictly in AI vs AI mode) */}
        {isEve && (
          <div className="glass-surface pointer-events-auto mt-2 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 rounded-2xl px-3 py-1.5 text-[11px] font-medium text-[#141416] sm:flex-nowrap sm:rounded-full sm:px-3.5 sm:py-1">
            <span className="tracking-[0.03em] text-[#141416]/62 tabular-nums">
              Поколение:{' '}
              <strong className="font-semibold text-[#121214]">{hud.neuro.generation}</strong>
            </span>
            <span className="h-3 w-px bg-black/15" aria-hidden="true" />
            <span className="tracking-[0.03em] text-[#141416]/62 tabular-nums">
              Точность ИИ:{' '}
              <strong className="font-semibold text-[#121214]">{hud.neuro.accuracy}%</strong>
            </span>
            <span className="hidden h-3 w-px bg-black/15 sm:block" aria-hidden="true" />
            <div className="flex items-center gap-1.5">
              <div className="glass-segment-track inline-flex rounded-full p-0.5" role="group" aria-label="Скорость симуляции">
                {([1, 20] as const).map((spd) => {
                  const active = hud.eveSpeed === spd;
                  return (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => onSetEveSpeed(spd)}
                      aria-pressed={active}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-[0.04em] tabular-nums transition-all duration-150 ${
                        active
                          ? 'bg-[#141416] text-[#f8f8f7]'
                          : 'text-[#141416]/60 hover:text-[#141416]'
                      }`}
                    >
                      {spd}x
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={onResetNeuro}
                className="rounded-full border border-black/[0.1] bg-white/45 px-2.5 py-0.5 text-[10px] font-medium tracking-[0.03em] text-[#141416]/75 transition-all duration-150 hover:bg-white/80 hover:text-[#121214] active:scale-95"
              >
                Сброс ИИ
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Brief editorial round announcement */}
      {hud.bannerText && !hud.paused && hud.phase !== 'matchEnd' && (
        <div
          key={hud.bannerKey}
          className="animate-banner pointer-events-none fixed inset-x-0 top-[29%] z-10 flex justify-center px-4"
        >
          <span className="pl-[0.32em] text-center text-[28px] font-light tracking-[0.32em] text-[#141416] drop-shadow-[0_1px_12px_rgba(255,255,255,0.85)] sm:text-[42px]">
            {hud.bannerText}
          </span>
        </div>
      )}

      {/* Touch-only minimal glass controls (never shown on desktop) */}
      {showTouchControls && (
        <div className="touch-only pointer-events-none fixed inset-x-0 bottom-0 z-20 items-end justify-between px-4 pb-5">
          <div className="pointer-events-auto flex items-center gap-2.5">
            <button
              type="button"
              aria-label="Влево"
              className="glass-touch-btn flex h-13 w-13 items-center justify-center rounded-full text-lg font-medium"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                onTouchDir('left', true);
              }}
              onPointerUp={() => onTouchDir('left', false)}
              onPointerCancel={() => onTouchDir('left', false)}
            >
              ←
            </button>
            <button
              type="button"
              aria-label="Блок"
              className="glass-touch-btn flex h-12 w-12 items-center justify-center rounded-full text-xs font-medium tracking-wider"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                onTouchDir('down', true);
              }}
              onPointerUp={() => onTouchDir('down', false)}
              onPointerCancel={() => onTouchDir('down', false)}
            >
              ↓
            </button>
            <button
              type="button"
              aria-label="Вправо"
              className="glass-touch-btn flex h-13 w-13 items-center justify-center rounded-full text-lg font-medium"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                onTouchDir('right', true);
              }}
              onPointerUp={() => onTouchDir('right', false)}
              onPointerCancel={() => onTouchDir('right', false)}
            >
              →
            </button>
          </div>

          <div className="pointer-events-auto grid grid-cols-2 gap-2.5">
            <button
              type="button"
              className="glass-touch-btn flex h-12 w-12 items-center justify-center rounded-full text-xs font-medium"
              onPointerDown={() => onTouchAction('jump')}
            >
              ↑
            </button>
            <button
              type="button"
              className="glass-touch-btn flex h-12 w-12 items-center justify-center rounded-full text-[10px] font-semibold tracking-wider uppercase"
              onPointerDown={() => onTouchAction('dash')}
            >
              Рыв
            </button>
            <button
              type="button"
              className="glass-touch-btn flex h-13 w-13 items-center justify-center rounded-full text-[10px] font-semibold tracking-wider uppercase"
              onPointerDown={() => onTouchAction('light')}
            >
              Удар
            </button>
            <button
              type="button"
              className="glass-touch-btn flex h-13 w-13 items-center justify-center rounded-full text-[10px] font-semibold tracking-wider uppercase"
              onPointerDown={() => onTouchAction('heavy')}
            >
              Сил
            </button>
          </div>
        </div>
      )}
    </>
  );
}
