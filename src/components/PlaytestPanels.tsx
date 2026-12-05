/**
 * Play-test tooling: a live debug overlay (toggle with F3 or `) and the
 * end-of-run summary with a "copy stats" button, both fed by Telemetry.
 */
import { useEffect, useState } from 'react';
import type { Game } from '../game/Game';
import { Telemetry, RunRecord } from '../game/Telemetry';
import { DIFFICULTIES } from '../game/Difficulty';
import { PxButton } from './ui/Pixel';

function fmtTime(s: number | undefined): string {
  if (s === undefined || !isFinite(s)) return '--';
  const m = Math.floor(s / 60);
  return `${m}:${Math.floor(s % 60).toString().padStart(2, '0')}`;
}

interface Snapshot {
  stage: number; distance: number; bossDistance: number; checkpoint: number;
  stageTime: number; bossTime: number | null; bossHp: string;
  alive: number; waves: number; bullets: number;
  weapon: number; missiles: string; drones: number; shield: boolean;
  lives: number; deaths: number; difficulty: string;
}

function snapshot(g: Game): Snapshot {
  const lv = g.level;
  const p = g.player;
  const now = g.simTime;
  let alive = 0;
  for (const e of lv.enemies) if (e.active && !e.isExploding) alive++;
  let bullets = 0;
  for (const b of g.bullets.bullets) if (b.active && !b.isPlayer) bullets++;
  const boss = lv.boss;
  return {
    stage: g.currentStage,
    distance: Math.round(lv.distance),
    bossDistance: lv.bossDistance,
    checkpoint: lv.checkpointDistance(),
    stageTime: Telemetry.stageClock(now),
    bossTime: Telemetry.bossClock(now),
    bossHp: boss && boss.active ? `${Math.max(0, Math.round(boss.hp))}/${boss.maxHp}` : '--',
    alive, waves: lv.wavesLaunched, bullets,
    weapon: p.weaponLevel,
    missiles: `${p.missileCount}x L${p.missileLevel}`,
    drones: p.drones.length,
    shield: p.hasShield,
    lives: g.lives,
    deaths: Telemetry.run?.deaths.length ?? 0,
    difficulty: DIFFICULTIES[g.difficulty].label + (g.hardcore ? '+HC' : ''),
  };
}

/** Small monospace readout in the playfield corner, refreshed 4x a second. */
export function DebugOverlay({ game }: { game: Game | null }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  useEffect(() => {
    if (!game) return;
    const tick = () => setSnap(snapshot(game));
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [game]);
  if (!snap) return null;
  const pct = Math.min(100, Math.round((snap.distance / snap.bossDistance) * 100));
  const rows: [string, string][] = [
    ['STAGE', `${snap.stage}  ${snap.difficulty}`],
    ['DIST', `${snap.distance}/${snap.bossDistance} ${pct}%`],
    ['CHKPT', snap.distance >= snap.checkpoint ? 'PASSED' : String(snap.checkpoint)],
    ['TIME', fmtTime(snap.stageTime)],
    ['BOSS', snap.bossTime === null ? '--' : `${fmtTime(snap.bossTime)} ${snap.bossHp}`],
    ['SHIPS', `${snap.alive}  WAVES ${snap.waves}`],
    ['E.SHOTS', String(snap.bullets)],
    ['WEAPON', `L${snap.weapon} MSL ${snap.missiles} D${snap.drones}${snap.shield ? ' S' : ''}`],
    ['LIVES', `${snap.lives}  DEATHS ${snap.deaths}`],
  ];
  return (
    <div className="absolute bottom-[3.2em] left-[0.6em] z-30 pointer-events-none font-mono text-[0.62em] leading-tight bg-black/70 border border-lime-400/40 px-[0.6em] py-[0.4em] text-lime-200">
      <div className="text-lime-400 mb-[0.2em]">PLAYTEST · F3</div>
      {rows.map(([k, v]) => (
        <div key={k} className="flex gap-[0.8em]">
          <span className="w-[4.5em] text-lime-500">{k}</span>
          <span>{v}</span>
        </div>
      ))}
    </div>
  );
}

/** Per-stage table for the run that just ended, plus a copy-to-clipboard of all recorded runs. */
export function RunSummary({ run }: { run: RunRecord | null }) {
  const [copied, setCopied] = useState(false);
  if (!run || run.stages.length === 0) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(Telemetry.exportJSON());
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard blocked */ }
  };

  return (
    <div className="w-full flex flex-col gap-2 text-[8px]">
      <div className="grid grid-cols-[2.5em_1fr_1fr_1fr] gap-x-2 text-slate-500">
        <span>STG</span><span>TIME</span><span>DEATHS</span><span>BOSS</span>
      </div>
      {run.stages.map((s, i) => (
        <div key={i} className="grid grid-cols-[2.5em_1fr_1fr_1fr] gap-x-2">
          <span className="text-cyan-300">{s.stage}{s.fromCheckpoint ? '*' : ''}</span>
          <span className="text-white">{fmtTime(s.time)}</span>
          <span className={s.deaths ? 'text-red-300' : 'text-emerald-300'}>{s.deaths}</span>
          <span className="text-amber-200">
            {s.bossTime !== undefined ? fmtTime(s.bossTime) : s.bossElapsed !== undefined ? `✗ ${fmtTime(s.bossElapsed)}` : '--'}
          </span>
        </div>
      ))}
      <PxButton tone="dim" onClick={copy} className="mt-1 py-2 text-[7px] text-slate-300">
        {copied ? 'COPIED' : `COPY PLAYTEST STATS (${Telemetry.history.length} RUNS)`}
      </PxButton>
    </div>
  );
}
