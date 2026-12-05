/**
 * Options menu, high-score table with arcade initials entry, and the
 * in-game chain meter and boss intro card.
 */
import { useEffect, useState } from 'react';
import { Frame, PxButton, PixelWord } from './ui/Pixel';
import { Settings, SettingsData, GAME_SPEEDS } from '../game/Settings';
import { HighScores, ScoreEntry, sanitize } from '../game/HighScores';
import { DIFFICULTIES } from '../game/Difficulty';
import { CHAIN_WINDOW } from '../game/Game';
import { SoundManager } from '../game/SoundManager';

/** Live copy of the saved settings that re-renders on change. */
export function useSettings(): SettingsData {
  const [s, setS] = useState(Settings.current);
  useEffect(() => Settings.subscribe(setS), []);
  return s;
}

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center gap-3 text-[9px]">
      <span className="w-20 text-slate-300">{label}</span>
      <input
        type="range" min={0} max={100} step={5}
        value={Math.round(value * 100)}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="px-range flex-1"
        aria-label={label}
      />
      <span className="w-9 text-right text-cyan-200">{Math.round(value * 100)}</span>
    </label>
  );
}

function Toggle({ label, hint, on, onClick }: { label: string; hint: string; on: boolean; onClick: () => void }) {
  return (
    <PxButton tone={on ? 'cyan' : 'dim'} onClick={onClick} className="w-full py-2.5 px-4 flex items-center justify-between text-left">
      <span className="flex flex-col gap-1">
        <span className={`text-[9px] ${on ? 'text-white' : 'text-slate-300'}`}>{label}</span>
        <span className="text-[6px] text-slate-400">{hint}</span>
      </span>
      <span className={`text-[9px] ${on ? 'text-cyan-200' : 'text-slate-500'}`}>{on ? 'ON' : 'OFF'}</span>
    </PxButton>
  );
}

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);

  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    const onKey = (e: KeyboardEvent) => { if (e.code === 'Escape') onClose(); };
    document.addEventListener('fullscreenchange', onFs);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const set = (patch: Partial<SettingsData>) => Settings.update(patch);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  return (
    <div className="absolute inset-0 z-[70] bg-black/75 flex items-center justify-center p-4 font-pixel" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md max-h-full overflow-y-auto">
        <Frame tone="cyan" className="px-6 py-6 flex flex-col gap-4">
          <div className="flex justify-center"><PixelWord text="OPTIONS" style="chrome" shear={3} height="clamp(26px, 5vh, 44px)" /></div>

          <div className="text-[9px] text-cyan-400">SOUND</div>
          <Slider label="MASTER" value={s.master} onChange={(v) => set({ master: v })} />
          <Slider label="MUSIC" value={s.music} onChange={(v) => set({ music: v })} />
          <Slider label="EFFECTS" value={s.sfx} onChange={(v) => { set({ sfx: v }); SoundManager.playBloop(); }} />

          <div className="text-[9px] text-cyan-400 mt-1">DISPLAY</div>
          <Toggle label="SCREEN SHAKE" hint="CAMERA JOLTS ON HITS AND EXPLOSIONS" on={s.screenShake} onClick={() => set({ screenShake: !s.screenShake })} />
          <Toggle label="REDUCED FLASH" hint="NO FAST STROBES OR BLINKING" on={s.reducedFlash} onClick={() => set({ reducedFlash: !s.reducedFlash })} />
          <Toggle label="FULLSCREEN" hint="ALSO F11 IN MOST BROWSERS" on={fullscreen} onClick={toggleFullscreen} />

          <div className="text-[9px] text-cyan-400 mt-1">ASSIST</div>
          <Toggle label="AUTO-FIRE" hint="GUNS FIRE WITHOUT HOLDING A BUTTON" on={s.autoFire} onClick={() => set({ autoFire: !s.autoFire })} />
          <PxButton
            tone={s.gameSpeed < 1 ? 'cyan' : 'dim'}
            onClick={() => {
              const i = GAME_SPEEDS.indexOf(s.gameSpeed);
              set({ gameSpeed: GAME_SPEEDS[(i + 1) % GAME_SPEEDS.length] });
            }}
            className="w-full py-2.5 px-4 flex items-center justify-between text-left"
          >
            <span className="flex flex-col gap-1">
              <span className={`text-[9px] ${s.gameSpeed < 1 ? 'text-white' : 'text-slate-300'}`}>GAME SPEED</span>
              <span className="text-[6px] text-slate-400">SLOWER GAME FOR MORE TIME TO REACT</span>
            </span>
            <span className={`text-[9px] ${s.gameSpeed < 1 ? 'text-cyan-200' : 'text-slate-500'}`}>{Math.round(s.gameSpeed * 100)}%</span>
          </PxButton>

          <div className="grid grid-cols-2 gap-3 mt-2">
            <PxButton onClick={() => Settings.reset()} className="py-3 text-[9px] text-slate-300">DEFAULTS</PxButton>
            <PxButton tone="cyan" onClick={onClose} className="py-3 text-[9px] text-cyan-100">DONE</PxButton>
          </div>
        </Frame>
      </div>
    </div>
  );
}

