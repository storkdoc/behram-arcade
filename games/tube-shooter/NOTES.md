# VORTEX (games/tube-shooter): notes

This is a Tempest-style vector tube shooter. It is plain **Canvas 2D plus Web Audio** in a single `game.js` file, with no build step and no WebGL.

## Rendering / performance rules
- **Canvas 2D only.** There are no float render targets and no MSAA bloom targets, because there are no GPU render targets at all. This satisfies the iOS rules ("no float RTs on iOS, no MSAA on bloom targets") trivially. Keep it that way: do not add WebGL post-processing.
- **Glow** uses a mip chain of downscaled 2D canvases (`bloomPass(boost)`). The two blurred levels are added back with `'lighter'` compositing. `boost` (the Superzapper surge) only re-adds those same two buffers, so it costs no extra blur.
- **Resolution** is DPR times supersampling. The pixel cap is about 5 MP on phones and 9.4 MP on desktop. Supersampling steps down automatically when fps stays below 45.
- **Game loop:** fixed 1/120 s update substeps (`update(h)`), with one render per animation frame.
- **Error handling:** `frame()` wraps everything in try/catch. Three consecutive frame errors (or any uncaught error or unhandled rejection, through the inline handler in `index.html`) show `#errbar` with the message and a **RELOAD** button. The player never gets a silent black screen.

## Movement model (v4), "analog rim"
- `player.pos` is a real-valued, *unwrapped* lane coordinate (lane + fraction). Every input writes `player.aim`. Each 8 ms tick, `pos` eases toward `aim` with an exponential filter (`MOVE.tau` = 20 ms), so motion is interpolated, frame-rate independent and jitter-free.
- **Derived values:**
  - `lane = floor(pos)`
  - `sub` is -1 / 0 / +1 (edge, centre, edge), with hysteresis. The rim-grab rule uses it.
  - `vis` and `lean` drive drawing. The claw rests in its lane and only hops across a rail in the outer 14 % of the lane.
- **Keyboard and d-pad:** a tap moves exactly 1/3 lane (to the next of the stops at lane+1/6, 1/2, 5/6). A hold accelerates smoothly from 5.5 to 17 lanes/s. On release, `settle()` glides to the next stop ahead of the *visible* position, so there is no lurch.
- **Gamepad stick:** proportional speed (0.2 deadzone, ^1.5 curve, up to 15 lanes/s). The d-pad behaves like the keys. In menus the stick behaves like the d-pad.
- **Mouse (desktop):** the claw tracks the pointer's rim position. `rimCoordAt()` maps a screen point to a rim coordinate: by angle on closed webs, by x on open webs, and by the crossing nearest the current aim on multi-valued shapes. Left button fires, right button triggers the Superzapper. Space fires, Enter triggers the Superzapper, F toggles smart autofire.
- **Touch:**
  - `#trim` covers the tube. Dragging along or around the rim moves the claw *relatively* with a gain of 1.15. Because it is relative, the finger never covers the claw and there is no jump on touch-down. Motion near the centre of closed webs is damped. A finger ring (`#tring`) shows the touch point.
  - `#tspin` and `#tknob` are the spinner: 1/3 lane per `TC.stepPx` of drag, and circling works too.
  - `#tfz` is a big fire zone behind FIRE and ZAP (the right part of the control area in portrait, the right panel in landscape).
  - `#tauto` toggles smart auto-fire (stored as `touchAuto`, default ON).
  - All touch handlers use `getCoalescedEvents()` and apply input inside the event handler, so there is no extra frame of latency. Controls are laid out from `env(safe-area-inset-*)`, read through `#tprobe`.
- **Smart auto-fire** (`laneHasTarget`) fires only when something is *down the tube* in the claw's lane (an enemy, an enemy shot, a spike or a drifting mine) or an enemy is about to flip in. It deliberately ignores enemies already on the rim, so the timed rim shot stays a skill and the anti-camping rule still works.
- **Mine walls:** `constrainMove()` stops the claw at the rail before a lane walled off by an armed rim mine, with a "bump" sound and flash.

## Enemies
- **Classic enemies:** flipper, tanker (carrying flipper, pulsar or fuseball), spiker, fuseball, pulsar.
- **v4 enemies:** defined in the `NEWE` table (colour, intro level, points, tip). The first one of each type in a game shows "NEW: NAME" plus a tip and plays the `newenemy` sound. Attract mode 2 is a live "KNOW YOUR ENEMY" guide.

| enemy | from | behaviour | counter-play |
|---|---|---|---|
| **PHASER** (orange double diamond) | L4 | Climbs like a flipper, but blinks 2–3 lanes sideways (biased toward you). It phases out (0.16 s), stays gone for `LP.phaseGone` while a flickering **ghost** marks the destination, then re-forms. It cannot be hit while phased. On the rim it blinks next to a distant claw, then hunts. | Pre-aim at the ghost lane. |
| **WARDEN** (blue hexagon with a cyan shield) | L5 | Slow climber. A 3-hit shield in front of it blocks shots (`ping`, then `wbreak` when it breaks). The shield also covers enemies behind it in the same lane. Before each shot it **vents**: the shield opens for about 0.55 s. | Hit it mid-flip or while it vents, or spend 3 shots on the shield. On the rim the shield is gone. |
| **SPARK** (white/cyan star) | L7 | Fast homing star. It steers toward the claw with limited lateral acceleration (momentum) and stops steering below z 0.14. On the rim it detonates: deadly in its own lane, and it kills rim enemies and armed mines within ±1 lane (+250 each, "CHAIN"). | Dodge late, or lure it onto rim enemies. |
| **MINE LAYER** (magenta crawler) | L8 | Dives to mid-tube, crawls sideways for 6–8 s dropping mines, then climbs like a flipper. Mines drift up (one shot kills one, 50 points). A mine that reaches the rim in the claw's lane kills you. Elsewhere it **arms** as a wall for `LP.mineLife`: neither the claw nor rim enemies can enter that lane (rim flippers go the other way round). Maximum 3 armed mines; the oldest fizzles. | Shoot mines early, or use the walls as cover against rim flippers. The Superzapper clears all mines. |

- **Pool counts** (`poolCounts`): the new enemy types are taken out of the flipper share, and flippers always stay at 4 or more.
  - phasers: min(1+⌊(L−4)/4⌋, 4)
  - wardens: min(1+⌊(L−5)/5⌋, 3)
  - sparks: min(1+⌊(L−7)/3⌋, 5)
  - layers: min(1+⌊(L−8)/6⌋, 2)

## Wave formations (v5, 2026-10-29)
Every level from 3 on has a spawn **formation**. The enemy pool (types and count, `poolCounts`) is unchanged; only where
and when enemies enter changes. The level intro shows `WAVE: <NAME>` (first time per game also a one-line tip).
- Cycle from L3 (`WAVE_CYCLE`, `waveKind(L)`): SWARM, STREAM, PINCER, SPIRAL, STREAM, SWARM, SPIRAL, PINCER (repeats). L1-2 are STREAM.
- **STREAM**: one entry at a time in a random lane (the old behaviour), gap `spawnGap * 0.6-1.3`.
- **SWARM**: packs of 3 in adjacent lanes 0.14 s apart (open webs shift the pack inward), then a lull of `spawnGap * 2.2-2.7`.
  Kill every member of a pack with your own shots (or a lured Spark chain) for **PACK CLEAR +200 per member**; a pack
  touched by the Superzapper pays nothing. Sounds `swarm` (pack enters) and `pack` (clear).
- **PINCER**: pairs 0.06 s apart on both sides of the claw, `max(2, round(n/4)) + 0-1` lanes away, gap `spawnGap * 1.7-2.1`.
- **SPIRAL**: entries step 2 lanes (1 on webs under 14 lanes) around the web at `spawnGap * 0.78-0.9`; open webs bounce at the ends. Readable, so you can pre-aim.
- Average entry rate per enemy is about the same as STREAM (0.8-0.95 x spawnGap). `maxActive` still caps the field; a pack never plans more members than there is room for.
- Fuseballs keep their own random rail. On a death the queued formation and packs are reset (enemies go back to the pool).
- Hooks: `VORTEX.wave()` (kind, queued, packs, packClears, spawn log), `waveKind(L)`, `kill(id, zapped)`, `score()`, `playerLane()`, `webInfo()`.
- Test: `games/tube-shooter/tests/vortex-waves.test.js` (desktop + iPhone 14; geometry and timing of each formation, PACK CLEAR paid by shots and not by the Superzapper, live intro, 25 s of real level-8 play, no console errors).

## Superzapper (v4)
- **First use (big):**
  - `zfx` timeline of about 1.3 s: jagged electric arcs race down every rail (the head reaches the far end at 0.34 s), then flicker and fade.
  - A crackling rim ring.
  - A chromatic tube-ring shockwave: the web cross-section drawn at three R/G/B depths racing down the tube.
  - A screen-space chromatic ring (`drawZapScreen`).
  - A white flash *before* bloom, so the flash blooms too.
  - A bloom surge (`bloomPass(boost)`) and screen shake.
  - Every zapped enemy gets a lightning bolt from the claw plus about 22 disintegration **shards**.
  - Enemy shots and mines are also disintegrated.
  - Sound: `zapBig()`, layering a sub drop, thunder crack, snap, detuned saws through a sweeping band-pass, a charge sweep, crackles and a shimmer tail. Each kill plays `zkill`.
- **Second use:** a smaller variant (`zap2`). Since day 49 it locks on to the most dangerous enemy (ZAP LOCK-ON, below); `?zap2=random` restores the arcade random kill.
- **Phone performance:**
  - Shards are capped at 420 and batched into a few `stroke()` calls by colour and 4 alpha levels.
  - Arcs use 10 segments per rail on mobile and 16 on desktop.
  - Bolts are capped at 24.

## Testing hooks (`window.VORTEX`)
- **Hooks:** `freeze`, `step(sec, until)`, `key`, `spawn`, `setLane(l, sub)` (calls `placeClaw`), `emptyField` (also clears mines), `enemy(id)`, `setEnemy(id, o)`, `mineList`, `addMine(lane, z, armed)`, `setAuto`, `superzap`, `rimPoint(c)`, `rimCenter()`, `poolCounts(L)`, `gotoLevel`.
- **`state`:** includes `pos`, `aim`, `auto`, `mines`, `armed`, `shards` and `zfx`.
- **`window.__noWarp = true`** stops an empty field from warping (for tests).

## Tests
- **`games/tube-shooter/tests/vortex-v4.test.js`:** desktop 1280x800, iPhone 14 portrait and iPhone 14 landscape.
  - Keyboard tap and hold smoothness; mouse rim tracking and fire; smart auto-fire.
  - Wave intro, then each new enemy's behaviour: phaser blink and invulnerability, warden shield and vent, spark homing and chain, layer mines, mine walls, shooting mines.
  - Superzap FX and clear, the error banner.
  - Touch rim drags (CDP touch events, checked for monotonic aim), the fire zone, AUTO and the knob.
  - Console errors.
