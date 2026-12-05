/**
 * Ending: after the flight home, the credits roll up over the stars and a
 * rising Earth: an epilogue, the run's numbers, the rogues' gallery of
 * bosses, the credits and what the win unlocked. Any key, click or pad
 * button skips to the victory screen.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PixelWord } from './ui/Pixel';
import { drawStars } from './TitleMenu';
import { drawEarth } from '../game/art/Stage4Art';
import { BOSS_NAMES } from '../game/entities/Boss';
import { WARDEN_NAME } from '../game/EscapeStage';
import { InputManager } from '../game/InputManager';

export interface CreditsStats {
  score: number;
  difficulty: string;
  hardcore: boolean;
  bestChain: number;
  /** Things this win unlocked for the first time. */
  newUnlocks: string[];
}

/** Seconds the roll takes from bottom to top. */
const ROLL_SECONDS = 46;

export function CreditsRoll({ stats, onDone }: { stats: CreditsStats; onDone: () => void }) {
  const stars = useMemo(() => drawStars(), []);
  const [earth, setEarth] = useState<string | null>(null);
  const doneRef = useRef(false);
  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone();
  };

  useEffect(() => {
    const id = setTimeout(() => setEarth(drawEarth(320, { yaw: 1.2 }).toDataURL()), 30);
    return () => clearTimeout(id);
  }, []);

  // Skip on any key, or a gamepad face button (after a short grace so the
  // button still held from the last shot doesn't skip it instantly).
  useEffect(() => {
    const t0 = performance.now();
    const onKey = (e: KeyboardEvent) => {
      if (performance.now() - t0 < 1200) return;
      if (e.code === 'F3' || e.code === 'Backquote') return;
      finish();
    };
    window.addEventListener('keydown', onKey);
    let raf = 0;
    const poll = () => {
      const gp = InputManager.getGamepad();
      if (gp && performance.now() - t0 > 1200 && gp.buttons.some((b, i) => b.pressed && i <= 9)) { finish(); return; }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => { window.removeEventListener('keydown', onKey); cancelAnimationFrame(raf); };
  }, []);

  const bosses = [1, 2, 3, 4, 5].map((n) => BOSS_NAMES[n]);
  bosses.splice(5, 0, WARDEN_NAME);

  const Section = ({ title, children }: { title: string; children: ReactNode }) => (
    <div className="flex flex-col items-center gap-3">
      <div className="text-[0.55em] text-cyan-400 tracking-[0.3em]">{title}</div>
      {children}
    </div>
  );

  return (
    <div className="absolute inset-0 z-[45] bg-[#03040b] overflow-hidden font-pixel text-white" onClick={finish}>
      <img src={stars} alt="" className="px-img absolute inset-0 w-full h-full object-cover pointer-events-none" />
      {earth && (
        <img
          src={earth}
          alt=""
          className="px-img absolute left-1/2 pointer-events-none"
          style={{ width: 'min(120vh, 1000px)', bottom: 'calc(min(120vh, 1000px) * -0.72)', opacity: 0.85, animation: 'px-float 9s ease-in-out infinite' }}
        />
      )}
      <div className="absolute inset-0 pointer-events-none" style={{ background: 'linear-gradient(#03040b 0%, transparent 18%, transparent 70%, rgba(3,4,11,0.6) 100%)' }} />

      <div
        className="absolute inset-x-0 flex flex-col items-center gap-[3.2em] text-center px-6 text-[clamp(14px,2.2vh,22px)]"
        style={{ animation: `px-credits ${ROLL_SECONDS}s linear forwards` }}
        onAnimationEnd={finish}
      >
        <div className="flex flex-col items-center gap-3">
          <PixelWord text="EARTH" style="chrome" scale={3} shear={5} shadow={2} height="clamp(48px, 9vh, 96px)" />
          <PixelWord text="DEFENDER" style="fire" scale={2} shadow={2} height="clamp(34px, 6.5vh, 68px)" />
          <div className="text-[0.55em] text-cyan-300 tracking-[0.25em] mt-2">★ THE LAST STAND ★</div>
        </div>

        <div className="flex flex-col items-center gap-3 text-[0.6em] leading-[2] text-slate-200 max-w-[34em]">
          <p>THE MOON BASE IS GONE.</p>
          <p>THE MOTHER BRAIN IS DUST, AND THE FLEET IT BUILT HAS NOWHERE LEFT TO RETURN TO.</p>
          <p>ONE SHIP CAME HOME.</p>
          <p className="text-amber-300">EARTH IS SAFE.</p>
        </div>

        <Section title="YOUR RUN">
          <div className="grid grid-cols-[auto_auto] gap-x-8 gap-y-2 text-[0.6em]">
            <span className="text-slate-400 text-right">SCORE</span><span className="text-amber-200 text-left">{stats.score.toString().padStart(9, '0')}</span>
            <span className="text-slate-400 text-right">DIFFICULTY</span><span className="text-left">{stats.difficulty}{stats.hardcore ? ' · HARDCORE' : ''}</span>
            <span className="text-slate-400 text-right">BEST CHAIN</span><span className="text-left">{stats.bestChain}</span>
          </div>
        </Section>

        <Section title="THE ENEMY">
          <div className="flex flex-col gap-2 text-[0.6em] text-red-300">
            {bosses.map((b) => <span key={b}>{b}</span>)}
          </div>
        </Section>

        <Section title="A GAME BY">
          <span className="text-[0.75em] text-white">GNOSIS</span>
        </Section>

        <Section title="BUILT WITH">
          <div className="flex flex-col gap-2 text-[0.6em] text-slate-200">
            <span>CLAUDE CODE</span>
            <span>REACT · TYPESCRIPT · THREE.JS</span>
            <span>WEB AUDIO</span>
          </div>
        </Section>

        <Section title="ART AND SOUND">
          <div className="flex flex-col gap-2 text-[0.6em] text-slate-200">
            <span>EVERY PIXEL DRAWN IN CODE</span>
            <span>EVERY NOTE SYNTHESISED LIVE</span>
          </div>
        </Section>

        {stats.newUnlocks.length > 0 && (
          <Section title="UNLOCKED">
            <div className="flex flex-col gap-2 text-[0.6em] text-amber-300">
              {stats.newUnlocks.map((u) => <span key={u}>{u}</span>)}
            </div>
          </Section>
        )}

        <div className="flex flex-col items-center gap-4 pb-[40vh]">
          <PixelWord text="THANK YOU" style="gold" shear={3} height="clamp(30px, 5.5vh, 56px)" />
          <div className="text-[0.6em] text-cyan-300">FOR PLAYING</div>
        </div>
      </div>

      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); finish(); }}
        className="absolute bottom-4 right-4 text-[9px] text-slate-400 hover:text-white px-3 py-2 border border-white/20 bg-black/40 cursor-pointer"
      >
        SKIP
      </button>
    </div>
  );
}
