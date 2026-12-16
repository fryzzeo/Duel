import type { Difficulty, FighterSide, GameConfig, GameMode, HudSnapshot } from '../game/types';

interface OverlaysProps {
  hud: HudSnapshot;
  config: GameConfig;
  onChangeConfig: (next: GameConfig) => void;
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
}

const MODES: { id: GameMode; label: string }[] = [
  { id: 'pve', label: 'Против ИИ' },
  { id: 'eve', label: 'ИИ vs ИИ' },
  { id: 'pvp', label: 'Вдвоём' },
];

const DIFFICULTIES: { id: Difficulty; label: string }[] = [
  { id: 'calm', label: 'Спокойно' },
  { id: 'smart', label: 'Умно' },
  { id: 'master', label: 'Мастер' },
];

const SIDES: { id: FighterSide; label: string }[] = [
  { id: 'blue', label: 'Синий' },
  { id: 'red', label: 'Красный' },
];

function Segmented<T extends string>({
  items,
  value,
  onChange,
}: {
  items: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="glass-segment-track flex rounded-xl p-1">
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className={`flex-1 rounded-lg px-2 py-1.5 text-[12px] font-medium transition-all duration-150 ${
              active
                ? 'glass-segment-active text-[#121214]'
                : 'border border-transparent text-[#141416]/55 hover:text-[#141416]/85'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

function ControlsHint({ mode }: { mode: GameMode }) {
  if (mode === 'eve') return null;

  if (mode === 'pvp') {
    return (
      <div className="desktop-only mt-4 space-y-1.5 text-center text-[11px] text-[#141416]/58">
        <div className="flex flex-wrap items-center justify-center gap-1">
          <span className="mr-1 font-medium text-[#141416]/75">Синий</span>
          <span className="keycap">A</span>
          <span className="keycap">D</span>
          <span className="keycap">W</span>
          <span className="keycap">S</span>
          <span className="mx-0.5 opacity-40">·</span>
          <span className="keycap">F</span>
          <span className="keycap">G</span>
          <span className="keycap">H</span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1">
          <span className="mr-1 font-medium text-[#141416]/75">Красный</span>
          <span className="keycap">←</span>
          <span className="keycap">→</span>
          <span className="keycap">↑</span>
          <span className="keycap">↓</span>
          <span className="mx-0.5 opacity-40">·</span>
          <span className="keycap">J</span>
          <span className="keycap">K</span>
          <span className="keycap">L</span>
        </div>
      </div>
    );
  }

  return (
    <div className="desktop-only mt-4 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 text-[11px] text-[#141416]/58">
      <span className="inline-flex items-center gap-1">
        <span className="keycap">A</span>
        <span className="keycap">D</span>
        <span>ход</span>
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="keycap">W</span>
        <span>прыжок</span>
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="keycap">S</span>
        <span>блок</span>
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="keycap">J</span>
        <span>удар</span>
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="keycap">K</span>
        <span>выпад</span>
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="keycap">L</span>
        <span>рывок</span>
      </span>
    </div>
  );
}

export function Overlays({
  hud,
  config,
  onChangeConfig,
  onStart,
  onResume,
  onRestart,
  onMenu,
}: OverlaysProps) {
  // 1. Start / Title Overlay floating over the live sparring gallery
  if (hud.phase === 'menu') {
    return (
      <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center px-4 sm:pb-[12vh]">
        <div className="glass-panel animate-modal-enter pointer-events-auto w-full max-w-[368px] rounded-3xl px-6 py-7 sm:px-7 sm:py-8">
          <div className="text-center">
            <h1 className="pl-[0.34em] text-[34px] leading-none font-light tracking-[0.34em] text-[#121214] sm:text-[38px]">
              ДУЭЛЬ
            </h1>
            <div className="mx-auto mt-4 h-px w-10 bg-[#141416]/15" />
          </div>

          <div className="mt-6 space-y-2.5">
            <Segmented
              items={MODES}
              value={config.mode}
              onChange={(mode) => onChangeConfig({ ...config, mode })}
            />

            {config.mode === 'pve' && (
              <Segmented
                items={DIFFICULTIES}
                value={config.difficulty}
                onChange={(difficulty) => onChangeConfig({ ...config, difficulty })}
              />
            )}

            {config.mode === 'pve' && (
              <Segmented
                items={SIDES}
                value={config.playerSide}
                onChange={(playerSide) => onChangeConfig({ ...config, playerSide })}
              />
            )}
          </div>

          <button
            type="button"
            onClick={onStart}
            className="glass-primary-btn mt-5 w-full rounded-2xl py-3.5 text-[13px] font-semibold tracking-[0.22em] pl-[0.22em] uppercase"
          >
            Начать
          </button>

          <ControlsHint mode={config.mode} />
        </div>
      </div>
    );
  }

  // 2. Pause Overlay
  if (hud.paused) {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/15 px-4 backdrop-blur-[3px]">
        <div className="glass-panel animate-modal-enter w-full max-w-[340px] rounded-3xl px-6 py-7">
          <h2 className="pl-[0.28em] text-center text-[20px] font-light tracking-[0.28em] text-[#121214]">
            ПАУЗА
          </h2>
          <div className="mx-auto mt-3.5 h-px w-8 bg-[#141416]/15" />

          <div className="mt-5 space-y-2">
            <Segmented
              items={MODES}
              value={config.mode}
              onChange={(mode) => onChangeConfig({ ...config, mode })}
            />
            {config.mode === 'pve' && (
              <Segmented
                items={DIFFICULTIES}
                value={config.difficulty}
                onChange={(difficulty) => onChangeConfig({ ...config, difficulty })}
              />
            )}
          </div>

          <div className="mt-5 space-y-2.5">
            <button
              type="button"
              onClick={onResume}
              className="glass-primary-btn w-full rounded-2xl py-3 text-[12px] font-semibold tracking-[0.22em] pl-[0.22em] uppercase"
            >
              Продолжить
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onRestart}
                className="glass-secondary-btn rounded-2xl py-2.5 text-[12px] font-medium tracking-[0.14em] uppercase"
              >
                Заново
              </button>
              <button
                type="button"
                onClick={onMenu}
                className="glass-secondary-btn rounded-2xl py-2.5 text-[12px] font-medium tracking-[0.14em] uppercase"
              >
                Меню
              </button>
            </div>
          </div>

          <ControlsHint mode={config.mode} />
        </div>
      </div>
    );
  }

  // 3. Match End Overlay (strictly rounds only — zero AI reward/loss/money)
  if (hud.phase === 'matchEnd') {
    const title =
      hud.winner === 'blue' ? 'СИНИЙ' : hud.winner === 'red' ? 'КРАСНЫЙ' : 'НИЧЬЯ';
    const subtitle = hud.winner === 'draw' ? 'РАВНЫЙ БОЙ' : 'ПОБЕДА';

    return (
      <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center px-4">
        <div className="glass-panel animate-modal-enter pointer-events-auto w-full max-w-[320px] rounded-3xl px-6 py-7 text-center">
          <p className="pl-[0.26em] text-[10px] font-semibold tracking-[0.26em] text-[#141416]/50 uppercase">
            {subtitle}
          </p>
          <h2 className="mt-2 pl-[0.24em] text-[30px] leading-none font-light tracking-[0.24em] text-[#121214]">
            {title}
          </h2>

          <div className="mt-4 inline-flex items-center gap-2.5 rounded-full bg-black/[0.06] px-4 py-1 text-[13px] font-semibold text-[#141416]/80 tabular-nums">
            <span>{hud.blue.rounds}</span>
            <span className="h-2.5 w-px bg-[#141416]/20" />
            <span>{hud.red.rounds}</span>
          </div>

          <div className="mt-6 space-y-2.5">
            <button
              type="button"
              onClick={onRestart}
              className="glass-primary-btn relative w-full overflow-hidden rounded-2xl py-3.5 text-[12px] font-semibold tracking-[0.22em] pl-[0.22em] uppercase"
            >
              <span>Реванш</span>
              {config.mode === 'eve' && hud.autoNextProgress > 0 && (
                <span
                  className="absolute inset-x-0 bottom-0 h-[2px] origin-left bg-white/65 transition-transform duration-100 ease-linear"
                  style={{ transform: `scaleX(${hud.autoNextProgress})` }}
                />
              )}
            </button>
            <button
              type="button"
              onClick={onMenu}
              className="glass-secondary-btn w-full rounded-2xl py-2.5 text-[12px] font-medium tracking-[0.16em] uppercase"
            >
              Меню
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