- **Root regression tests** (`tests/vortex-rim.test.js`, `tests/vortex-touch.test.js`) still pass.
  - Known flake: "▶ tap = one sub-position" depends on headless timing (the finger can be down longer than 140 ms at around 10 fps).
  - Fixed 2026-10-29: the intermittent `vortex-touch` failures "heat limit still applies to touch FIRE" and "ZAP fires the superzapper" were a test bug. The test emptied the field without `__noWarp`, so the game warped to the next level and FIRE/ZAP were measured during the warp and zoom-in (ZAP only works in play). Reproduced on unmodified code (2 FAIL), 131/131 PASS twice after the fix.
- **Run:**
  ```
  python3 -m http.server 8137                                  # from the repo root
  NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-v4.test.js http://localhost:8137 [shotDir]
  NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-waves.test.js http://localhost:8137 [shotDir]
  ```

## Repo etiquette
Other workers share this checkout. Stage only `games/tube-shooter` (plus `games.js` for this game's card text). Never `git add -A`, stash or reset.

## Day 2 eval (2026-10-29): shot warning + death tips
- Bot playtests: most deaths were enemy "shot" (then spike, capture), clustered at L5 (Warden debut) and L8+.
- Incoming-shot warning: an enemy shot in the last 35 % (SHOT_WARN_Z) of the claw's own lane lights that lane's rim edge
  and the near rail ends red, brighter as it closes (drawShotWarn, additive glow). Cue only, no gameplay change.
- Death cause + tip: after each lost life a one-line cause ("HIT BY AN ENEMY SHOT", "GRABBED AT THE RIM", ...) and,
  the first two times per cause per game, a short tip (DEATH_TIPS in game.js).
- Hooks: VORTEX.shotWarn(), shotWarnFrames(), addEShot(lane, z), messages().
- Test: `node games/tube-shooter/tests/vortex-tips.test.js http://localhost:PORT` (desktop + iPhone).
- tests/vortex-touch.test.js: the "▶ tap = one sub-position" check retries when a warp/new web lands inside the tap
  window (it reset the lane 4:0 -> 1:0 on iPhone portrait: a test race, not a game bug).

## Day 3 (2026-10-30): pad rumble + audible shot warning
- Haptics (game.js, `HAPTIC` table + `Haptics`): every game sound with a haptic entry also rumbles the active gamepad
  (`vibrationActuator.playEffect('dual-rumble')`, Firefox `hapticActuators`), or calls `navigator.vibrate` on touch
  (Android; iOS Safari has no vibration API, so iPhone gets the audio cue only). Device = last input (keyboard/mouse,
  pad, touch). Throttled; H toggles (saved as `haptics`), help row added.
- Shot warning is now audible too: one `shotwarn` double-blip (+ a light rumble) the moment an enemy shot enters
  SHOT_WARN_Z in the claw's lane (once per shot). Shots are still the #1 death cause, and the visual rim cue was easy
  to miss while watching the far end of the web.
- Hooks: VORTEX.shotWarnCues(), eshotList(), haptics() -> {on, src, log, padHeld}.
- Test: `node games/tube-shooter/tests/vortex-haptics.test.js http://localhost:PORT` (fake gamepad + vibrate stub;
  desktop pad + iPhone touch).

## Day 4 (2026-10-31): Tempest 2000-style POWER-UPS
- From level 2 a shot kill (not a zap) drops a green spinning crystal (first after 7-9 kills, then every 16-21; one on
  the web at a time). It drifts up its lane, waits ~2.6 s on the rim (beacon ring, blinks before it fizzles); the claw
  catches it by being in / moving into its lane. Warp auto-collects any crystal still on the web.
- Order: 1 PARTICLE LASER (shots 1.45x faster, pierce one enemy, burn through enemy shots, Warden shields -2, 0.7x
  barrel heat, cyan streak + 'lshoot' sound; kept until you lose a life), 2 AI DROID (orange diamond riding just inside
  the rim; flies 9 lanes/s to the enemy closest to the rim, fires every 0.45 s, droid shots don't count toward the
  8-shot cap; 12 s, at most to the end of the level, then DROID OFFLINE), 3+ BONUS 2500. Losing a life: POWER-UPS LOST.
- Feedback: 'pupdrop'/'pup' sounds, green flash, shards, MoodSticker, HAPTIC.pup on pads/phones; first-catch tips.
  No new inputs: works with keyboard, mouse, touch (iPhone/iPad), gamepad because catching is just steering.
- Hooks: VORTEX.pups(), dropPup(lane, z), power() -> {laser, droid, n, kills, next, stats}, shotList().
  window.__noPups = true disables drops (older tests that count kills/shots are unaffected).
- Test: tests/vortex-powerups.test.js (12 checks x desktop + iPhone 14). v4/waves/tips/haptics/rim/touch still pass.
- Bot (eval, 4 games each, pup-seeking): death level sharp 13/11/13/5 (baseline no-pups 10/10/10/6), average 7/12/12/8
  (baseline 7/7/4/10). A first try (every 8-11 kills, droid all level) gave sharp 10-18, too generous; tuned down.

## Day 5 (2026-11-01): JUMP (Tempest 2000)
- Why: enemy shots have been the #1 death cause in every eval (days 2-4). JUMP gives the claw a skill-based answer.
- Crystal order is now 1 PARTICLE LASER, 2 JUMP, 3 AI DROID, 4+ BONUS 2500. JUMP lasts until you lose a life.
- Input: SHIFT or J (keyboard), pad Y/LB/RB (buttons 3/4/5), mouse middle button, or the green JUMP touch button.
  On portrait it sits left of FIRE under ZAP; on landscape it sits above ZAP. Both are clear of the knob and the top bar.
- Feel: 0.75 s sine arc lifting the claw off the rim, with a shadow left on the rim, a green thrust trail, and land shards.
  1.5 s recharge (HUD bar, button dims). Before you have it, pressing it shows "NO JUMP YET" once and plays a soft buzz.
- While airborne, enemy shots, grabs (flipper capture), pulsar zaps, fuseball touches, spikes/mines and mine walls
  can't hurt you; each dodge is +50 with a "DODGED!" pop (throttled). Landing next to a grabber still kills, so it's
  a timing tool, not a shield.
- Hooks: VORTEX.jump() -> {has, air, h, cd, n, dodged}, VORTEX.doJump(); power() includes jump.
- Test: tests/vortex-jump.test.js (desktop, iPhone 14, iPhone 14 landscape: gating, launch by key/button/pad/mouse,
  touch button visible and non-overlapping, recharge, shot dodge, airborne grab immunity then grab after landing,
  mine-wall hop, death loses JUMP, no console errors). vortex-powerups updated for the new order.

## Day 6 (2026-11-02): WARP TOKENS + BONUS WARP (Tempest 2000 bonus round)
- Why: the eval bot (12 games each) dies around level 9-13 and power-ups end at "BONUS 2500", so a clean run had no
  goal beyond score. Tempest 2000 rewards clean play with a bonus round; this adds one that uses only steering.
- WARP TOKENS: clear a level from level 3 up without losing a life ("EXCELLENT! NO LIVES LOST"), or catch a 4th+ green
  crystal (now "WARP TOKEN +1000" instead of BONUS 2500). Tokens are kept when you die and reset on a new game.
  HUD: three green diamonds under the power-up line (only shown once you have one).
- BONUS WARP: with 3 tokens the next level clear opens a gate round inside the warp (tokens go back to 0). 16 glowing
  gates race up the tube (1.7 s travel, 1.15 -> 0.72 s apart, the path steps 1 lane, then up to 2, then up to 3);
  the next gate's rim edge lights up as it closes. Steer the claw into its lane as it reaches the rim. No shooting, nothing
  can hurt you. Each gate = 250 x streak multiplier (x1..x4, every 4 in a row), a chime that climbs a pentatonic scale
  with the streak; a miss is a low buzz, a small shake and resets the streak. End: all 16 = PERFECT +10000 + extra life;
  12+ = EXCELLENT +5000; else "KEEP CLOSER TO THE GATES". Then the normal warp flight (spikes still count).
- Inputs: it is ordinary claw steering, so keyboard, mouse, touch spinner/knob and gamepad all work (tested).
- Hooks: VORTEX.bonus() -> {tokens, clean, active, stats, b:{t, passed, missed, streak, pts, gates[{lane, at, res, z}]}},
  giveToken(), setTokens(n), bonusCfg(). window.__noTokens / window.__noBonus switch them off for other tests.
- Test: tests/vortex-bonus.test.js (desktop: clean-level token, kept on death, 3 tokens open the bonus, gate path on the web,
  arrow/mouse/pad steer, no fire, perfect bot 16/16 + extra life + next level, ignoring gates = no life and no death;
  iPhone 14 the same with the touch spinner; no console errors). vortex-powerups updated for the 4th-crystal token.
- Balance (bot, 12 games, fuseball-dodging + gate-following): ~2.75 bonus rounds per 15-minute game. A first version
  (400/gate, PERFECT +20000 + life, EXCELLENT + life) handed out ~2-3 lives per round (the points also crossed 20 000-point
  lives) and 6 of 12 bot games ran out the 15-minute cap alive, so it was cut to 250/gate, PERFECT +10000 + 1 life,
  EXCELLENT +5000 (a perfect round is ~20 750 points).

## Day 7 (2026-11-03): RIM GRAB WARNING
- Why: in today's bot eval (6 games, sharp + average, the bot now uses JUMP on close shots), rim grabs were the joint #1
  death cause (13 of 36 deaths, the same as enemy shots). JUMP had taken the edge off shots, but nothing telegraphed a grabber
  sliding along the rim toward the claw. Death level: sharp 12/14/17, average 13/14/13.
- What: a grabber on the rim (flipper, pulsar, phaser, warden, a climbing mine layer) within 2 lanes of the claw draws
  pulsing orange chevrons in its lane, just inside the rim, pointing at the claw (>> = next lane, > = 2 lanes away).
  In the claw's own lane the rim edge burns orange, then white-hot, with the grab countdown (`landT / grabDelay`).
  When it reaches the next lane, a low sawtooth 'wup-wup' plays once (unlike the high shot beep), with a pad rumble
  (`grabwarn` haptic). There's a 0.35 s global throttle, and the cue re-arms once it is 2+ lanes away again. Fuseballs
  (dodge them) and enemies still down the tube aren't flagged. It only telegraphs: the timed rim shot is still the skill.
- The capture death tip now reads "ORANGE RIM ARROWS = GRABBER COMING. SHOOT FIRST".
- Hooks: `VORTEX.grabWarn()` -> {threats:[{id,type,d}], frames, cues}.
- Test: tests/vortex-grabwarn.test.js (desktop, iPhone 14, iPhone 14 landscape: far = none, 2 lanes = drawn, no cue;
  adjacent = one cue, no repeat; kill clears it; fuseball / climbing flipper not flagged; in-lane countdown flagged before the
  grab; capture tip; no console errors).

## Day 8 (2026-11-04): WARP SPIKE GUIDE + landscape MODE button
- Why: today's bot eval (8 games, fuseball-dodging bot, sharp + average) died to: enemy shots 15, fuseballs 10, rim grabs 9,
  zaps 7, spikes 4 of 45 (death level sharp 14/11/10/13, average 13/12/12/9). Rim grabs dropped from #1 (yesterday 13 of 36)
  after the rim grab warning. Spike deaths are few but every one lands during the warp ~ the instant the level ends, the only
  death in the game with no on-screen tell beyond a thin spike line rushing at you.
- What: during the end-of-level warp, a spike in the claw's lane burns red, then white-hot, with a white tip dot, and a
  'parking sensor' blip (triangle + sine, `spikewarn` haptic) repeats faster as the tip closes in (gap 0.40 s -> 0.07 s).
  The nearest spike-free (or already passed) lane each way lights green just ahead of the claw. Steering out of the lane
  stops it at once. First time per game: "SPIKE AHEAD! STEER TO A GREEN LANE". Off during the bonus warp (the gate path
  is the guide there). It only telegraphs: you still have to steer (or shoot it short).
- Phone landscape: the touch MODE: SPINNER/ARROWS button sat under the feedback sticker (top-left, 48 px down). It now
  starts at least 100 px from the top (below the sticker). Portrait unchanged.
- Hooks: `VORTEX.spikeGuide()` -> {ahead, dz, lane, safe[], frames, beeps, steered}, `VORTEX.setSpike(lane, depth)`.
- Tests: tests/vortex-spikewarn.test.js (desktop 1440x900, iPhone 14, iPhone 14 landscape: flagged, safe lanes, blip starts
  and speeds up, tip, standing still = spike death, steering away clears it and the warp reaches the next level with no life
  lost, clear lane silent, bonus warp unaffected, no console errors). tests/vortex-modebtn.test.js (iPhone 14 / SE / Pixel 7
  landscape + iPhone 14 portrait: MODE clear of sticker, knob, arrows; still toggles).

## Day 9 (2026-11-05): FUSEBALL RIM WARNING + PULSAR ZAP CUE
- Why: today's bot eval (8 games, fuseball-dodging, sharp + average) died to: enemy shots 12, pulsar zaps 12, rim grabs 10,
  fuseballs 9, spikes 4 of 47 (death level sharp 7/11/15/13, average 12/15/12/11). Fuseballs were still ~1 in 5 deaths and
  the only major kill with no on-rim telegraph (grabs/shots/spikes already warn). Zaps tied shots for #1; the lane already
  flashes white but nothing beeped the way a shot or grab does.
- FUSEBALL WARNING: a rim fuseball (invulnerable; dodge only) within 2 rail-steps of the claw draws pulsing white/cyan
  sparks on its rail (denser when adjacent); on a lethal rail the rim edge burns white-hot with radial sparks. A bright
  chirp (`fusewarn`, + pad rumble) plays once when it first comes within 1 rail. Jumping fuseballs that would cross the
  claw's lane are flagged the same way. Mid-tube fuseballs and grabbers are not. Tip: "WHITE RIM SPARKS = FUSEBALL…".
- PULSAR ZAP CUE: when a pulsar in the claw's own lane enters the lethal pulse window a rising buzz (`zapwarn`) plays
  once per pulse (0.55 s throttle). Tip: "WHITE LANE + RISING BUZZ = ZAP COMING…". Visual telegraph unchanged.
- Hooks: `VORTEX.fuseWarn()` -> {threats:[{id,type,d,jump}], frames, cues}, `VORTEX.zapWarn()` -> {cues, pulsing, pulseAmt, armed}.
- Test: tests/vortex-fusewarn.test.js (desktop, iPhone 14, iPhone 14 landscape: far/near/adjacent/lethal rail, tip, flipper
  and mid-tube ignored, one chirp, zapwarn once per pulse with auto-fire off; no console errors). grabwarn regression OK.

## Day 11 (2026-11-07): grab-imminent telegraph
After the day-10 shot charge-up, bot deaths flipped to **captures** and fuseballs. Same-lane grabbers already drew a
rim burn and a soft `grabwarn`, but the soft cue was easy to miss and high-level `grabDelay` bottomed out at 0.1 s.
- `grabDelay` floor raised 0.1 → **0.18** (and the base 0.25 → 0.28), so the shot/JUMP window stays readable.
- At 40% of the countdown a sharper `grabimminent` "bwaah" (+ stronger pad rumble) fires once, and the claw lane flashes
  white/red with an inset rim. Tip text updated.
- `VORTEX.step` / `gotoLevel` now call `touchSync()` so frozen harnesses keep `data-ts=game` (fixes modebtn null crash).
- Hooks: `grabWarn().imminent`, per-threat `imminent`, `deathTips()`.
- Tests: `tests/vortex-grabimminent.test.js`, `tests/vortex-modebtn.test.js`.

## Day 15 (2026-11-11): FUSEBALL LANDING WARNING
- Why: bot eval (8 games, sharp + average, render-free stepping) died to fuseballs 11 of 32 (#1; the average bot 10 of 18).
  New `VORTEX.fuseDeaths()` split them: **6 arrivals** (a fuseball climbing a rail that is the claw's own lane edge reached
  the rim and killed in the same frame, with no tell at all; mid-tube fuseballs were never flagged) and 8 rim chases.
- What: a fuseball climbing the last 30% of the tube (`FUSE_LAND_Z`) on one of the claw's two rails draws a white-hot streak
  up its rail to a pulsing landing ring on the rim and plays the `fusewarn` chirp once (+ pad rumble). On landing it
  flares for `FUSE_LAND_GRACE` = 0.2 s before it is lethal. Standing still still dies; stepping off the rail survives.
  Rim chases / jumps / other enemies unchanged. Death tip: "WHITE RIM SPARKS OR RING = FUSEBALL...".
- Bot after (same harness, game RNG not seeded so noisy): death level sharp 13/15/17/15, average 15/11/11/13 (before
  13/13/11/4, 10/12/7/11); fuse deaths 9 of 43 (arrive 4, chase 4, rim-jump 1). The bot ignores the new tell, so the
  remaining arrivals are the 0.2 s grace being shorter than its reaction.
- Hooks: `fuseWarn()` -> + `landFrames`, `landCues`, `grace`, `landZ`, per-threat `landing` / `climbing`; `fuseDeaths()`.
- Test: tests/vortex-fuseland.test.js (desktop, iPhone 14, iPhone 14 landscape). Regression: fusewarn, grabwarn,
  grabimminent, spikewarn, jump, tips, v4, waves, sputter, powerups, continue, modebtn, tests/vortex-rim all pass.

## Day 18 (2026-11-14): RUN REPORT on GAME OVER
- Why: the final life's cause was never shown (`finishDeath` went straight to GAME OVER, skipping `deathTip`), and GAME OVER
  was a bare title for 4 s, so a player never learned what kept ending their runs. Bot eval today (8 games, sharp + average,
  bot now uses BREAK FREE): lives lost to shots 10, spikes 9 (all in the warp, where the bot does not steer), fuseballs 7,
  zaps 6, grabs 4. Causes spread evenly, so the useful thing to show a player is *their own* top killer.
- What: GAME OVER dims the tube and shows a debrief: `FINAL LIFE: <cause>`, `LEVEL a → b  SCORE`, `LIVES LOST: SHOT 2  GRAB 1`
  (worst first), `TOP KILLER: <cause>` (or `HOW TO SURVIVE IT` after a single death) with that cause's counter-play tip
  (always shown here, even after the in-game tips stopped), `KILLS / JUMP DODGES / BREAK-FREES`, and a pulsing
  `NEW BEST LEVEL!`. Rows are auto-fitted to the screen width (iPhone portrait included).
- GAME OVER now lasts up to `GAMEOVER_SEC` = 8 s (was 4); fire / Enter / click / tap / pad A skip it after 1.2 s as before.
  A CONTINUE starts a fresh report.
- Hooks: `VORTEX.runReport()` -> {total, last, top, from, to, score, kills, newBest, lines{final, levels, lost, topLabel, tip, extra}}.
- Test: tests/vortex-runreport.test.js (desktop, iPhone 14, iPhone 14 landscape: game started from the ladder, shot / grab /
  shot deaths, every report line, rows drawn and inside the screen, still up after 4 s, Space / tap / pad A skip, 8-s
  timeout, next game resets, no console errors). vortex-continue updated for the 8-s GAME OVER.

## Day 19 (2026-11-15): LAST-ZAP BREAK FREE
- Why: bot eval today (8 games, sharp + average, levels 8-13): captures were again the #1 killer (12 of 36 lives; shots 8,
  fuseballs 8, zaps 5). BREAK FREE was offered on only 4 of the 12, because the big zap had usually been spent on a rim
  emergency first. The small second zap was still lit on the HUD and the touch ZAP button, so pressing ZAP while being
  dragged only buzzed `nozap`, which reads as a broken button.
- What: either remaining zap now breaks free (big zap first, else the small one). When it is the last zap the prompt adds
  `USES YOUR LAST ZAP` (yellow) and the draining ring around the claw turns yellow; the small-zap sound plays. With both zaps
  spent a capture is fatal as before, so it is at most twice per level. `breakFree()` hook adds `lastZap`.
- Test: tests/vortex-breakfree.test.js now covers grab 2 (offered with the last zap, Enter / ZAP button breaks free, both
  zaps spent, touch ZAP greys out) and grab 3 (no offer, costs a life). vortex-runreport.test.js: touch START now waits for
  the ladder's START button to be laid out (it raced the first frame under load: yesterday's 2 failures).

