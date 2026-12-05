#!/usr/bin/env node
/**
 * Headless smoke test: plays every stage start to finish with an invincible
 * auto-pilot and checks the things that have regressed before.
 *
 *   bun run smoke            (or: node scripts/smoke.mjs)
 *
 * Starts the Vite dev server, drives a headless Chrome/Chromium over the
 * DevTools protocol (no npm dependencies), steps the fixed-rate simulation
 * directly (fast, and immune to background-tab throttling), and per stage
 * checks: no JS errors, the boss spawns and dies in reasonable time, the stage
 * advances, the player stays on screen, entity counts don't leak, and the
 * Earth backdrop stays clear of the HUD. Screenshots of each boss fight go
 * to smoke-output/. Exits non-zero on any failure.
 *
 * Env: CHROME_BIN to pick the browser, SMOKE_PORT for the dev server port.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.SMOKE_PORT || 3199);
const DEBUG_PORT = 9333 + Math.floor(Math.random() * 500);
const OUT = join(root, 'smoke-output');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome-stable', '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  const hit = candidates.find((c) => existsSync(c));
  if (!hit) throw new Error('No Chrome/Chromium found; set CHROME_BIN.');
  return hit;
}

async function waitFor(url, timeoutMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const r = await fetch(url); if (r.ok) return r; } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

/** Minimal CDP client over the page's WebSocket. */
class Cdp {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.listeners = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      } else if (msg.method) {
        for (const l of this.listeners) l(msg);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  on(fn) { this.listeners.push(fn); }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  }
}