const RANK_COLOURS = ['text-amber-200', 'text-slate-200', 'text-orange-300'];

export function HighScoreTable({ highlight = -1, compact = false }: { highlight?: number; compact?: boolean }) {
  const rows: (ScoreEntry | null)[] = [...HighScores.entries];
  while (rows.length < 10) rows.push(null);
  return (
    <div className={`w-full flex flex-col ${compact ? 'gap-1 text-[8px]' : 'gap-1.5 text-[9px]'}`}>
      <div className="grid grid-cols-[38px_44px_1fr_34px_48px] gap-x-2 text-slate-500 text-[7px]">
        <span>RANK</span><span>NAME</span><span className="text-right">SCORE</span><span className="text-center">STG</span><span>MODE</span>
      </div>
      {rows.map((e, i) => (
        <div
          key={i}
          className={`grid grid-cols-[38px_44px_1fr_34px_48px] gap-x-2 ${i === highlight ? 'bg-cyan-400/15 px-blink-slow' : ''}`}
        >
          <span className={RANK_COLOURS[i] ?? 'text-slate-400'}>{(i + 1).toString().padStart(2, '0')}</span>
          <span className="text-white whitespace-pre">{e ? e.name : '---'}</span>
          <span className="text-right text-amber-200">{e ? e.score.toString().padStart(9, '0') : '000000000'}</span>
          <span className="text-center text-cyan-300">{e ? (e.stage > 6 ? 'ALL' : e.stage) : '-'}</span>
          <span className="text-slate-400 text-[7px] self-center">{e ? DIFFICULTIES[e.difficulty]?.label.slice(0, 4) + (e.hardcore ? '+' : '') : ''}</span>
        </div>
      ))}
    </div>
  );
}

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ';

/**
 * Arcade initials: type letters, or use up/down to cycle and left/right to
 * move; Enter (or the button) confirms.
 */