## Day 20 (2026-11-16): PULSAR CHARGE-UP
- Why: bot eval today (8 games, sharp + average, from level 8, BF=1): lives lost by tip count fuseball 19, grab 13,
  **pulsar zap 11**, spike 6, shot 2. The only pulsar sound ('zapwarn') played the instant the lane was already lethal, so
  it announced the death rather than warning of it, and the visual charge was 25 % of the pulse period (a dim lane tint).
- What: charge phase now starts at `PULSE_CHARGE` = 45 % of the period (lethal window unchanged at 80-100 %). While a
  pulsar in the claw's lane charges: a rising whine (`zapcharge`, + light rumble on pads / Android) at the START of the
  charge, the claw's rim segment fills with a yellow→white charge bar, the nearest pulsar-free neighbour lane lights green
  on the rim, and STEP ASIDE (or JUMP! when no safe lane within 3) is drawn outside the rim. Measured lead from cue to the
  lethal pulse: L9 0.66 s, L20 0.51 s, L40 0.38 s (was 0 s for the sound).
- Hooks: `zapWarn()` + `chargeCues`, `lead[]`, `prog`, `safe`, `label`, `drawn`, `period`, `chargeFrac`; `clearEShots()`.
- Test: tests/vortex-zapcharge.test.js (desktop, iPhone 14, landscape): one cue per charge, lead >= 0.35 s at L9/20/40,
  staying still dies to 'zap', bar fills, label drawn, stepping aside 0.25 s after the cue survives, no cue for a pulsar
  4 lanes away, no console errors. Regression: fusewarn, tips, v4, waves, jump, spikewarn, haptics, rim, touch pass.

