# ALEX'S THOUGHTS — Daily Episode Format & Publishing Guide

This guide documents how daily episodes of **Alex's Thoughts** (`games/alex-talks/`) are structured, tested, and published.

## Content & Privacy Rules
- **Title:** `ALEX'S THOUGHTS` (keep directory slug `games/alex-talks` so existing arcade links stay valid).
- **First name only:** Use only `Alex` (no surname, no school name, no logos).
- **No on-screen comedian credit:** Do NOT display any comedian credit or name on screen or in any public file under `games/alex-talks/` or `games.js`.
- **Noticeable adaptation:** Every joke must be noticeably rephrased in Alex's own words and college-age setting (summer job, dorm, campus, apartment, errands) while preserving the core idea, punchline logic, and deadpan brevity.
- **Family-safe filter:** Exclude any joke depending on adult/sexual content, human death, or guns.
- **No repeats:** Use the private ledger at `/workspace/alex-thoughts/used-jokes.json` (single source of truth) and `/workspace/alex-thoughts/wright-jokes.json` (prioritizing `source_tag: "steve-favorites"`). Check new `adapted_text` against all previously used `adapted_text` entries (token Jaccard < 0.45). Warn in the daily report whenever fewer than 60 unused safe jokes remain.
- **Never commit private files:** Never commit `/workspace/alex-thoughts/`, `/workspace/alex-walk/`, or `/workspace/alex-ref/`.

## Audio & Voice Pipeline
- Local F5-TTS venv: `/workspace/alex-walk/venv/bin/python`
- Reference voice: `/workspace/alex-walk/refs/ref_alex_10s.wav` (`nfe_step=32`, `cfg_strength=2.0`, `speed=0.90–0.92`, `remove_silence=False`).
- Synthesize setup and punchline separately (2 parallel 4-thread CPU workers), verify every segment with Whisper (`/workspace/whisper-venv/bin/python /workspace/grawth-voice/transcribe.py`), and regenerate any garbled take.
- Assemble `games/alex-talks/audio/<YYYY-MM-DD>.mp3` (44.1 kHz, 192 kbps stereo): 85 Hz high-pass, clean silence trim, consistent RMS level, **0.75–0.95s deadpan pause** before each punchline, **~2.0–2.3s beat** after (each joke slot <= 9.6s so a 10s clip never loops), mixed with soft speech-free ambience (~ -32 dBFS). No laughter.

## Video Pipeline (720p 16:9, Zero Repeats)
- Reference frames (private): `/workspace/alex-walk/refs/face_outdoor_07.jpg`, `face_indoor_171.jpg`, `face_outdoor_12.jpg`.
- Generate 10 distinct 16:9 photorealistic keyframes illustrating each joke's scenario and punchline visually, with Alex in the same plain blank dark charcoal-grey hoodie, mouth completely closed, subtle dry half-smirk. Any visible text must be crisp, correct English.
- Generate 10 distinct 10s 720p 16:9 MP4 clips (max 4 `generateVideo` calls per TS cell). Inspect keyframes and mid-frames (`t=5s`) for likeness, artifacts, closed mouth, and English text.
- Strip video audio (`-an -c:v copy -movflags +faststart`) into `games/alex-talks/media/<YYYY-MM-DD>-01.mp4` .. `-10.mp4` plus 1280x720 `.jpg` posters.

## Manifest (`sets.json`)
- Prepend each new episode to the top of `sets` (newest date first; keep all earlier episodes watchable):
  - `id`: `"YYYY-MM-DD"`, `number`: sequential episode number, `date`: `"YYYY-MM-DD"`, `dateLabel`: e.g. `"DEC 30, 2026"`, `title`, `subtitle`, `audio`: `"audio/YYYY-MM-DD.mp3"`, `duration`, `poster`, and 10 `jokes` entries (`id`, `text`, `setup`, `punch`, `start`, `punchTime`, `voiceEnd`, `laughStart`, `end`, `stageClip`, `stagePoster`, `audClip: null`, `audPoster: null`).

## Test & Publish
1. Fresh detached worktree off `origin/main`: `git -C /workspace/arcade fetch origin main && git -C /workspace/arcade worktree add --detach /workspace/alex-thoughts-wt origin/main`.
2. Run Playwright smoke tests across desktop, iPhone portrait/landscape, iPad, and Tesla viewports:
   `NODE_PATH=/workspace/arcade-tools/node_modules node /workspace/alex-thoughts-wt/games/alex-talks/tests/smoke.spec.js`
3. Stage ONLY `games/alex-talks/` (and `games.js` if updated), commit, `git fetch origin main && git rebase origin/main`, push `HEAD:main`, remove the worktree, and verify HTTP 200 on the live GitHub Pages URLs.