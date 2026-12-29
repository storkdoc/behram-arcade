# DEED & DESIST — episode format

Twice-daily narrated family-drama / legal-payback episodes. The player reads
`games/deed-and-desist/episodes.json` at load time (cache: no-cache), so a new
episode goes live as soon as it is committed and pushed to `main`.

## Manifest: `episodes.json`

```json
{
  "game": "DEED & DESIST",
  "version": 1,
  "timezone": "America/New_York",
  "eveningStartsAt": "17:00",
  "episodes": [ ...newest first... ]
}
```

### Episode object

| field | type | notes |
|---|---|---|
| `id` | string | `YYYY-MM-DD-morning` or `YYYY-MM-DD-evening`. Unique. |
| `date` | string | `YYYY-MM-DD` (Eastern Time calendar date). |
| `edition` | string | `"morning"` or `"evening"`. |
| `episodeNumber` | integer | Sequential across all editions, starting at 1. |
| `title` | string | Episode title. |
| `tagline` | string | One-line hook shown on the launch card and in the archive. |
| `setting` | string | Optional. Fictional place. |
| `narratorVoice` | object | `{ "voice", "rate", "pitch", "label" }`. edge-tts voice id, e.g. `en-US-AndrewNeural`. Use a different voice from the previous episode. The voice gender must match the narrating character (see Narration and video rules). |
| `cast` | array | `[{ "name", "role" }]`. All names and towns must be fictional. Never include a real address. |
| `poster` | string | Path relative to the game folder, e.g. `media/2026-12-28-morning-poster.jpg`. 16:9 JPG. |
| `startMeters` | object | Optional. `{ "legal": 50, "leverage": 40, "payback": 10 }`. |
| `scenes` | array | 5–6 acts, in order (see below). |
| `verdict` | object | `{ "headline", "summary" }` shown on the Case Verdict screen. |

### Scene object

| field | type | notes |
|---|---|---|
| `chapter` | string | `"Act One: Title"`. Text before the colon becomes the small kicker. |
| `video` | string | Muted H.264 MP4, relative path. Never show the same clip back-to-back within an act or in consecutive acts (see Narration and video rules). |
| `audio` | string | Narration MP3, relative path. |
| `narration` | string | Full narration text. Also used for synced captions (split into sentences automatically). |
| `choice` | object | Optional. A Legal / Payback Move shown after this act's narration ends (Play Mode only). Use 2–3 choices per episode, never on the final act. |

### Choice object

```json
"choice": {
  "prompt": "Colin has just asked you to give up the master bedroom. What is your move?",
  "options": [
    {
      "id": "a",
      "style": "Petty-brilliant",
      "label": "Short description of the move shown on the card.",
      "reaction": "Narrated reaction to this move.",
      "reactionAudio": "audio/2026-12-28-morning-act2-choice-a.mp3",
      "meters": { "legal": 0, "leverage": 8, "payback": 14 }
    }
  ]
}
```

- Exactly 3 options, ids `"a"`, `"b"`, `"c"`. Convention: a = petty-brilliant, b = surgical legal, c = bold confrontation.
- `meters` deltas are integers (may be negative). Meters are clamped to 0–100.
- Payback Grade: each option scores `legal + leverage + payback`. The player's total is compared with the best and worst possible totals across the episode's choices:
  S ≥ 90%, A ≥ 65%, B ≥ 35%, otherwise C. Skipped choices (jumping ahead) score 0.
  Make sure the best option differs between choices so no single style always wins.
- The story always continues to the canonical climax after the reaction plays.
- Best grade per episode is saved in `localStorage` under `deedAndDesist.v1`.

## Narration and video rules

- **Voice gender must match the narrator.** Strictly match the narrator TTS voice gender to the gender of the narrating character. If the cast lists a female character as the Narrator (for example Miriam Pell in Episode 3, "The Dollar-a-Year Barn"), every act narration and every choice reaction must use a female neural voice (e.g. `en-US-AvaNeural`, `en-US-EmmaNeural`, `en-US-JennyNeural`, `en-US-AriaNeural`). If the narrator is male, use a male neural voice. Check the narrator's gender in `cast` before generating audio, and listen to or check the pitch of at least one clip before publishing.
- Keep the speaker identity, spoken voice, on-screen speaker label and any sign-off consistent across every act and reaction.
- **Never loop or repeat the same video clip back-to-back**, either during an act or across consecutive acts. Do not loop one short clip under a longer narration; cut across multiple distinct clips or camera angles synced to the narration, and make sure the clip that ends one act differs from the clip that opens the next. Generate extra distinct shots if an act's narration is longer than its available footage.

## Photorealistic video and English-only text rules