## Day 21 (2026-11-17): KILL CAM
- Why: bot eval today (8 games, sharp + average, from level 8, BF=1; lives lost by tip count): grab 14, fuseball 13, pulsar
  zap 11, shot 8, spike 5. Every one of those already has a warning cue. But when a life was lost, the claw just exploded and
  the cause was only named in text 2.2 s later, after the field had reset, so the player never saw WHICH object killed
  them or where it was. That makes the warnings hard to learn.
- What: for the first `KILLCAM_SEC` = 2.0 s of the death sequence (the field is already frozen while dying), the killer is
  held in red lock-on brackets that snap in from 2.4x. The label `KILLED BY` + name sits outside the brackets, away from the
  screen centre where level / break-free / tip messages go, on a dark plate and clamped on screen. Names: ENEMY SHOT (its
  lane glows red the whole way down), FLIPPER / PHASER / WARDEN... for grabs, FUSEBALL, PULSAR, MINE, SPARK, SPIKE (warp).
  A dashed red trace runs from the killer to the claw when they are apart. A grab reads `GRABBED BY <enemy>` while the claw
  is still being dragged and BREAK FREE is offered; breaking free clears it. There is also a short low "lock" thud (`killcam`).
- Presentation only: no timing, hit box, rule or input changes. `killPlayer(kind, captor, src)` now gets the killer from
  every call site.
- Hooks: `VORTEX.killCam()` -> {shown, frames, last, active, cur{kind, label, sub, lane, drawn, scr{x, y, R, lx, ly, sz, name, head}}, sec}.
- Test: tests/vortex-killcam.test.js (desktop, iPhone 14, iPhone 14 landscape). For each cause (shot, grab, fuseball, pulsar,
  mine, spark, warp spike) it checks: the same death still happens, one cam opens, the label and lane are right, the brackets
  and label are drawn fully on screen, and the cam ends after 2 s. For a grab it also checks GRABBED BY: FLIPPER with BREAK FREE
  offered, and that BREAK FREE still works and clears the cam. No console errors.

## Day 22 (2026-11-18): MESSAGES CLEAR OF THE TOUCH CONTROLS (portrait)
- Why: on phones in portrait the touch deck (MODE button, AUTO / full screen / sound / pause bar, ZAP, spinner knob, FIRE)
  starts at ~67 % of the screen height (iPhone SE 320 / 375, iPhone 14's 664-px Safari viewport, Pixel 5, Galaxy S8), but
  the centre messages sit at 58-81 %: WAVE: <NAME> + its first-time tip, TAP ZAP TO BREAK FREE! / USES YOUR LAST ZAP,
  POWER-UPS LOST, power-up / jump tips. They were drawn over the buttons and the knob, half hidden at the moment they
  matter. Bot eval today (8 games from L8, BF=1): lives lost by tip count shot 13, grab 9, zap 8, fuseball 8, spike 4,
  mine 1; death level sharp 9/13/12/13, average 14/14/14/12.
- What: on touch portrait screens the message band from 35 % down is squeezed (`msgBand()`) so the lowest slot (84 %)
  ends 1.5 U above the deck; order, relative spacing and text size are kept. Desktop and landscape are unchanged.
  Also: the portrait MODE button is narrowed to end 8 px before the square bar; on 320-px phones it ran under AUTO.
- Hooks: `VORTEX.msgLayout()` -> {band{y0, k, lim}, drawn[{text, top, bottom, size}], W, H, DPR, ctrlTop, touch}.
- Test: tests/vortex-msgband.test.js (desktop, iPhone SE 320 + 375, iPhone 14, iPhone 14 landscape): level intro and a
  grab with BREAK FREE; every message ends above the deck in portrait, no two messages overlap, no band on desktop /
  landscape, MODE does not overlap the bar, no console errors. Regression: killcam passes.

## Day 23 (2026-11-19): SHOT-STOPPER
- Why: enemy shots were the #1 or #2 killer in most daily bot evals (13 of 43 on Nov 18), and shooting one down, the main
  answer, gave nothing but a tiny white puff, so nothing taught it. The shot death tip said "SHOOT IT OR STEP ASIDE", which
  reads as "shoot the enemy". Bot eval today before the change (8 games from L8, BF=1): fuseball 15, grab 11, zap 10,
  shot 6, spike 3, spark 1; death level sharp 14/15/15/13, average 11/14/16/14.
- What: an enemy shot destroyed by your fire pays `STOP.pts` (25) with a pink/white shard burst and a glassy `stop` tick.
  Stopping one that is already in your lane inside the red warning zone (`z < SHOT_WARN_Z`) is a **BLOCK**: `STOP.closePts`
  (100), a bigger cyan/pink burst, a bright `parry` chord, a `parry` haptic tick and a `BLOCKED!  +100` pop (throttled to
  one per 0.5 s). The first stop of a game shows `SHOT STOPPED! SHOOT THEIR SHOTS DOWN` once. AI DROID shots still stop
  bullets but score nothing. RUN REPORT lists `SHOTS STOPPED n`. Death tip now reads `SHOOT THE SHOT DOWN OR STEP ASIDE`.
  Collision rules, timing and inputs are unchanged.
- Hook: `VORTEX.shotStop()` -> {n, close, droid, pts, tip, pts/closePts/warnZ constants}.
- Test: tests/vortex-shotstop.test.js (desktop keyboard + mouse + gamepad A, iPhone 14 + landscape touch FIRE): far stop
  +25 and tip, BLOCK +100 and pop for each input, an unstopped shot still kills, RUN REPORT line, points add up, no console
  errors. vortex-tips / vortex-runreport updated for the new tip text.

## Day 24 (2026-11-20): SHORT-CIRCUIT
- Why: bot eval today (8 games from L8, BF=1, before the change): lives lost by tip count **zap 15**, capture 14, shot 7,
  spike 7, fuseball 5; death level sharp 17/17/12/16, average 13/9/13/13. Pulsar zaps were #1. (Caveat: the eval bot does
  not dodge pulsars at all, so this overstates them for a human; it is still the #2-3 cause on most days.) Every pulsar cue
  so far (charge whine, rim charge bar, STEP ASIDE / JUMP label, buzz, tip) teaches only stepping away. Shooting the
  pulsar first, the other real answer, paid the same 200 as any pulsar kill and gave no feedback.
- What: a pulsar destroyed by YOUR shot while it is charging or zapping in YOUR lane (z < 0.8, pulseAmt > 0, not flipping)
  is a SHORT-CIRCUIT: +300 on top of the 200 kill, a yellow/cyan electric burst, a 'shortout' crackle + falling arc +
  chord with a pad/phone rumble, and a 'SHORT-CIRCUIT!  +300' pop (throttled 0.5 s). The first one in a game shows
  'PULSAR SHORTED! SHOOT IT BEFORE IT ZAPS' once. The RUN REPORT lists PULSARS SHORTED. Superzapper and AI DROID kills
  do not count. Rules, timing and inputs are unchanged (keyboard, mouse, touch and gamepad all fire the same bullets).
  Bullet kills from the AI DROID now pass `'droid'` instead of `true` to `killEnemy` (still truthy, so power-up drops
  are unchanged).
- Hook: `VORTEX.shortCircuit()` -> {n, charging, zapping, pts, tip, maxZ}.
- Test: tests/vortex-shortcircuit.test.js (desktop keyboard + mouse + gamepad A, iPhone 14 + landscape touch FIRE): bonus
  +500 total and pop for each input, first-time tip, no bonus for another lane / idle pulsar / superzapper, an unshot
  charging pulsar still zaps, RUN REPORT line, no console errors.

## Day 25 (2026-11-21): ANNOUNCER (Tempest 2000-style voice callouts)
- Why: 24 days of VORTEX work were all telegraphs, warnings and scoring rules. The eval bot (now with pulsar dodging, PD=1)
  spreads its deaths across capture 12 / fuseball 11 / shot 11 / zap 7 / spike 3 (8 games from L8), so no single cause
  stands out any more. The game had no voice at all, while the Tempest 2000 announcer ("Superzapper recharge",
  "Excellent!", "Yes! Yes! Yes!") is one of the best-loved parts of that game's audio.
- What: `Voice` (after `Sound`) speaks short callouts through the browser's speechSynthesis (no audio files): "Level N. Go!"
  at the start, "Superzapper recharge" on each new level, "Avoid spikes", "Excellent!" (clean level and good bonus warp),
  "Bonus warp!", "Yes! Yes! Yes!" (perfect warp), power-up names, "Extra life", "Short circuit!", "Broke free!",
  "Game over" / "Game over. New high score!". The deepest / most robotic English voice installed is used (Zarvox,
  Trinoids, Fred, Ralph, Daniel, Google UK English Male, ...), pitched down for normal voices. The music bus ducks to
  0.38 while it talks. One line at a time: a higher-priority line cuts a lower one, a same-or-lower one is dropped (never
  queued), and the same line is not repeated within 4 s. Mute (M) silences it. iOS: the first user gesture speaks one
  silent blank so later lines are allowed.
- Toggle (stored as `voice`, default ON): **V** key, gamepad **R3** (right-stick click, button 11), touch: **hold the
  sound button 0.6 s and release** (judged on the events' own timestamps, so a slow frame cannot turn a tap into a hold;
  the tap's mute toggle is undone on a hold). The CONTROLS screen lists V / SOUND HOLD with the current state.
- Rules, timing, scoring and inputs are unchanged.
- Hooks: `VORTEX.voice()` -> {on, ok, name, said, dropped, log, speaking}; `VORTEX.voiceToggle()`.
- Test: tests/vortex-voice.test.js (stubbed speechSynthesis for desktop keyboard/mouse/gamepad and iPhone 14 touch, plus
  one run with the browser's real speechSynthesis): default ON, iOS unlock blank, voice choice (never a non-English
  voice), level / recharge / power-up / game-over lines, no pile-up, mute silences, V / R3 / hold toggles, tap still
  mutes, no console errors.

## Day 26 (2026-11-22): RIM SHOT
- Why: the Nov 21 bot run (pulsar dodging on) lost lives to rim GRABS most often (12 of 44: grabs 12, fuseballs 11, shots
  11, zaps 7, spikes 3), and grabs were #1 or #2 in most runs since day 10. The grab already has four telegraphs (chevrons,
  burning rim countdown, wup-wup + 'bwaah' cues, haptics). But the counter-play they teach, shooting the grabber in the
  short window after it settles in your lane, paid the same 150 as a mid-tube kill, so nothing marked that window as the skill.
- What: YOUR shot killing a grabber (flipper, pulsar, phaser, warden, climbing layer) that has settled on the rim in YOUR
  lane is a **RIM SHOT**: +250 on top of the kill. Inside the last 60 % of the grab countdown (k = landT / grabDelay >= 0.4,
  when the rim already flashes white) it is a **CLUTCH RIM SHOT**: +500. Each one gets:
  - a snare-style rim crack ('rimshot' / 'rimclutch'), and the clutch one adds a rising sting, rumble and a small shake
  - an orange/white ring burst and a 0.35 s flash on the rim segment
  - a 'RIM SHOT!  +250' or 'CLUTCH RIM SHOT!  +500' pop. The announcer says "Clutch!" on clutch shots.
  - On the first one in a game, a one-time tip: 'RIM SHOT! HIT GRABBERS THE MOMENT THEY LAND'
  - a RIM SHOTS line in the RUN REPORT
  Superzapper and AI DROID kills earn no bonus, and neither does a grabber in another lane. Rules, timing, grab delay and
  inputs are unchanged.
- Hooks: `VORTEX.rimShot()` -> {n, clutch, pts, lastK, flash, ...}.
- Test: tests/vortex-rimshot.test.js covers keyboard, mouse and gamepad A on desktop 1280x800, and touch FIRE on iPhone 14
  portrait and landscape. It checks early and clutch payouts, pops, the tip, the rim flash, no bonus for mid-tube /
  superzapper / other-lane kills, that an unshot grabber still grabs, the run report line, and no console errors.

## Day 27 (2026-11-23): ONE HOP, THEN DROP (arcade fuseball rule)
- Why: the Nov 23 bot run from level 1 (8 games, pulsar dodging + break-free on) lost 14 of 44 lives to fuseballs, the #1
  cause again (shots 10, zaps 8, grabs 6, spikes 5, spark 1). 6 of those were rim CHASES: here a rim fuseball hopped rail
  to rail after the claw for its whole 3-5 s rim stay, at any point in a level. The 1981 coin-op does not do that: per
  Eric Clayberg's Tempest tips (vectorlist, 2000), fuseballs "only cross one space at a time before dropping back down
  (until the end of the round when they start chasing you)".
- What: outside the end-of-round hunt, a rim fuseball makes `FUSE_HOP.hops` (1) hop along the rim toward the claw,
  lingers `FUSE_HOP.linger` (0.3 s), then drops back into the tube, where the mid-jump lock-on window can kill it again.
  `fuseHunt()` = the spawn pool is empty and only fuseballs are left: then rim fuseballs hunt as before, and the first
  time it starts in a level a one-time 'LAST FUSEBALLS HUNT YOU!  KEEP MOVING' callout plays with the fusewarn chirp. A
  fuseball already lingering when the hunt starts stays up and hunts. Landing (arrival), rim-contact and mid-hop kills,
  warnings, scoring and inputs are unchanged.
- Hooks: `VORTEX.fuseHop()` -> {hops, linger, drops, hunts, told, hunting}.
- Test: tests/vortex-fusehop.test.js (desktop 1280x800 keyboard; iPhone 14 portrait + landscape touch SPIN knob): one hop
  then drop mid-round, standing beside it survives, the end-of-round hunt still chases and kills a claw standing still,
  one callout, steering away with real input survives, no console errors.
- Shipped 2026-11-24 (the Nov 23 run tested it but never committed it). Re-tested: vortex-fusehop ALL PASSED (desktop
  keyboard, iPhone 14 portrait + landscape touch); fuselock, killcam, rimshot, runreport, tips, fusewarn pass.
  vortex-fuseland had two test flakes, also seen on the pre-fusehop base on Nov 23: a random mid-tube reversal or jump
  inside a step re-armed the landing cue or left the fuseball off the rim. The test now holds `mdir` and stubs
  `Math.random` for those steps. It passed twice in a row.
- Bot (8 games from L1, PD=1, BF=1, same seeds as Nov 23): lives lost by tip were fuse 12, zap 8, spike 7, capture 6,
  shot 5 (38 in total), against fuse 14 of 44 before the change on Nov 23. The rim-chase part fell to 4 (it was 6). That is
  a small sample, and the bot never steers around fuseballs on purpose, so the honest read is "no worse, likely a little
  better". The change is mainly arcade-faithful: the 1981 rule is one hop, then drop.

## Day 29 (2026-11-25): CLEAN TUBE
- Why: the Nov 24 log blamed rising spike deaths (7 of 38). Today the eval bot was taught to follow the existing warp
  spike guide (steer to a green lane, 90% sharp / 60% average). With that, spike deaths were **0 of 43** (8 games from L1),
  so the rise was a bot artifact: the guide works. The real gap was different. Spikes are the one threat the player builds
  up all level, but shooting one paid 1 point, so the classic counter-play (cut the spikes down while enemies are still
  alive) had no reward.
- What: on a level where spikes were laid (spiker, or `setSpike`), warping out with EVERY spike cut to the root pays
  **CLEAN TUBE** = 250 + 150 x level (max 3000): bright arpeggio (`cleantube`), rim flash, 'CLEAN TUBE! +N', announcer
  'Clean tube!', haptic, MoodSticker 'big'. A lane cut to the root snaps (`spikecut`, burst at the rim). The level still
  ends the instant the last enemy dies, so it is a choice: leave a straggler alive and sweep, or take the kill and dodge in
  the warp. With the pool empty and <= 3 enemies left, leftover spike tips pulse white-hot and pops count down 'SPIKES LEFT: N'
  / 'TUBE CLEAN! NOW FINISH THEM'. First time per game: 'CUT EVERY SPIKE BEFORE THE LAST KILL' + 'CLEAN TUBE BONUS +N'.
  RUN REPORT lists CLEAN TUBES. Spikes left = no bonus and the usual AVOID SPIKES. Rules otherwise unchanged.
- Tuning: a first draft paid 500 + 250 x level (max 5000); the always-firing bot earned ~10k/game from it (~12% of score,
  extra lives), so it was cut to 250 + 150 x level. Bot warp-start spikes (base, 99 warps): 47 had spikes, median 1 lane,
  median total length 0.33 (about 6 shots), max 1.48.
- Hooks: `VORTEX.cleanTube()` -> {laid, cuts, n, pts, hint, hintShown, last, next, left}; `setSpike` now marks spikes laid.
- Test: tests/vortex-cleantube.test.js (desktop keyboard / mouse / gamepad, iPhone 14 + landscape touch FIRE: hint, cut by
  real input, pops, bonus amount, no AVOID SPIKES, spike-left / none-laid negatives, real spiker, run report, no console errors).

## Day 30 (2026-11-26): FUSE CHAIN
- Why: fuseballs stayed the #1 way the eval bot lost lives (Nov 25: 15 of 46; today's baseline: 20 of 52, ahead of zaps 13,
  captures 10, shots 9). Every fuseball feature so far (rim sparks, landing flare, lock-on brackets, one hop then drop)
  teaches only "get away". The one counter-play, shooting it in the short mid-hop window, paid 250-750 like any kill.
