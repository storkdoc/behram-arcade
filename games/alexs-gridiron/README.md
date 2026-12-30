# Alex's Gridiron

Original 3D football for the Behram Arcade. Static files only.

Open `games/alexs-gridiron/` through the arcade server:

```
python3 -m http.server 8080
```

## What is in this release

- Fourth & One opener: either sideline, any of the 22 players, three offensive plays, four defenses, audibles, control through the whistle.
- Alex's Film Room: grade from recorded events, movement path, retry from the same seed in another role.
- Full exhibition: quarters, kickoff, punts, field goals, extra points, downs, scoring, clock, overtime, box score.
- Player Lock, Position Lock, Team Control.
- Keyboard, mouse, gamepad, and touch.
- Online head-to-head over PeerJS (`behram-agrid-v1-`). Play calls stay private until the snap.

## Tests

```
node games/alexs-gridiron/tests/sim.test.js
NODE_PATH=<playwright-core> node games/alexs-gridiron/tests/smoke.test.cjs
NODE_PATH=<playwright-core> node games/alexs-gridiron/tests/mp.test.cjs
```

See `ROADMAP.md` for later league and career work.
