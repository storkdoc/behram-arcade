# CONGRESSIONAL OB GYN — Clinic Day — worker notes
(If resumed: read this file, ../NOTES.md and `git log -- games/dr-behrams-office games/congressional-obgyn` first.)
**Moved 2026-10-31:** now `games/dr-behrams-office/office/` inside the Dr. Behram's Office cabinet; `games/congressional-obgyn/` is a redirect stub. Paths below that say `games/congressional-obgyn` now mean this folder.

## Brief
Teaching game for Dr. Steven Behram's medical students, set in Congressional OB GYN (Fallsgrove Plaza 14995, Shady Grove Rd, Rockville MD).
Hallway hub with exam rooms -> encounter = vignette + 4-5 board-style MCQs with Dr. Behram coaching; scoring, streaks, levels,
mastery (spaced repetition), daily challenge, badges, local leaderboard. Instructor PIN (salted SHA-256 only) -> random 6-week student codes.

## Workflow (IMPORTANT — shared checkout)
- Develop in the clean worktree **/workspace/cob-wt** (branch cob-dev, created from origin/main). NOT in /workspace/arcade
  (other agents have uncommitted work there; an untracked copy of this folder there would break their `git pull`).
- Commit: `git add games/dr-behrams-office [games.js]` only; then `git pull --rebase origin main && git push origin HEAD:main`.
- Raw photos are NOT committed (students' photo never used anywhere). Only processed headshot: assets/behram.webp (cutout), assets/behram-face.jpg.
- Tooling: NODE_PATH=/workspace/tools/node_modules (playwright-core), chrome /usr/bin/google-chrome.

## Files
- js/bank.js — question bank (26 topics, 54 cases, 257 questions). Correct option is listed FIRST in source; shuffled at runtime.
- js/access.js — PIN hash + HMAC student codes (offline). tests/access.test.js
- js/core.js — scoring / levels / mastery / selection (pure). tests/core.test.js
- js/audio.js — WebAudio synth (+ calliope sting for the mural). js/art1-3.js — SVG art (building, hallway + clinic circus mural, exam room, patients).
- Hallway mural = the clinic's REAL circus painting (Dr. Behram sanctioned it, 2026-10-28): assets/mural.webp (720x1000, ~80 KB) is a
  perspective-corrected crop of just the painted canvas from his photo (no wall/people; the hallway photo with students is NEVER used).
  A.mural (art2.js) draws it in a gold frame with a picture light; overlays in 720x1000 image coords: sun face tilts (.mu-sun), hanging
  figure sways (.mu-hang, feathered mask), eyeball at the wheel hub follows the mouse / hallway view (A.muralAlive, main.js drawHall),
  lamp flicker (.mu-flicker/.mu-beam). Calliope sting (S.sfx.calliope) on hover/tap/scroll-into-centre, max once per 45 s.
  Exam-room wall print (art3.js) uses the same image.
- js/main.js — UI, screens, input (keys/mouse/touch/gamepad), particles.

## Access-code scheme
CONG-XXXX-XXXX, 32-symbol alphabet (no 0/1/I/O). 40 bits = 20-bit masked payload (issue day since 2026-01-01 [14b] + nonce [6b])
+ 20-bit truncated HMAC-SHA256. Valid while 0 <= today - issue <= 41 (America/New_York dates); expires on issue+42.
**Security caveat (honest):** the HMAC key is in client JS (lightly obfuscated) and the PIN hash is of a 4-digit PIN (10,000
possibilities, trivially brute-forced offline). Anyone with dev tools can bypass the gate or mint codes. Classroom honor lock only.
**Rotation 2026-10-30:** instructor PIN changed (new random PIN_SALT + PIN_HASH) and the HMAC key K rotated, because the old
PIN was recoverable from git history and the old key was public in the shipped JS. The HMAC key is independent of the PIN, so
rotating K is what invalidates every CONG code issued before this date (and saved instructor tokens); issue new codes.

## Content accuracy self-review (done 2026-10-28)
Sources: ACOG PBs/COs, CDC STI Treatment Guidelines 2021, ASCCP 2019 risk-based, USPSTF (cervical, breast 2024, CRC 2021, lung 2021,
folic acid, osteoporosis), CDC US MEC/US SPR 2024, ASRM, NAMS 2022/2023, ABM 2022 mastitis, Endocrine Society FHA, AUA OAB.
Deliberately avoided contested items: RhIG <12 wk change, BV partner treatment (2025 StepUp trial vs CDC), routine 3rd-tri syphilis
(state-dependent), septum resection, Makena (withdrawn). Fixed: pneumococcal distractor (now recommended at 50 since 2024) replaced.

## Gameplay facts
- Clinic day: 6 patients (3 at 8:30 AM, others check in at ~30/75/125 s, or earlier if nobody is waiting), 4 exam rooms, rooms cleaned 7 s after a visit.
  Waiting time counts at full speed in the hallway and ×0.35 during an encounter, and lowers patient hearts after 60 s.
- Daily Challenge: dailyPlan(day) seeded, 5 patients. Practice: one case from Topic Mastery (XP counts; no leaderboard).
- Saves: localStorage cob.v1 (progress), cob.access ({code} or {t: instructor token}), cob.mute, cob.music.
- Debug hook: window.COB.debug (day, enc, save, screen(), title(), summary()), used by tests and tools/thumb.mjs.

## Tests
The real instructor PIN is never written in the repo (not in tests or notes). Tests use a throwaway test PIN whose hash is
swapped into an in-memory copy of access.js (tests/testpin.js); set COB_PIN=<pin> to test the real one.
node tests/access.test.js · node tests/core.test.js · (serve repo root on :8090) NODE_PATH=/workspace/tools/node_modules node tests/page.test.js
page.test: wrong/expired code UI, expired screen on relaunch, wrong PIN, instructor PIN -> code + another, student code unlocks + rechecked on reload,
full 6-patient keyboard day -> summary/grade/XP/board/badges/mastery, iPhone touch encounters, no console errors. All pass (2026-10-28).
Thumbnail: node tools/thumb.mjs 8090

## Touch: tap rescue (2026-10-29)
main.js has a capture-phase 'tap rescue': if a touch/pen press starts and ends on the same button without moving and the
browser delivers no click within 300 ms, it clicks the element itself, and swallows a late real click on it. Reason: in mobile
Chrome a tap that lands ~100 ms after a re-render (Next -> new question, door -> room) produced pointerdown/up/touchend but no
click; that was the iPhone page-test timeout. Human-timed taps (300 ms after render, 90 ms press) did not miss even before.

## Status
- [x] bank (26 topics), access + tests, core + tests, audio, art (building, hallway, room, patients)
- [x] index.html / css / main.js UI; page tests pass desktop + iPhone; thumb.png; games.js entry
- [ ] (ideas) more cases per topic; real-device iOS check by the user

## Day 3 (2026-10-30): answer-length cue + Next above the fold
- The correct option was the longest in 74% of questions (often 3-5x longer than any distractor), a test-wiseness
  give-away. Rewrote distractors of the 47 worst questions to be plausible and similar in length, trimmed 37 wordy
  correct options (doses kept where they matter, e.g. PID regimen). Now: correct longest in 71.6% (strictly 69.3%),
  ratio > 1.3x in 101 questions (was 146), max ratio 2.5x (was 4.9x). More balancing is still worth doing.
- tests/bank-cues.test.js lints this (no correct answer > 2.5x the longest distractor; longest-share < 75%).
- iPhone: after answering, the Next/Finish button sat just below the panel's scroll edge (7 px visible on iPhone 14).
  `.enc-actions` is now sticky at the bottom of `.enc-panel` with a fade, so it is always fully on screen.

## Day 4 (2026-10-31): answer-length cue removed (Clinic Day + SUTURE SELF!)
- Players reported the correct answer was over-explained and almost always the longest option. Baseline (words):
  Clinic Day correct longest 56% (strictly 50%, chance 20%), shortest 6%, mean correct/distractor ratio 1.78, 97 of 257
  correct options >30% longer than the longest distractor. SUTURE SELF! quizzes: longest 95%, ratio 2.17, 30 of 38 >30%.
- Rewrote 184/257 clinic questions and all 38 surgery quizzes (incl. the 3 breech-extraction steps): short correct options,
  explanation moved into the rationale (`why`), distractors of the same length and grammatical form, absolutes/"only"
  removed from distractors and hedges from correct answers. Correct answer and teaching point unchanged.
- After: clinic longest 11% (ties shared; strictly 2%), shortest 24%, ratio 1.00, none >30%; surgery longest 14%
  (strictly 8%), shortest 25%, ratio 0.96, none >30%. Character-length longest share 16% / 20% (chance 20% / 25%).
- Positions: clinic options are shuffled per encounter by core.js `buildQuestions` (seeded); surgery `G.quiz` shuffles.
- Permanent lint: `node tests/answer-length.test.js` (stats in `tests/mcq.js`; `node tests/mcq.js` prints them).
- Not covered: the SUTURE SELF! "What's next?" quiz uses step names as options (lengths uncontrolled, not a content cue).
  Feud & Delivery has typed answers, no MCQs.

## 2026-12-02: correct answer never the longest (characters)
- The word-count guard passed, but by characters the correct option was strictly the longest in 34 of 257 Clinic Day
  items (e.g. "Nutrition therapy, exercise and self-monitoring of fasting and post-meal glucose", "Karyotype and serum
  testosterone" against 17-23-character distractors). Fixed all 34 by trimming the correct option or making one wrong
  option a fuller, still-wrong statement; then 20 more correct options got a word or two so "shortest = right" did not
  become the new cue (shortest share 28% -> 22%, longest 8.5%, within the 15-point rule). Medical content unchanged.
- tests/answer-length.test.js now also fails if any Clinic Day correct option is strictly the longest in characters.