- What: a fuseball YOUR shot kills mid-hop in the tube DETONATES. Everything within `CHAIN.reach` (1.6 rails: the lane it
  was crossing and one each side) and `CHAIN.dz` (0.18) depth dies too (tankers still split), and enemy shots in the
  blast are cleared. A fuseball caught in the blast detonates in turn (cascade, at most `CHAIN.maxGen` 4 deep). Each extra
  kill pays its usual points plus `CHAIN.pts` (200) x its place in the chain (x1, x2, ... capped at x5). So the fuseball
  becomes a bomb to time: let it hop next to a pack, then hit it.
- Unchanged: rim fuseballs stay invulnerable and are never caught in a blast (arcade rule). Superzapper and AI DROID kills
  never detonate. Rim-shot / short-circuit bonuses need a direct shot, so chain kills do not earn them.
- Feel: a white/magenta shock ring along the rails at the blast depth (grows in 0.12 s, jittered, fades over 0.55 s), a
  flash, shards, lightning to every victim, a shake that scales with the chain. Audio: `fuseboom` (lone pop: thump + crackle)
  or `fusechain` (deep blast, electric tear, rising chord), with haptics. Pop 'FUSE CHAIN xN!  +P', announcer 'Chain
  reaction!' ('... Excellent!' at 3+), MoodSticker 'big', a one-time tip, and a RUN REPORT line 'FUSE CHAINS N'.
- Hooks: `VORTEX.fuseChain()` -> {reach, dz, per, rings, n, kills, best, pts, roots, shots, tip, last:{n, pts, gens, L}};
  `VORTEX.grabStats()` -> {flip, settle} (eval: grabs made mid-flip vs. after settling in your lane).
- Test: tests/vortex-fusechain.test.js (desktop 1280x800 keyboard / mouse / gamepad A; iPhone 14 portrait + landscape
  touch FIRE): blast takes both neighbours, a flipper 3 lanes round and one deeper survive, exact payout (+1400), pop, tip,
  enemy shot cleared, cascade, rim fuseball never caught, superzapper kill never detonates, run report, no console errors.

## Day 31 (2026-11-27): CHAIN SIGHT
- Why: FUSE CHAIN (Day 30) turned a fuseball in the tube into a bomb, but the only on-screen sign was a one-time text hint,
  and the shootable mid-hop window is ~0.26 s (in-tube hop 0.32 s x 80 %), too short to spot a crowd and line up after it
  opens. In today's bot run (8 games from L1, bot not aiming for chains) 73 fuseballs were shot but only 14 of those
  shots caught anything (16 kills).
- What: every fuseball in the tube (not on the rim, fully spawned, z >= 0.04) that has enemies inside its blast (the
  same `chainVictims()` rule `fuseChain()` uses: `CHAIN.reach` rails, `CHAIN.dz` depth) draws a BOMB SIGHT: a dashed,
  crawling magenta arc along the rails at its depth covering the blast width, and a magenta diamond on each enemy that
  would go up with it. When it opens for a shot (mid-hop) the arc goes solid and white-hot, the diamonds brighten and
  'xN' is drawn beside it. You can read the board early, slide under it, and fire when it hops.
- Pure drawing: no rule, timing, score or AI change. Input-agnostic (keyboard, mouse, touch, gamepad).
- Hooks: `VORTEX.chainSight()` -> {frames, open, best, drawn, now:[{id, open, n, victims[]}]} (`now` is computed live);
  `VORTEX.renderFrames()` (real rendered frames, so tests can wait on frames, not wall-clock sleeps).