/** Runs inside the page. Installs window.__smoke.runStage(stage). */
const PAGE_HARNESS = String.raw`
(async () => {
  const IM = (await import('/src/game/InputManager.ts')).InputManager;
  window.__smokeErrors = window.__smokeErrors || [];
  window.addEventListener('error', (e) => window.__smokeErrors.push(String(e.message)));
  window.addEventListener('unhandledrejection', (e) => window.__smokeErrors.push(String(e.reason)));

  // Start a run through the real UI path (registers all the React callbacks).
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }));
  for (let i = 0; i < 300 && !window.__game; i++) await new Promise((r) => setTimeout(r, 100));
  const G = window.__game;
  if (!G) throw new Error('Game did not start (window.__game missing)');

  window.__smoke = {
    async runStage(stage) {
      G.reset(false, 'player', 'bulletPlayer', stage, { difficulty: 'normal' });
      G.stopped = true; // we drive the simulation ourselves
      const p = G.player;
      for (let i = 0; i < 2; i++) p.upgradeWeapon();
      p.addMissileCapacity(); p.upgradeMissiles();

      const issues = [];
      const LIMIT = 900; // sim seconds for the whole stage
      let t = 0, steps = 0, bossAt = null, bossDone = null, advancedAt = null;
      let maxEnemies = 0, maxBullets = 0, offscreen = 0, earthClash = null, stepMs = 0, hazardSteps = 0;
      const startErrors = window.__smokeErrors.length;

      while (t < LIMIT) {
        for (let k = 0; k < 240; k++) {
          p.invulnTimer = 5; // god mode
          const boss = G.level.boss;
          const camX = G.camera.position.x;
          let ty = 0;
          if (boss && boss.active) ty = boss.mesh.position.y;
          else {
            // Track the nearest enemy ahead so waves get cleared.
            let best = null, bd = 1e9;
            for (const e of G.level.enemies) {
              if (!e.active || e.isExploding) continue;
              const dx = e.mesh.position.x - p.mesh.position.x;
              if (dx < 0 || dx > 700) continue;
              if (dx < bd) { bd = dx; best = e; }
            }
            if (best) ty = best.mesh.position.y;
          }
          let tx = camX - 250;
          const esc = G.escape;
          if (esc.active && !p.isScripted) {
            // Stage 6: keep ahead of the fire, then pick the nearest safe
            // line to the target height (clear of vents, jets and girders).
            tx = Math.max(tx, camX + esc.flameFront + 120);
            const px = p.mesh.position.x;
            let bestY = null, bestCost = 1e9;
            for (let y = -150; y <= 150; y += 10) {
              if (esc.threatened(tx, y, camX) || esc.threatened(px, y, camX)) continue;
              // Prefer lines reachable without crossing a threat.
              let blocked = false;
              const y0 = p.mesh.position.y;
              for (let k = 1; k <= 4 && !blocked; k++) blocked = esc.threatened(px, y0 + (y - y0) * k / 4, camX);
              const cost = Math.abs(y - ty) + (blocked ? 400 : 0);
              if (cost < bestCost) { bestCost = cost; bestY = y; }
            }
            if (bestY !== null) ty = bestY;
          }
          const dy = ty - p.mesh.position.y;
          IM.virtualJoy = {
            x: Math.max(-1, Math.min(1, (tx - p.mesh.position.x) / 60)),
            y: -Math.max(-1, Math.min(1, dy / 40)), // joystick Y is screen-down
          };
          IM.virtualFire = true;
          IM.virtualBomb = steps % 30 < 2;

          const s0 = performance.now();
          G.step(1 / 60);
          stepMs += performance.now() - s0;
          t += 1 / 60; steps++;

          if ((G.level.bossActive || G.escape.wardenState === 'fight') && bossAt === null) bossAt = t;
          if ((G.level.bossDefeated || G.escape.wardenState === 'done') && bossDone === null) bossDone = t;
          maxEnemies = Math.max(maxEnemies, G.level.enemies.length);
          maxBullets = Math.max(maxBullets, G.bullets.bullets.length);
          const sx = p.mesh.position.x - G.camera.position.x;
          const busy = p.isStage1Takeoff || p.isStage4Entry || p.isStage3Exit || p.isHyperspaceJump || p.isScripted;
          // Stage 6: how often a ship flying this bot's line would be burned or crushed.
          if (G.escape.active && G.escape.hits(p.mesh.position, G.camera.position.x)) hazardSteps++;
          if (!busy && (sx < -410 || sx > 410 || Math.abs(p.mesh.position.y) > 310)) offscreen++;

          // Earth backdrops (stages 3-4) must stay below the HUD text (top ~34px).
          for (const key of ['bgEarth', 'orbitEarth']) {
            const m = G.level[key];
            if (!m || !m.visible || earthClash) continue;
            const h = (m.geometry?.parameters?.height ?? 0) * m.scale.y;
            const top = m.position.y + h * (161 / 340); // disc radius 161 in a 340 quad
            if (top > 300 - 34) earthClash = key + ' top=' + Math.round(top);
          }

          if (G.currentStage !== stage || G.victory) { advancedAt = t; break; }
        }
        if (advancedAt !== null) break;
        await new Promise((r) => setTimeout(r, 0));
      }
      IM.virtualFire = false; IM.virtualBomb = false; IM.virtualJoy = { x: 0, y: 0 };

      if (bossAt === null) issues.push(stage === 6 ? 'warden never spawned' : 'boss never spawned');
      else if (bossDone === null) issues.push('boss not defeated in ' + Math.round(t - bossAt) + 's');
      else if (bossDone - bossAt > 180) issues.push('boss fight took ' + Math.round(bossDone - bossAt) + 's');
      if (advancedAt === null) issues.push(stage < 6 ? 'stage did not advance' : 'no victory');
      if (offscreen > 30) issues.push('player off screen for ' + offscreen + ' steps');
      if (maxEnemies > 120) issues.push('enemy count peaked at ' + maxEnemies);
      if (maxBullets > 600) issues.push('bullet count peaked at ' + maxBullets);
      if (earthClash) issues.push('Earth overlaps HUD: ' + earthClash);
      const errs = window.__smokeErrors.slice(startErrors);
      if (errs.length) issues.push('JS errors: ' + errs.slice(0, 3).join(' | '));

      return {
        stage, issues,
        stageTime: Math.round(advancedAt ?? t),
        bossTime: bossAt !== null && bossDone !== null ? Math.round(bossDone - bossAt) : null,
        maxEnemies, maxBullets, hazardSteps,
        avgStepMs: +(stepMs / steps).toFixed(3),
      };
    },
    /** Leave any end screen through the real UI so React overlays clear. */
    leaveEndScreen() {
      const btn = (label) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
      btn('SKIP')?.click(); // skip the ending credits
      btn('ENTER')?.click(); // submit high-score initials if asked
      if (!btn('TITLE') && !btn('ENTER')) return false;
      setTimeout(() => btn('TITLE')?.click(), 100);
      setTimeout(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' })), 400);
      return true;
    },
    /** Re-enter a stage and park in the boss fight for a screenshot. */
    poseForBoss(stage) {
      G.reset(false, 'player', 'bulletPlayer', stage, { difficulty: 'normal' });
      G.stopped = true;
      G.player.isStage1Takeoff = false; G.player.isStage4Entry = false;
      G.isReadyPhase = false; G.onReadyChange(false);
      // Stage 6: pose just before the Shaft Warden holds the exit.
      G.level.distance = stage === 6 ? G.level.bossDistance - 160 : G.level.bossDistance - 5;
      G.camera.position.x = G.level.distance;
      G.player.mesh.position.set(G.camera.position.x - 250, 0, 0);
      for (let i = 0; i < 60 * 6; i++) { G.player.invulnTimer = 5; G.step(1 / 60); }
      G.player.invulnTimer = 0;
      return true;
    },
    render() { G.render(1, 0); return true; },
  };
  return true;
})()
`;

