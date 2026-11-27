// RILEY'S RUN difficulty ladder (2026-11-27). Pure sim, no browser:  node games/rileys-run/tests/balance.test.mjs
// The game's own AI brain drives Riley (autopilot, launch 0.3 s after GO = a good but human start) on all 4 tracks against
// the full field. Checks the ladder ROOKIE > VARSITY > CHAMPION, that CHAMPION is winnable by a skilled player (it was about
// 1 win in 30 at mul 1.035), and that stamina strategy still matters (never using turbo should not win on CHAMPION).
import { Race, autopilot } from '../js/sim.js';
import { TRACKS } from '../js/tracks.js';
const OTH = ['maya', 'leo', 'sofia', 'theo', 'ava', 'nico'], lanes = [2, 5, 1, 6, 0, 7];
function race(track, diff, seed, noTurbo) {
  const field = [{ kid: 'riley', lane: 3, human: true, local: true }, { kid: 'jaxon', lane: 4 }, ...OTH.map((k, i) => ({ kid: k, lane: lanes[i] }))];
  const R = new Race(track.make(), { seed, diff, laps: track.laps, field }); R.setDur = 1.5; const me = R.runners[0];
  for (let i = 0; i < 60 * 400 && R.phase !== 'done'; i++) { autopilot(R, me); if (noTurbo) me.input.turbo = false; me.input.launch = R.phase === 'go' && R.t - R.goT > 0.3; R.step(); }
  return R.finishOrder.indexOf(0) + 1;
}
const N = +(process.env.N || 10); let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const res = {};
for (const d of ['rookie', 'varsity', 'champion']) { let w = 0, p = 0, n = 0; for (const t of TRACKS) for (let s = 1; s <= N; s++) { const pl = race(t, d, 7000 + s); n++; if (pl === 1) w++; p += pl; } res[d] = { w: w / n, avg: p / n }; console.log(d, 'win', w + '/' + n, 'avg place', (p / n).toFixed(2)); }
let nt = 0, ntn = 0; for (const t of TRACKS) for (let s = 1; s <= Math.ceil(N / 2); s++) { ntn++; if (race(t, 'champion', 7000 + s, true) === 1) nt++; }
ok(res.rookie.avg < res.varsity.avg && res.varsity.avg < res.champion.avg, `ladder by average place ${res.rookie.avg.toFixed(2)} < ${res.varsity.avg.toFixed(2)} < ${res.champion.avg.toFixed(2)}`);
ok(res.champion.w >= 0.08 && res.champion.w <= 0.45, `CHAMPION winnable but hard for a skilled player (win ${(100 * res.champion.w).toFixed(0)}%, want 8-45%)`);
ok(res.rookie.w >= 0.6, `ROOKIE usually won by a skilled player (${(100 * res.rookie.w).toFixed(0)}%)`);
ok(nt === 0, `never using turbo does not win CHAMPION (${nt}/${ntn})`);
console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