- Test: tests/vortex-chainsight.test.js (desktop keyboard / mouse / gamepad, iPhone 14 portrait + landscape touch FIRE):
  dashed sight on a resting fuseball lists its neighbour and is drawn, magenta pixels appear with a neighbour and not without,
  nothing once out of range, never for rim fuseballs, open sight xN=2 lists exactly the two neighbours and the real shot
  then kills exactly those (the far and the deeper flipper survive), no console errors.

## Day 32 (2026-11-28): ONLINE VS (true online head-to-head)
- Shipped 2026-11-30: built by the Nov 28/29 runs, which never pushed. Re-tested today; vortex-vs ALL PASSED (40). The
  test now plays the last life only and waits for the pause menu / game-over hand-off instead of fixed sleeps, because
  headless frames at load 15-25 out-waited the old loops. No game code changed from the Nov 29 version.
- Why: VORTEX was single-player only, and the arcade's rule for two-player modes is a real-time online contest from two
  places where neither player sees the other's play field. Every recent day polished the solo game (fuse chains, chain
  sight, clean tube); none of it mattered to a second player.
- What: the attract screen has TWO-PLAYER GAME (ONLINE) and JOIN TWO-PLAYER GAME IN PROGRESS (DOM buttons: mouse, touch;
  keys 2 / J; pad LB / Y). Player 1 hosts and waits; player 2 joins from anywhere with no code (slot scan; a 5-letter
  backup code also works). `net.js` is the Star Invaders / Astro Shatter PeerJS matchmaker in its own namespace
  `behram-vtx-v1-*`; `peerjs.min.js` is vendored. After a 3 s wall-clock countdown (both start together even if one
  device renders slowly) both fly their OWN tube from the host's last RATE YOURSELF start. Only `go`, `st` (score,
  level, lives, phase, 4/s), `surge`, `over` and `again` cross the wire; no tube data ever does.
- SURGE: a PACK CLEAR (+1), FUSE CHAIN (+1 per enemy caught, max 3), CLEAN TUBE (+2), SHORT-CIRCUIT (+1) or a level
  cleared without losing a life (+1) earns surge. Earned surge first CANCELS surge that is coming at you ('COUNTERED N!'),
  the rest is sent ('SURGE SENT xN'). Incoming surge is telegraphed for `DUEL.warn` (3.2 s of game time): klaxon, 'SURGE
  INCOMING xN!', a 'SURGE xN IN 2' countdown and the far rim flickering red, then the flippers climb out of the far end
  (at most `DUEL.live` 3 at once, the rest go to the front of the spawn queue) wearing a red diamond. They must be killed
  to finish the level. So the solo-game skills are the weapons, and timing matters: a pack clear while surge is inbound
  is a shield. HUD: 'RIVAL <score> L<level>' + their lives as small pink claws (and WARP / OUT), nothing else.
- Flow: no initials or continues in a duel. Game over -> 'RIVAL STILL PLAYING' (their live readout) -> result (higher
  score wins; table of score / level; surge sent / countered / taken) -> REMATCH (both must press) or MENU. Pause offers
  RESUME / LEAVE MATCH (the rival keeps playing). A dropped link shows 'RIVAL DISCONNECTED: PLAY ON' and the result says
  the rival left. Sounds: vsgo, vssend, vswarn, vsland, vscounter, vswin, vslose (+ haptics).
- Hooks: `VORTEX.duel()`, `duelHost/duelJoin/duelJoinCode/duelQuit`, `duelAct(label)`, `duelEarn(n)`, `duelConst`,
  `surgeIds()`, `setPaused(v)`.
- Test: tests/vortex-vs.test.js (fake PeerJS + Node broker, 40 ms link): host on desktop (mouse click host, keyboard,
  gamepad A), guest on iPhone 14 (touch taps), plus keyboard J -> no game -> typed backup code and pad LB hosting.
  Countdown, independent tubes, rival readout, a real FUSE CHAIN (Space) sending SURGE x2, warning then 2 surge flippers
  in the guest's tube, counter math (3 in, earn 2 -> 1 left, earn 2 -> 0 left + 1 sent), privacy of every message,
  pause menu, game over -> wait -> consistent result + scores, rematch, disconnect, MENU, no console errors.