async function main() {
  mkdirSync(OUT, { recursive: true });
  const procs = [];
  const cleanup = () => { for (const p of procs) { try { p.kill('SIGTERM'); } catch { /* gone */ } } };
  process.on('exit', cleanup);
  process.on('SIGINT', () => { cleanup(); process.exit(130); });

  console.log(`▶ starting Vite on :${PORT}`);
  const vite = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], {
    cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
  });
  procs.push(vite);
  let viteLog = '';
  vite.stdout.on('data', (d) => { viteLog += d; });
  vite.stderr.on('data', (d) => { viteLog += d; });
  await waitFor(`http://localhost:${PORT}/`, 30000).catch((e) => { console.error(viteLog); throw e; });

  const chrome = findChrome();
  const profile = mkdtempSync(join(tmpdir(), 'ed-smoke-'));
  console.log(`▶ launching ${chrome}`);
  const browser = spawn(chrome, [
    '--headless=new', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--mute-audio',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1280,960',
    // Never throttle timers: the harness yields between simulation batches.
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', '--disable-features=IntensiveWakeUpThrottling',
    'about:blank',
  ], { stdio: 'ignore' });
  procs.push(browser);

  await waitFor(`http://127.0.0.1:${DEBUG_PORT}/json/version`, 20000);
  const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  const cdp = new Cdp(ws);

  const consoleErrors = [];
  cdp.on((m) => {
    if (m.method === 'Runtime.exceptionThrown') consoleErrors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      consoleErrors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
    }
  });
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await cdp.send('Page.navigate', { url: `http://localhost:${PORT}/` });
  await sleep(4000); // first load compiles modules and prewarms art

  await cdp.eval(PAGE_HARNESS);
  console.log('▶ harness installed; playing stages\n');

  const results = [];
  for (let stage = 1; stage <= 6; stage++) {
    const t0 = Date.now();
    const r = await cdp.eval(`window.__smoke.runStage(${stage})`);
    r.wallSec = +((Date.now() - t0) / 1000).toFixed(1);
    results.push(r);
    if (stage === 6 && r.hazardSteps > 120) r.issues.push('pilot in fire/debris for ' + r.hazardSteps + ' steps');
    const ok = r.issues.length === 0;
    console.log(`${ok ? '✔' : '✘'} stage ${stage}: ${r.stageTime}s sim, boss ${r.bossTime ?? '-'}s, ` +
      `peak ${r.maxEnemies} enemies / ${r.maxBullets} bullets, ${r.avgStepMs} ms/step (${r.wallSec}s wall)` +
      (stage === 6 ? `, bot in fire/debris ${r.hazardSteps} steps` : ''));
    for (const i of r.issues) console.log(`    - ${i}`);

    if (await cdp.eval('window.__smoke.leaveEndScreen()')) await sleep(1200);
    await cdp.eval(`window.__smoke.poseForBoss(${stage})`);
    await sleep(3800); // let the boss intro and stage-clear cards finish
    await cdp.eval('window.__smoke.render()');
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(OUT, stage === 6 ? 'stage6-warden.png' : `stage${stage}-boss.png`), Buffer.from(shot.data, 'base64'));
  }

  const failures = results.filter((r) => r.issues.length);
  if (consoleErrors.length) {
    console.log(`\n✘ console errors:\n  ${consoleErrors.slice(0, 5).join('\n  ')}`);
  }
  writeFileSync(join(OUT, 'report.json'), JSON.stringify({ results, consoleErrors }, null, 2));
  console.log(`\nScreenshots and report: ${OUT}`);

  ws.close();
  cleanup();
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
  const failed = failures.length > 0 || consoleErrors.length > 0;
  console.log(failed ? '\nSMOKE TEST FAILED' : '\nSMOKE TEST PASSED');
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
