# MELTDOWN — working notes (games/reactor)

Homage to Parker Brothers' *Reactor* (1982). A teaching model, not an engineering simulator.

## Status
- [x] js/sim.js: physics core. `node games/reactor/tests/sim.test.js` passes 45/45.
- [x] content.js (faults, scenarios, tutorial, concept/why cards, history)
- [x] audio.js, render.js (three.js cross-section + 8-bit bloom), ui.js, main.js, index.html, css
- [x] tests/page.test.mjs (playwright desktop/iPhone/iPad), tools/thumb.mjs → thumb.png
- [x] games.js entry (slug 'reactor', title 'MELTDOWN'), push, verify live

## Testing
- `python3 -m http.server 8765 --directory <worktree>` then
  `node games/reactor/tests/page.test.mjs http://localhost:8765/games/reactor/ [--shots dir]` (ONLY=desktop|iphone-portrait|iphone-landscape|ipad|webkit-iphone)
- `node games/reactor/tests/sim.test.js` (physics, 47 checks); `BASE=http://localhost:8765/ node tests/landing.test.js`
- Thumbnail: `node games/reactor/tools/thumb.mjs`
- Gotcha fixed: CSS `.rbmk{display:none}` matched body.rbmk itself (blank page in the RBMK drill). Mode classes on body must be scoped.
- SCRAM hold uses wall-clock time (slow frames on iPad would otherwise never reach 0.6 s).

## Where to work (after the 2026-10-28 shared-checkout reset)
Work in the separate worktree /workspace/meltdown-wt (branch meltdown-work, based on origin/main).
Commit there; `git pull --rebase origin main`; `git push origin meltdown-work:main`. Never reset/stash /workspace/arcade.
The physics + content are already on origin (805f88f).

## Repo rules
Other workers share this checkout. Stage ONLY games/reactor and games.js. Never `git add -A`,
never stash/reset others' files. Commit, then `git pull --rebase` (or push from a separate worktree).

## Physics model (sim.js)
- Point kinetics with 6 delayed groups (Keepin U-235), implicit with adaptive sub-steps; prompt-critical
  sub-steps 0.5 ms. `noDelayed` toggle for the lab. Inhour(+0.1$) = 99 s; after a big negative step the
  power falls on the -80 s period.
- Rod worth S-curve, 9 clusters, cos-weighted. RBMK: sequential bank (RB_ORDER), ORM = 54 x avg insertion,
  graphite-tip positive scram beta*(1.0+1.2*clamp((26-ORM0)/26)) for rods fully out at AZ-5; RBMK auto regulator
  (rodAuto + powerSet). ORM 8 -> explosion, 13 -> spike to ~95 %, 27 -> safe.
- Feedback: Doppler -2.6 pcm/C, MTC -40+0.02*ppm, PWR void -120 pcm/%, RBMK +25 pcm/% x (1+1.0*ORM factor),
  boron -10 pcm/ppm, Xe 2700 pcm. `noFeedback` flag for kinetics tests, `xeFrozen` for the night test.
- Xe/I on a x120 plant clock (peak 1.9x at 8.4 h). Decay heat: 7-group Way-Wigner fit, x4 clock (6.9 % -> 1.2 % at 1 h).
- Primary: real water specific volume (vrel), pressurizer insurge 18 MPa per unit level, sprays/heaters, PORV 16.2,
  safety valves 17.2, two-phase systems pinned at psat(Thot), steam-vs-liquid venting energy, TMI void
  displacement (level rises while inventory is lost). SI < 12.4 MPa independent of trip.
- Uncovered core: separate adiabatic hot-spot node `Tup` (decay heat + Zr-steam), capped 2950 C (melt plateau).
- Secondary: U-tube SG (default) or `otsg` (B&W once-through: small inventory, used in TMI drill), dumps
  (dumpCap), atmospheric dumps, SLB, MSIVs, main/aux feed (afwBlockedT = TMI closed AFW valves),
  loss of main feed trips the turbine; `noTurbineTripScram` (B&W 1979 had no anticipatory trip).
- Electrical: 2 diesels, battery 600 s (1200 shed), RCP seal LOCA after 90 s of SBO, fire truck.

## Scenario setup knobs (for content.js)
- TMI: otsg=true, noTurbineTripScram=true, dumpCap=0.1, afwBlockedT=480, mainFW=false, porvStuck once porvAuto.
- Night test: RBMK, power 0.0625, xe from xenonRun(…0.5 then 0.07…), rods (bank) 0.13, xeFrozen, rodAuto, powerSet.
- SBO: offsite=false, dg failP=1 (or flooded), battery.

## Time compression (disclose in game)
xenon x120, decay heat x4, rods ~7x real speed, optional player warp x1/x4/x16.

## Shift recovery fix (Day 2 eval, 2026-10-29)
- Bug: after any trip, RESET withdrew the shutdown bank at 0.25/s; subcritical power rose on a <10 s period and
  re-tripped on HIGH STARTUP RATE ~1.3 s later, every time, so no shift could recover from a trip (one fault = grade D).
  Now SD_RATE 0.08/s and the withdrawal holds while 0 < period < 20 s (main.js controls()).
- After a trip, xenon (x120 clock) keeps the core subcritical with rods fully out for minutes; the reset toast now
  tells the player to dilute boron (N). A careful restart (rods + dilution) reaches 8 % in ~170 s plant time.
- Fairness: while an unrepaired crew-repair fault has the unit off the grid, grid accuracy is not scored
  (g.excusedT, shown on the end screen).
- Test: `node games/reactor/tests/restart.test.mjs http://localhost:PORT/games/reactor/` (fails on the old code).

## FIRST CALL (2026-12-03)
- Player report (2026-11-28, phone 360x644, OKAY after 14 s on the shift screen). A fresh shift gave ~45 s (Trainee) of
  nothing to do: rods on AUTO, first grid dispatch at 50-80 s, first fault at 45 s, and the only instructions named keys
  ("Space acknowledges alarms", "Ramp with ← / →") even on a phone.
- Now the first shift of a run gets its first grid dispatch at 10-15 s, and on Trainee the first fault comes 15 s after
  it (Operator and up keep 30 s). The first dispatch adds one line: AUTO rods follow the turbine; keep the green bar on
  the white demand mark. Shift-start and dispatch hints name the controls of the device in use: keys, the touch buttons
  (Tap ACK, LOAD − / LOAD +) or the gamepad (A, D-pad). Later shifts, physics and scoring are unchanged.
- Test: tests/firstcall.test.mjs (desktop keyboard, iPhone 360x644 touch tap on START SHIFT, emulated gamepad A).

## Background pause and consistent return screens (2026-12-30)
- Hiding the page or leaving it pauses an active game until the player resumes; a teaching card is restored on resume.
- Closing gamepad CONTROLS returns to the title or pause menu. The delayed first-trip teaching card waits until resume.
- Test: tests/background-pause.test.mjs.

## 2026-12-31: complete turbine latch warnings
- A refused turbine latch now lists every unsatisfied condition (MSIV closed or still opening, reactor power below 8 %,
  steam pressure below 5), instead of hiding the later ones behind the first. MSIV instructions name the current
  device's control. Simulation rules unchanged. Test: tests/latch-interlocks.test.mjs.