export function InitialsEntry({ onSubmit }: { onSubmit: (name: string) => void }) {
  const [chars, setChars] = useState<string[]>(['A', 'A', 'A']);
  const [pos, setPos] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); onSubmit(sanitize(chars.join(''))); return; }
      if (e.code === 'ArrowLeft' || e.code === 'Backspace') { e.preventDefault(); setPos((p) => Math.max(0, p - 1)); return; }
      if (e.code === 'ArrowRight') { e.preventDefault(); setPos((p) => Math.min(2, p + 1)); return; }
      if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        e.preventDefault();
        const d = e.code === 'ArrowUp' ? 1 : -1;
        setChars((c) => {
          const n = [...c];
          n[pos] = CHARS[(CHARS.indexOf(n[pos]) + d + CHARS.length) % CHARS.length];
          return n;
        });
        return;
      }
      if (e.key.length === 1 && /[a-z0-9 ]/i.test(e.key)) {
        e.preventDefault();
        setChars((c) => { const n = [...c]; n[pos] = e.key.toUpperCase(); return n; });
        setPos((p) => Math.min(2, p + 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chars, pos, onSubmit]);

  const cycle = (i: number, d: number) => setChars((c) => {
    const n = [...c];
    n[i] = CHARS[(CHARS.indexOf(n[i]) + d + CHARS.length) % CHARS.length];
    return n;
  });

  return (
    <div className="w-full flex flex-col items-center gap-3">
      <div className="text-[9px] text-cyan-300 px-blink">NEW HIGH SCORE! ENTER YOUR INITIALS</div>
      <div className="flex gap-3">
        {chars.map((ch, i) => (
          <div key={i} className="flex flex-col items-center gap-1">
            <button type="button" className="text-[10px] text-slate-400 hover:text-white" onClick={() => { setPos(i); cycle(i, 1); }}>▲</button>
            <button
              type="button"
              onClick={() => setPos(i)}
              className={`w-10 h-12 flex items-center justify-center text-xl border-b-4 ${i === pos ? 'border-cyan-300 text-white' : 'border-slate-600 text-slate-300'}`}
            >
              {ch === ' ' ? '_' : ch}
            </button>
            <button type="button" className="text-[10px] text-slate-400 hover:text-white" onClick={() => { setPos(i); cycle(i, -1); }}>▼</button>
          </div>
        ))}
      </div>
      <PxButton tone="cyan" onClick={() => onSubmit(sanitize(chars.join('')))} className="px-8 py-2.5 text-[9px] text-cyan-100">ENTER</PxButton>
    </div>
  );
}

/** "CHAIN 23 ×3" with a draining timer bar (restarts on every kill). */
export function ChainMeter({ chain, multiplier }: { chain: number; multiplier: number }) {
  if (chain < 2) return null;
  return (
    <div className="absolute top-[2.6em] left-[0.9em] z-20 pointer-events-none font-pixel leading-none" style={{ textShadow: '0.12em 0.12em 0 #000' }}>
      <div className="flex items-baseline gap-[0.5em]">
        <span className="text-[0.55em] text-fuchsia-300">CHAIN</span>
        <span key={chain} className="px-pop text-[0.8em] text-white">{chain}</span>
        {multiplier > 1 && <span className="text-[0.75em] text-amber-300">×{multiplier}</span>}
      </div>
      <div className="mt-[0.3em] h-[0.22em] w-[6em] bg-black/60">
        <div key={chain} className="h-full bg-fuchsia-400" style={{ animation: `px-drain ${CHAIN_WINDOW}s linear forwards` }} />
      </div>
    </div>
  );
}

/** Big WARNING / boss name card shown as a boss arrives. */
export function BossIntro({ name }: { name: string }) {
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center pointer-events-none bg-black/20">
      <div className="w-full flex flex-col items-center">
        <div className="px-wipe w-full h-[0.4em]" style={{ background: 'repeating-linear-gradient(135deg, #ef4444 0 0.5em, #0a0606 0.5em 1em)' }} />
        <div className="px-wipe w-full bg-[#14040a]/90 py-[1em] flex flex-col items-center gap-[0.5em]">
          <div className="font-pixel text-[0.7em] text-red-400 tracking-[0.3em] px-blink">▲ WARNING ▲</div>
          <div className="px-drop">
            <PixelWord text={name.toUpperCase()} style="red" shear={3} height="2.6em" />
          </div>
          <div className="font-pixel text-[0.5em] text-red-200/80 tracking-[0.2em]">HOSTILE COMMAND UNIT APPROACHING</div>
        </div>
        <div className="px-wipe w-full h-[0.4em]" style={{ background: 'repeating-linear-gradient(135deg, #ef4444 0 0.5em, #0a0606 0.5em 1em)' }} />
      </div>
    </div>
  );
}