- Not tested: two real devices over the real PeerJS cloud server (same matchmaker as Star Invaders, which is live).
- 2026-12-01 (shipped): re-tested; vortex-vs ALL PASSED (41 at load ~6; two earlier runs at load 10-20 failed the surge
  steps because the guest's frames crawled, e.g. the 3.2 s warning took > 30 s of wall time). Added: earned surge after
  the rival has LEFT is no longer counted or announced as 'SURGE SENT' (it was counted and shown although nothing could
  be sent); test asserts it. `net.js` PeerJS debug level can be raised with `window.__netDebug = 3`.
  `tests/vortex-vs-real.test.js` is an opt-in smoke over the REAL PeerJS server (host waits on a slot, guest slot-scans,
  surge crosses). On the box it reaches the server (host registers slot 1, the guest gets the host's ANSWER) but the
  data channel never opens: headless Chrome on the box gathers zero ICE candidates even for a loopback pair
  (environment, not game code). Run it on a normal machine/network to verify the real path.
- 2026-12-02 (actually pushed this time: the Nov 28, 29, 30 and Dec 1 runs all wrote "shipped" here but none of them
  pushed). Re-tested: vortex-vs ALL PASSED (41) twice. New fix found today: tests/vortex-touch failed on the VS build
  ("tap on title -> RATE YOURSELF" stayed on attract on a 750x340 landscape iPhone) because the #vsbtns column sat
  over the middle of the title and its container swallowed the tap. Now only the two buttons take input
  (`pointer-events:none` on the container, stopPropagation on the buttons only) and short landscape phones get one row
  above BACK TO ARCADE, clear of the controls list. vortex-touch ALL PASSED (4 devices + landing); cleantube,
  fusechain, modebtn, msgband, runreport, tips pass. vortex-v4 failed one warden-shield step locally and passed on live
  base, so it is timing (load from parallel suites), not the VS code.

## Day 37 (2026-12-03): PIVOT TELL (rim flip-grabs you can answer)
- Why: today's bot eval (8 games from L1, sharp + average, PD/BF/WS/CH on) died 50 times; **rim grabs were #1 (21)**, and
  52 of the 59 grab events were FLIP grabs: a rim flipper sitting next to the claw flips over the shared rail and grabs
  half-way through the flip, while the claw sits on the edge facing it. That path ignored the Day 11 `grabDelay` floor.
  From ~L10 the rim pause plus half a flip left 0.15 s (L13) down to 0.065 s (L20+) between the adjacency warning and the
  grab, so the orange chevrons and the 'wup-wup' could be seen but not answered.
- What: a rim grabber must sit in the lane next to the claw for `RIM_TELL.wind` = 0.24 s before it may flip INTO the
  claw's lane, and that one flip takes at least `RIM_TELL.flip` = 0.16 s (grab at its half-way point, so ~0.32 s total).
  The timer resets whenever it or the claw moves away, so stepping next to a parked flipper is not an instant grab either.
  While it winds up, the pivot rail it will swing over charges up from the rim (orange -> amber -> white-hot), next to
  the existing chevrons. Answers: slide off the facing edge (it lands in your lane and the 0.18 s settle window lets you
  rim-shoot it), step away, JUMP, or ZAP / break free. Other rim hops, climb speed, grab delay and scoring are unchanged.
- Bot (same seeds, same flags), before -> after: grabs 21 -> 9 of 50 -> 49 deaths; flip-grab events 52 -> 11; the other
  causes absorbed the difference (shot 7 -> 14, zap 9 -> 13, fuse 13 -> 13), max level 14-17 -> 13-18, score avg
  103k -> 99k. So the game is not easier overall; the unanswerable deaths moved to ones with a readable tell.
- Hooks: `VORTEX.rimTell()` -> {wind, flip, waits, flips, frames, adj:[{id, lane, adjT}]}.
- Test: tests/vortex-pivottell.test.js (desktop 1440x900, iPhone 14, iPhone 14 landscape): 0.15 s next to the claw at
  L13 it is still winding up (old rule had grabbed by ~0.15 s), the pivot charge is drawn, standing still is still a grab
  (at ~0.32 s), a flipper 3 lanes away hops at the normal pace, and on desktop a REAL → tap slides off the edge, the
  flipper lands without grabbing and a REAL Space rim-shot kills it. grabwarn, grabimminent, rimshot, breakfree, jump
  pass. killcam fails its pulsar-zap step (an enemy shot kills first) on today's base build as well, so that is an
  existing flake, not this change.

## Day 38 (2026-12-04): PULSE FAIRNESS (no zap without a tell)
- Why: today's bot eval (8 games from L1, sharp + average, PD/BF/WS/CH on) had **zaps as the #1 killer (16 of 54)**. A
  new hook, `VORTEX.zapKill()`, sorted them on a second run (13 zaps): 5 `warned` (a pulsar charged in the claw's lane
  with the zapcharge whine + rim bar + STEP ASIDE, and the claw stayed), 6 `walked` (the claw died the very frame it slid
  THROUGH a live lane on its way somewhere else) and 3 `landed` (a pulsar finished a flip into the claw's lane while its
  pulse was already live: instant death, no cue at all). Only the first kind can be answered.
- What: (1) a pulsar that lands mid-pulse comes in COLD: its lane is drawn dim and is harmless until that pulse ends, so it
  has to charge in your lane (with every Day 20 cue) before it can kill. (2) The claw may cross a live lane: it dies only
  after `ZAP_DWELL` = 0.1 s inside it, so a deliberate stop in a live lane still dies. Sitting in a charged lane is exactly
  as lethal as before. Pulse period, charge share and everything else are unchanged.
- Bot, before -> after (same seeds and flags; two unchanged-code runs gave 54 and 48 deaths, so expect about +/-6 noise):
  zap deaths 16 / 13 -> 7; `landed` 3 -> 0, `walked` 6 -> 3, `warned` 5 -> 5; total deaths 54 / 48 -> 52 (fuse 15 / 17 -> 23,
  shot 13 / 10 -> 13, capture 10 / 7 -> 9); max level 12-17 -> 13-18; score avg 108k / 103k -> 102k. Not easier overall:
  the deaths moved to threats with a readable tell (fuseballs are now #1 and are the next thing to look at).
- Hooks: `VORTEX.zapKill()` -> {warned, walked, landed, rim} (real zap deaths only), `VORTEX.zapSpare()` -> {dwell, cold, crossed}.
- Test: tests/vortex-pulsefair.test.js (desktop 1440x900, iPhone 14, iPhone 14 landscape; L9 / L20 / L40): a pulsar landing
  mid-pulse is cold for that pulse, then cues and kills on the next one; sliding through a live lane in 4 frames survives;
  stopping in it dies within 0.2 s; sitting in a charged lane still dies. zapcharge, shortcircuit, pivottell, grabwarn,
  rimshot, fusewarn, jump and vs pass.

## Day 42 (2026-12-08): FUSEBALL HOP TELL (no hop onto the claw without a coil)
- Why: Dec 7's same-seed bot had fuseballs as the #1 killer (27 of 53), 13 of them rim CHASES and 7 of those 'hopon': a rim
  fuseball one rail off the claw's edge hopped straight onto it after only the rim pause (0.3 s at L1, 0.12 s from L23),
  so the hop itself was the first and only tell.
- What: a rim hop that would LAND ON one of the claw's rails first coils for `FUSE_HOP_TELL.wind` = 0.26 s: a cyan arc
  charges (cyan -> white-hot) from the fuseball to a pulsing landing ring on the target rail, with a rising 'fusehop' boing
  panned to that side (stereo threat radar). Step one lane away and the coil is cancelled; it re-coils if you come back.
  Hops elsewhere, ONE HOP THEN DROP, the end-of-round hunt (it coils before each hop onto you) and the kill on landing
  are unchanged.
- Bot (same seeds/flags, 8 games from L1): base 51 deaths (fuse 24: arrive 15, chase 9 [hopon 4, walkin 5]) -> two runs
  after: 46 (fuse 18) and 49 (fuse 23: arrive 18, chase 11 [hopon 2, both coiled, walkin 9]). The bot does not react to
  the coil specifically, so this is a readability change; totals are within the usual +/-6 noise. New diagnostic:
  `VORTEX.fuseChase()` now also splits hopon into hopCoiled / hopUncoiled.
- Hooks: `VORTEX.fuseHopTell()` -> {wind, waits, hops, frames, coiling:[{id, rail, to, w}]}.
- Test: tests/vortex-hoptell.test.js (desktop 1440x900, iPhone 14, iPhone 14 landscape): coils >= 0.26 s before hopping onto
  the claw's rail, arc drawn + cued once, standing still still dies (0.70 s), stepping away mid-coil survives and cancels
  it, a hop landing off the claw's rails is not delayed. threatpan, fusetell, fusewarn, fuseland, grabwarn, grabimminent,
  zapcharge, pulsefair, fuselock, jump, rimshot, vs and touch pass.

## Day 43 (2026-12-09): ZAP RECHARGE (skill shots win back the Superzapper)
- Why: weeks of fairness work (pivot / pulse / hop tells) made almost every death answerable; what the game still lacked was
  a strategic resource loop. The Superzapper was the one resource no skill could earn back, so once both zaps were spent a
  rim grab was simply fatal (captures were the #2 bot killer today, 14 of 50 on the base build), and the skill shots the
  game already pays points for (RIM SHOT, CLUTCH RIM SHOT, SHORT-CIRCUIT, FUSE CHAIN victims) changed nothing tactically.
- What: each of those charges a ZAP RECHARGE meter (`ZRC`: rim 1, clutch 2, short-circuit 1, each chain victim 1; full at
  4). A full meter gives back the SMALL zap, at most once per level, the moment both zaps are spent: at once if it is already
  full ('RECHARGE READY' is banked), or as soon as you fill it. The big tube-clearing zap is never refunded. The meter carries
  over between levels and lives and resets on a new game. Break-free counts as spending a zap, so a full meter can buy a
  second break-free in a level. Superzapper, AI DROID and plain mid-tube kills do not charge it.
- Feel: 4 cyan segments under the ZAP pips (pulse white when full), a rising charge sweep + 3-note ping (`zaprecharge`) with a
  pad/phone rumble, a cyan ring racing down the rim, 'ZAPPER RECHARGED!' + announcer, MoodSticker 'big', a one-time tip
  'SKILL SHOTS RECHARGE YOUR ZAPPER', a RUN REPORT line 'ZAPS RECHARGED N'. The touch ZAP button glows while the meter is full.
- Hooks: `VORTEX.zapRecharge()` -> {need, perLevel, meter, refills, levelRefills, banked, gains:{rim, clutch, short, chain}, zapUses};
  `VORTEX.zrcGain(n, why)` (test helper).
- Bot (8 games from L1, same seeds/flags; the bot never aims for rim shots): refills 6 in 8 games (0-2 per game), so it is
  rare, not a free life. Deaths 50 -> 45 (captures 14 -> 8, fuse 19 -> 27; usual noise is about +/-6), break-frees used 8.
- Test: tests/vortex-zaprecharge.test.js (desktop 1280x800 keyboard / mouse / gamepad A + Enter / right-click zap; iPhone 14
  portrait + landscape touch FIRE + ZAP button): meter fills per real rim shot, banks and shows RECHARGE READY + tip, big zap
  never refunded, small zap refunded once, clutch = 2, no second refill in a level, carries into the next level, break-free
  then recharge, mid-tube / superzapper kills don't charge, run report line, touch button glow, no console errors.

## Day 44 (2026-12-10): THREAT-REACTIVE MUSIC
- Why: the level soundtrack played the same whether the tube was empty or two flippers sat beside the claw with a shot
  closing in. Tempest 2000's music is part of the tension. VORTEX already has many single-threat cues (chirps, streaks,
  rumble), but nothing told you how much danger was on the rim overall.
- What: `musicHeat()` (read-only, never changes play) scores the danger 0..1 each frame: a rim enemy within 2 lanes of the
  claw 0.34 (farther 0.16), an enemy in the last 30 % of the tube 0.22 if within 1 lane (else 0.08), fading with distance,
  an enemy shot inside SHOT_WARN_Z in the claw's lane 0.18, last life 0.1. `Music.heat` follows it with a fast attack
  (0.18 s) and a slow release (1.1 s). Heat opens the music low-pass from 7 kHz (calm, same sound as before) to 13 kHz,
  fades in a DRIVE layer above 0.25 (16th-note muted saw bass on the chord root + off-beat hats) and, above 0.65, a DANGER
  stab on each bar (detuned tritone square chord + filtered noise). Off the play state (warp, dying, pause) the heat is 0.
  Input does not matter (keyboard, mouse, touch and gamepad all play the same game), and M still mutes the music.
- Hooks: `VORTEX.music(dt?)` -> {heat, raw, peak, target, cut, drive, stabs, timer, cur}; passing dt steps the smoothing.
- Test: tests/vortex-threatmusic.test.js (desktop with keyboard and with mouse audio unlock, iPhone 14 portrait and
  landscape with touch unlock): calm at 7 kHz with an empty tube, near > far rim threat, 2 rim enemies + a shot = danger,
  fast swell, filter opens in the live loop, drive notes + danger stab scheduled, enemies untouched, slow release, calm
  again, no console errors.

## Day 45-46 (2026-12-11, shipped 2026-12-12): FUSE NOTCH (no more overshooting into a rim fuseball)
- Why: Dec 10 same-seed bot: fuseballs were the #1 killer (24 of 51 deaths) and 13 of those were the claw WALKING INTO a
  fuseball already on the rim (chase 'walkin' 9 + 4 arrivals where the claw stepped onto the landing rail with 0 s of its
  own tell). A rim fuseball kills on both lanes beside its rail, so stepping into one is never a play, only an overshoot
  (spinner / knob / mouse swing, a held key, a dodge in the wrong direction).
- What: `fuseNotchMove()` (in `handleMove`, after the mine-wall constraint) is a soft detent on the rim: the claw stops at
  the rail in front of a lane that shares a rail with a live rim fuseball (settled or landing; not mid-hop), with a dull
  wooden 'notch' tock (panned toward the fuseball), a short rumble/vibrate ('notch' haptic) and a red X + rail flash on the
  fuseball's rail. Keep pushing that way for FUSE_NOTCH = 0.22 s (key/d-pad held, stick held, mouse/finger still moving)
  and it lets you through, so nothing is a wall and a deliberate move still kills. Never held: leaving a lethal lane (always
  free), an airborne claw (JUMP over), anything outside play. Mine walls unchanged. `?notch=0` turns it off (A/B).
  Works the same for keyboard, mouse, touch drag/knob and gamepad because it acts on the shared aim -> pos path.
- Hooks: `VORTEX.fuseNotch()` -> {on, hold, holds, through, t, flash, rail}; `VORTEX.aimTo(c)` (the mouse/touch aim path).
- Bot A/B (8 games from L1, same seeds, PD/BF/WS/CH/LD, `?notch=0` vs on): walk-in fuse deaths 10+4 -> 2+1, fuse deaths
  26 -> 22, but total deaths 53 -> 53 (shots 15 -> 17, sandwiched arrivals 1 -> 9: the bot's random +/-2 dodge now stops
  in front of the other fuseball instead of walking into it). Max level 13-17 -> 12-18, score avg 113k -> 113k. Not easier
  by the numbers; it removes the overshoot death, which a human on a spinner/knob suffers more than the bot.
- Test: tests/vortex-fusenotch.test.js (desktop real keyboard, iPhone 14 portrait + landscape, desktop `?notch=0`): taps
  stop at the rail and live, a 0.22 s hold goes through and dies, an aim flick stops and stays, a moving pointer goes
  through, escaping is never held, JUMP is never held, ?notch=0 walks in as before, no console errors.

## Day 46 (2026-12-12): FLIP CLASH (no blind flip-grab when you slide into a flip)
- Why: today's eval bot (smart autofire + manual rim shots, dodges rim fuseballs and coiled hops, centres and holds while a
  PIVOT TELL wind-up is on; 12-16 games from L1, reaches L15-23) still lost ~40-45 % of its lives to rim FLIP-grabs. A
  flip-grab fires when a rim flipper swings past vertical over the rail the claw sits on. The PIVOT TELL (Day 37) only
  covers flips that START into the claw's lane; a rim hunter flipping toward an EMPTY lane (the claw 2+ lanes away) gave no
  tell, and if the claw then slid into that landing lane on the facing edge it was grabbed 0.05-0.11 s later, unanswerable.
- What: `startFlip` records `flipAtClaw` (was the landing lane the claw's lane when the flip began). A flip-grab now needs
  `flipAtClaw`; otherwise the claw and the flipper CLASH: `flipClash()` plays a metallic 'flipbump' clank (panned with the
  stereo radar, 'flipbump' rumble/vibrate) and a small shake, the flipper lands in the claw's lane, and the usual settle
  window (LP.grabDelay) applies: RIM SHOT it or step away; left alone it still settle-grabs. Told flips into the claw's
  lane, settle grabs, scoring and everything else are unchanged. `?clash=0` restores the old rule (A/B).
- Hooks: `VORTEX.flipClash()` -> {on, clashes, survived (clashed flippers you then killed)}.
- Bot A/B (16 games, same bot, unseeded so noisy): clashes 26 (each one was a blind flip-grab before); flip-grabs 57 -> 46;
  avg score 157k -> 155k, max level 3-24 -> 11-22, total deaths 149 -> 142 (the bot rarely shoots a clashed flipper:
  1 of 26, it is still mid-slide). Not easier by the numbers; it removes an untelegraphed death.
- Test: tests/vortex-flipclash.test.js (desktop keyboard Space + gamepad A rim shot, iPhone 14 portrait/landscape touch
  FIRE, desktop ?clash=0): clash instead of grab, clank cue, flipper lands in the claw's lane, rim shot kills it, left alone
  it settle-grabs, a told flip into the claw's lane still flip-grabs, ?clash=0 grabs as before, no console errors.
- Also tried and rejected today: AUTO RESERVE (smart autofire stops 2 heat short of overheating): settle grabs while
  overheated 5-6 -> 0, but fuseball deaths rose (fewer open fuseballs shot) and total deaths 103-118 -> 116-133. Not shipped.

## Day 47 (2026-12-13): LIVING WEB (the tube pulses with the music and the danger)
- Why: in play the tube was a static wireframe (see the Dec 13 desktop/iPhone screenshots); the Day 44 threat-reactive
  music had no picture, so a muted player (Tesla browser, phone on silent) got none of that swell. Owner preference:
  high-end graphics + audio that work together.
- What: `drawWebPulse()` (after `drawWeb`): on every quarter-note beat a faint cross-section ring of the web leaves the rim
  and sinks down the tube over 2 beats (eased), the bar's downbeat ring brighter/thicker. The segment across the claw's
  lane is drawn in the lane colour (a lit runway). Brightness and colour follow `Music.heat` (same score as the music):
  calm = dim web colour, heat > 0.35 blends to hot red, full red at 0.85. Beat clock = the scheduled Web Audio track
  (`Music.step/nextT/s16`) while music plays, else a visual clock at the level's bpm. Only in play/zoom, not paused.
  Purely visual, never changes play. `?pulse=0` or prefers-reduced-motion turns it off.
- Hook: `VORTEX.webPulse()` -> {on, heat, frames, rings, beat, beats, src ('music'|'clock'), hot}.
- Cost: render time unchanged within noise (iPhone 14 headless, 20 frames: 0.6 ms on vs 0.5-0.8 ms off).
- Test: tests/vortex-webpulse.test.js (desktop keyboard + mouse unlock, iPhone 14 portrait/landscape touch unlock,
  ?pulse=0, reduced motion): rings drawn, beat clock advances and follows the music track, rim threats run the rings hot
  and they cool back, enemies identical before/after drawing, no rings while paused, off switches work, no console errors.

## Day 48 (2026-12-14): RIGHT-STICK POINT AIM (the gamepad gets a Tempest knob)
- Why: Tempest is a knob game. Mouse and touch already aim absolutely (point at the rim), but a gamepad only had the left
  stick as a velocity spin (speed by deflection), so crossing a 16-lane tube to a threat meant holding and overshooting,
  and the right stick did nothing. Owner preference: every input type plays the game well.
- What: `rightStickAim()` (in `handleMove`, before the left-stick spin): the right stick (standard axes 2/3) is absolute.
  Closed webs: the claw goes to the rim lane in the direction the stick points (angle around the rim's on-screen centre,
  same `rimCoordAt` mapping as the mouse). Open webs: stick left/right = rim left/right end, straight up/down = middle.
  Only a firm push (>= `RS.on` 0.55) aims, and a stick springing back to centre is ignored (magnitude below its recent
  decaying peak `pad.rmPk`), so letting go never yanks the claw, even with an off-axis wobble on the way back. It feeds the
  same `aimTo -> constrainMove -> fuseNotchMove` path, so armed mine walls and the FUSE NOTCH apply unchanged. Menus ignore
  it (outside play/zoom/warp `pad.rm` is 0). The left stick, d-pad and buttons are unchanged. Controls card: 'PAD  L STICK
  SPIN, R POINT, A FIRE'.
- Hook: `VORTEX.rightStick()` -> {on, ax, rx, ry, rm, aims, frames, aim, pos, lane, closed, n}.
- Test: tests/vortex-rightstick.test.js (desktop 1280x800 + iPhone 14 landscape with a paired pad; fake standard pad,
  waits for the game's own rAF poll): attract ignores it, 4/4 pointed lanes on the 16-lane circle, release with a 35 deg
  wobble keeps the lane, 0.4 push does nothing, armed mine wall still blocks, left stick still spins, open web ends +
  middle, no console errors. fusenotch, tips, webpulse, vortex-touch, vortex-rim pass.
- Also: vortex-webpulse 'no rings while paused' read the ring count in one evaluate and paused in the next, so the live rAF
  loop could draw a ring in between (failed on the base build too today); it now reads the count after pausing (test only).

## Day 49 (2026-12-15): ZAP LOCK-ON (the second Superzapper is a real panic button)
- Why: the small 2nd zap killed one RANDOM live enemy (arcade rule). With 6-12 enemies up, saving it for an emergency
  almost never saved you: it usually vaporised something deep in the tube while the flipper on the rim beside the claw
  grabbed you. A resource you cannot plan around is not strategy.
- What: `zap2Pick()` ranks live enemies by `zap2Threat()`: rim enemies first (nearest the claw wins, 100 - 12 x lanes),
  then the claw's own lane by closeness to the rim (+8 for a pulsar), then neighbours about to flip in, then the rest by
  depth. A lightning bolt runs from the claw to the target; the first lock-on of a game shows 'ZAP LOCK-ON: CLOSEST THREAT
  DESTROYED'. Same rules otherwise (one per level, Superzapper recharge, ZAP RECHARGE, break-free unchanged).
  `?zap2=random` restores the arcade rule.
- Hook: `VORTEX.zap2()` -> {smart, n, told, last: {type, lane, z, d, threat, smart}}.
- Test: tests/vortex-zap2.test.js (desktop keyboard Enter, iPhone 14 portrait touch ZAP button, ?zap2=random).

## Day 50 (2026-12-16): ZAP SIGHT (see the panic button's target before you press it)
- Why: ZAP LOCK-ON (day 49) made the 2nd zap kill the most dangerous enemy, but nothing showed WHICH enemy that was, so the
  player still could not plan around it ("is it going to take the flipper on my left or the tanker coming up my lane?").
- What: `drawZapSight()` (after the enemies): while the last zap is in hand (zapUses 1), in play, and the zap2Pick target's
  `zap2Threat` is >= `ZSIGHT_MIN` 45 (a rim enemy within 4 lanes of the claw, anything in the claw's lane, or a neighbour
  low enough to flip in), a magenta diamond sight with inward ticks sits on exactly that enemy (gentle pulse; steady with
  prefers-reduced-motion). The first sight of a game says '◇ = LAST ZAP TARGET' once. Deep, far-off enemies get no sight,
  so it only appears when the zap would actually save you. Purely visual: same zap2Pick, no rule changes.
  `?zapsight=0` turns it off; `?zap2=random` (arcade rule, no fixed target) has none.
- Hook: `VORTEX.zapSight()` -> {on, min, frames, shows, told, target: {id, type, lane, z, threat}}.
- Test: tests/vortex-zapsight.test.js (desktop Enter key, iPhone 14 portrait + landscape touch ZAP button, ?zapsight=0,
  ?zap2=random): no sight while the big zap is unused or with only deep far enemies, claw-lane tanker marked, sight jumps
  to a rim flipper beside the claw, the real zap control destroys exactly the marked enemy, sight gone after, no console
  errors. vortex-zap2, vortex-webpulse, vortex-breakfree pass.

## Day 53 (2026-12-19): Live fuseball rail tracking in threat-reactive music & smart auto-fire
- `musicHeat()` now uses `zap2Dist(e)` (live `fuseRailDist`/`fuseJumpLane`) instead of stale spawn `e.lane`, so hopped rim fuseballs accurately drive the music filter, DRIVE layer and DANGER stabs.
- `laneHasTarget(l)` now excludes `fuseball` from the adjacent-lane "likely to flip in" branch, stopping smart auto-fire from wasting barrel heat into an empty lane on a climbing non-jumping fuseball's stale spawn `e.lane` while still shooting mid-jump fuseballs via `hittableLane(e)`.
- Hook: `VORTEX.laneHasTarget(l?)`. Tested in `tests/vortex-threatmusic.test.js` (desktop keyboard/mouse + iPhone 14 portrait/landscape).

## Day 55 (2026-12-21): power-up crystal from a fuseball kill rises in the lane of the kill
- Why: a fuseball's e.lane is the rail it spawned on and never follows its hops. maybeDropPup() used e.lane, so when a
  mid-jump fuseball kill dropped a power-up crystal, the crystal rose in the spawn lane, often far across the web from where
  the fuseball died (probe: spawned on rail 11, hopped to rail 9, crystal dropped in lane 11).
- What: fuseballs are only hittable mid-jump, in the lane they are crossing (fuseOpenLane), so the crystal now rises in that
  lane. Other enemies unchanged.
- Test: tests/vortex-fusepup.test.js (desktop 1280x800 keyboard, iPhone 14 portrait + landscape touch). Fails on the Dec 19
  build (crystal in the spawn lane), passes now. vortex-powerups, vortex-zapsight, vortex-threatmusic, vortex-fusechain pass.

## Day 59 (2026-12-30): PINCER BREAK
- Why: SWARM rewarded clearing a whole pack, but PINCER waves gave no bonus for attacking both linked sides early.
- What: linked PINCER pairs show magenta brackets and a dashed connection. Shoot both members yourself before either
  reaches the rim: +400, then +600, then +800 for consecutive breaks in one wave until one pincer is missed. The break pushes climbing flippers,
  pulsars, tankers, wardens and phasers back 0.12 and cancels their charging shots. Rim enemies stay on the rim.
  Superzapper, droid and chain kills do not count. Pairs containing a fuseball are not linked.
  ?pincerbreak=0 disables it. Test: tests/vortex-pincerbreak.test.js.

## Day 60 (2026-12-31): SPIRAL UNWIND
- Why: SWARM and PINCER rewarded coordinated kills; SPIRAL only told the player to pre-aim.
- What: SPIRAL enemies are linked into numbered triples (fuseballs and incoming duel surges are skipped). Before any
  member reaches the rim, shooting 1 -> 2 -> 3 clears enemy shots and their charges and cools the barrel.
  Shooting 3 -> 2 -> 1 removes mines and halves every spike. Starting at 2, breaking the order, or using the Superzapper,
  droid or a chain loses that triple's bonus. Bonus +500, +700, then +900 for consecutive triples.
  Uses normal aiming and firing, so keyboard, mouse, touch and gamepad all work. ?spiralchain=0 disables it.
- Test: tests/vortex-spiralchain.test.js (desktop keyboard/mouse/gamepad, iPhone 14 portrait and landscape touch/gamepad, disabled mode).