- **Every shot must be photorealistic live-action moving video.** Real people, natural skin texture and lighting, believable human movement, and consistent character appearances across acts. Never ship animation, illustration, painterly/plastic CGI, or Ken Burns still-image pans.
- **All visible text must be correct, legible English.** Prefer shots with no visible text at all (blank covers, sealed envelopes turned blank-side up, documents angled away or softly out of focus). Whenever a document, note, receipt, or sign is essential to the story, keep the text to a few short English words, inspect start, middle, and end frames at full resolution, and regenerate immediately if any foreign script, pseudo-text, or garbled lettering appears.
- **Fit the 12-video-per-run generation budget.** Each production run can call `generateVideo` at most 12 times. Plan **10–11 clips per episode** (leaving 1–2 spare calls to regenerate any failed clip): **2 distinct moving clips per act**, up to **15 seconds** each (24–30s of footage per act), with total episode narration around **2 to 2.5 minutes** (5 acts × ~24–28s, or 6 acts × ~22–25s, e.g. 5 acts × 2 clips = 10 clips). Keep every act's narration shorter than its combined moving clip duration, and **never fall back to Ken Burns panned stills or frozen hold frames** to pad out an act.
- **Practical workflow that works:**
  1. Generate 16:9 photorealistic 35mm cinema reference stills for each recurring character and hero prop first, and visually inspect them.
  2. Generate per-shot 16:9 keyframes passing those reference images (or pass the reference images directly to `generateVideo` at 720p), keeping prompts explicitly grounded in natural live-action cinematography with zero text/signs.
  3. Generate moving 720p clips (at most 4 `generateVideo` calls per cell; always use only the exact paths returned by `generateVideo`, since other workers may write to the shared assets directory).
  4. Extract and visually inspect start, middle, and end frames of every clip (and full-resolution frames for any shot containing English text); trim or regenerate any clip with unnatural cuts, morphing, or garbled text.
  5. Encode as muted 1280×720 (or 960×540) 24 fps H.264 High (`yuv420p`, `+faststart`) with matching `.jpg` posters, and use a new filename suffix (e.g. `-v2`) when replacing published shots so cached old clips are not served.

## Edition selection

Eastern Time. Before 17:00 ET the launch screen features today's morning edition;
from 17:00 ET it features today's evening edition. If that edition does not exist,
it falls back to the latest edition that is not in the future, then to the newest.
The archive lists every episode, newest first. `?ep=<id>` preselects an episode on the launch screen.

## Asset naming

```
audio/YYYY-MM-DD-m-actN.mp3            morning narration for act N (1-based)
audio/YYYY-MM-DD-m-actN-choice-a.mp3   morning reaction for act N, option a
audio/YYYY-MM-DD-e-actN.mp3            evening narration
audio/YYYY-MM-DD-e-actN-choice-b.mp3   evening reaction
media/YYYY-MM-DD-morning-<scene>.mp4   video clip
media/YYYY-MM-DD-morning-<scene>.jpg   poster frame of that clip (same basename; the player derives it from the .mp4 path)
media/YYYY-MM-DD-morning-poster.jpg    episode poster (launch background / archive thumbnail)
```

(The two launch episodes use `media/e1s*.mp4` / `media/e2s*.mp4`; new episodes should use the dated names above.)

## Compression specs

- Video: H.264 High, `yuv420p`, 960×540 (or 1280×720), 24 fps, no audio track, `+faststart`.
  Target 0.4–1.5 MB per clip.
  `ffmpeg -i in.mp4 -an -vf scale=960:540 -c:v libx264 -profile:v high -preset slow -crf 27 -pix_fmt yuv420p -movflags +faststart out.mp4`
- Poster JPG: 960×540, quality ~4 (`ffmpeg -ss 1 -i clip.mp4 -frames:v 1 -q:v 4 out.jpg`), under ~120 KB.
- Narration: edge-tts neural voice, then
  `ffmpeg -i in.mp3 -af "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,loudnorm=I=-16:TP=-1.5:LRA=11" -ar 44100 -c:a libmp3lame -b:a 80k -ac 1 out.mp3`
- Verify every MP3 is complete (edge-tts can drop connections mid-file): check duration against word count, or transcribe.

## Twice-daily routine checklist

1. `git pull --rebase origin main` in a separate worktree (never the main checkout).
2. Write a new episode with new fictional characters, setting and legal trap.
3. Generate 4+ photorealistic 16:9 stills, animate them into clips, inspect frames, encode. Confirm no clip plays back-to-back within an act or across consecutive acts.
4. Generate narration + reactions with edge-tts in a voice whose gender matches the narrating character, normalize, verify completeness.
5. Insert the episode at the TOP of `episodes` in `episodes.json`.
6. Run `node games/deed-and-desist/tests/smoke.test.js`.
7. Commit as storkdoc, `git pull --rebase origin main`, push to `main` (never force-push).
8. Check the live URL returns 200 for `episodes.json` and the new assets.

## Straight-through video episodes and multi-shot acts

An episode may be a pure watchable video episode. Set `"format": "straight-through"` and give it no `choice` objects, no `startMeters`. The player then hides the meters and the Play / Watch toggle, never stops for a choice, and ends on the Case Verdict without a grade.

Optional `narrator`: the narrating character's name. When present, the player shows a `NARRATED BY <NAME>` badge on every act.

Optional scene `clips`: an ordered list of distinct muted shots for that act. Each shot plays once (no looping) and the player cuts to the next when a shot ends; if the shots run out before the narration, the last frame holds. `video` stays the first shot, for posters and older readers. The combined length of an act's shots should cover that act's narration, the same clip must never play back-to-back inside an act, and an act must not open on the clip that ended the previous act. Each clip has a `.jpg` poster frame with the same basename.
