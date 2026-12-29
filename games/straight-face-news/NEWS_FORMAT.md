# STRAIGHT FACE NEWS — Daily Production & Comedy Format Guide

This document is the authoritative production bible for **Straight Face News** (`games/straight-face-news/`). The automated daily morning routine follows this guide to research, write, synthesize, shoot, verify, and publish a fresh 3–4 minute comedy newscast every morning.

---

## 1. Comedy Philosophy (The Weekend Update Blueprint)

Straight Face News is modeled on the craft of late-night satirical news desks (studied from SNL's *Weekend Update* — Colin Jost, Michael Che, Seth Meyers, Tina Fey, Norm Macdonald — while keeping **100% original jokes** and **never mentioning SNL, its cast, or its branding on air**).

### What Separates a Great Update Joke from a Flat One
1. **True Premise → Hard Misdirection**: The setup must be a crisp, accurate, straight-faced summary of a real story from the last 24 hours. Lead the viewer down a serious news track, then snap left on the final beat.
2. **Short Punchlines Ending on the Reveal Word**: Put the funniest word last. Cut every trailing syllable after the laugh lands.
3. **Skip the Obvious First Angle**: Throw away the first joke everyone thinks of. Push to the second or third angle — the institutional hypocrisy, the weird human detail, or the blunt truth nobody on real cable news will say.
4. **Hard Punchlines Over Whimsical Riffs**: Avoid cute similes ("like spilling coffee on a shirt you already spilled coffee on"), dad puns ("the weather has begun with us"), filler ("can you believe it?"), or self-congratulation ("Most of it hilarious"). Never announce that a joke is funny.
5. **Punch Up at Power & Absurdity**: Take real broadcast-TV swings at politicians (both parties), billionaires, Big Tech, corporations, sports leagues, and cultural madness. Never invent factual allegations about real people — setup facts stay strictly verified, and punchlines read as unmistakable comedy.
6. **Callbacks**: Plant 1–2 concrete comic details in the first half (e.g., an absurd study finding or bizarre sports stunt) and pay them off in a correspondent bit and/or the closing kicker.
7. **Six-Candidate Rule & Ruthless Cutting**: For EVERY story, draft at least **six candidate punchlines**, discard the obvious first angle and any mild/muddled quip, and keep only the single sharpest, most surprising reveal. Target **3 to 4 minutes** (~25–29 tight, short one-liners).
8. **Morning Show Greeting**: Straight Face News is a **morning show**. Always open with "Good morning" and close with a morning/daytime sign-off (e.g., "Have a great Tuesday"). Never say "Good evening" or "Good night".
9. **No Repeated Templates or Joke Explaining**: Never reuse the same structural crutch ("with the exact X of Y") twice in one show, and never explain a correspondent's comic angle in the toss (e.g., never say "with completely unwarranted gravitas" — let the performance sell it).

---

## 2. Cast Personas, Dynamics & Exact Voices

Anchors must play **distinct stand-up personas who can be a little unlikable**, not polite people playing local newscasters. Correspondents play **exaggerated, heightened characters** while the anchors stay ice-cold and dry.

| Key | Name | Role | Gender | Edge-TTS Voice | Rate / Pitch | Comic Persona & Running Bit |
|---|---|---|---|---|---|---|
| `grant` | **Grant Holloway** | Anchor | Male | `en-US-ChristopherNeural` | `+2%` / `-2Hz` | Smug, country-club legacy broadcaster who thinks he is Edward R. Murrow. Quietly bleeding alimony to two ex-wives and terrified of being replaced by an algorithm. Running bit: casually flexing out-of-touch privilege or fragile ego as "leadership." |
| `vivian` | **Vivian Cross** | Co-Anchor | Female | `en-US-AriaNeural` | `+3%` / `+0Hz` | Ice-cold, deadpan realist with a slight mean streak. Unimpressed by billionaires, politicians, and Grant. Running bit: calmly twisting the knife into Grant's personal sore spots (alimony, vanity) with zero change in expression. |
| `dale` | **Dale Brackett** | Capitol & Crisis Correspondent | Male | `en-US-GuyNeural` | `+4%` / `-3Hz` | Over-caffeinated storm-tracker energy applied to totally dry Washington/civic stories. Treats sunny-day bureaucracy like a Category 5 hurricane. |
| `tessa` | **Tessa Quinn** | Tech & Consumer Correspondent | Female | `en-US-JennyNeural` | `+5%` / `+0Hz` | Hyper-invested, sleep-deprived Silicon Valley insider who takes corporate tech absurdities way too personally and argues with chatbots at 3 AM. |
| `miles` | **Miles Chen** | Sports & Culture Correspondent | Male | `en-US-EricNeural` | `+5%` / `+0Hz` | Dead-serious, melodramatic sports historian who breaks down ridiculous sports or pop-culture stunts like the 1980 Miracle on Ice. |

### Anchor Chemistry Rule
Include at least **2 anchor-to-anchor tags/roasts** per episode where Vivian or Grant needles the other's personal sore spot immediately after a news joke.

### Strict Voice-Gender Matching Rule
- Male characters (`grant`, `dale`, `miles`) MUST always use their male neural voices.
- Female characters (`vivian`, `tessa`) MUST always use their female neural voices.
- Speaker key (`sp`), spoken audio voice, caption speaker label, lower-third chryon, and sign-off MUST always agree.

---

## 3. News Selection Rules (Daily 5 AM Routine)

- Pull **6–9 verified stories from the last ~24 hours** from reputable sources (AP, Reuters, Washington Post, NYT, FT, ESPN, Science/Guardian, etc.).
- Cover a balanced mix: **U.S. Politics / Institutions**, **Tech / AI**, **Business / Economy / World**, **Sports / Culture**.
- **Hard Exclusion**: NO deaths, fatal accidents, violent tragedies, or disasters with victims.
- Record all verified sources in the episode JSON's `sources` array.
- **No Spoken Live Wire**: Never insert templated browser-TTS "Live Wire" segments into the broadcast. The bottom scrolling ticker handles ambient headlines silently.

---

## 4. Audio Production & Comic Timing

- Synthesize every line with `/workspace/news-tts/bin/edge-tts`, saving to `audio/YYYY-MM-DD/<line-id>.mp3` (and when republishing/rewriting an existing date, always use a new folder like `audio/YYYY-MM-DD-v2/<line-id>.mp3` so browser/CDN caches never serve old lines).
- **Comic Timing Beats**: Mark the pause before a punchline with `[BEAT]` in the draft script. Synthesize the setup and punchline separately and concatenate via `ffmpeg` with **250ms of silence** at `[BEAT]` and **1.15s of trailing room** on `punchline: true` lines (+ 150ms player gap = **~1.3s of real room** for every punchline to land). Strip `[BEAT]` from the displayed caption `text`.
- **Whisper Verification (Required)**: Run `/workspace/whisper-venv/bin/python3 /workspace/grawth-voice/transcribe.py` on every generated MP3 and inspect the output to catch mispronunciations, dropped words, or truncated audio.
- **No Synthesized Laughter**: Never use synthesized or fake WebAudio laugh tracks. Let the 1.15–1.5s post-punchline silence carry the deadpan timing cleanly.

---

## 5. Video Rules (Strict No-Repeat, No-Loop, Cast Consistency)

1. **Pure Straight-Through Video**: `<video>` elements must NEVER have `loop`.
2. **Never Loop a Clip**: Every line specifies a `shots: [{ clip, dur }, ...]` array whose total duration covers the line's MP3 duration, with every individual `dur <= clipDuration - 0.25s`.
3. **Never Repeat Back-to-Back**: No clip may appear twice in a row within a line OR across consecutive lines/segments (`prevClip !== nextClip` across the entire episode).
4. **Fresh Topical B-Roll**: Generate fresh photorealistic B-roll for today's lead stories (`media/broll-<topic>-YYYY-MM-DD.mp4`). Never show a stale backdrop (like a winter storm) behind an unrelated story.
5. **Visual Cast Consistency**: Whenever generating new anchor or correspondent shots, pass a reference frame extracted from the established cast videos (`studio-two.mp4`, `anchor-male.mp4`, `anchor-female.mp4`, `reporter-weather.mp4`, `reporter-retail.mp4`, `reporter-sports.mp4`).

---

## 6. Data-Driven Episode Schema

### Manifest: `episodes/index.json`
```json
{
  "channel": "STRAIGHT FACE NEWS",
  "show": "The Straight Face",
  "latest": "YYYY-MM-DD",
  "episodes": [
    {
      "id": "YYYY-MM-DD",
      "date": "Weekday, Month DD, YYYY",
      "title": "Short Punchy Episode Title",
      "summary": "One-sentence rundown.",
      "file": "episodes/YYYY-MM-DD.json"
    }
  ]
}
```
- Newest episode is listed first and set as `latest`.
- URL query parameter `?ep=YYYY-MM-DD` loads any archived episode directly; omitting it loads `latest`.

### Episode File: `episodes/YYYY-MM-DD.json`
- `id`, `channel`, `show`, `title`, `tagline`, `date`
- `sources`: `[{ topic, source, url }]`
- `cast`: cast dictionary with `name`, `role`, `gender`, `voice`, `rate`, `pitch`
- `media`: `{ "<clipId>": { "src": "media/<clipId>.mp4", "dur": 6.0 } }`
- `tickerFallback`: array of 6–8 verified headlines from today
- `segments`: array of `{ id, label, chip, lines: [{ id, sp, text, audio, duration, shots: [{ clip, dur }], chyron, sub, remote?, sting?, punchline? }] }`

---

## 7. Daily Verification & Publishing Checklist

1. Work in a fresh temporary git worktree created from `origin/main`; never modify `/workspace/arcade`.
2. Run `NODE_PATH=/workspace/arcade-tools/node_modules node games/straight-face-news/tests/smoke.test.js` and require **0 failures** across Desktop (1440×900), iPhone portrait (390×844), iPhone landscape (844×390), iPad (1024×768), and Tesla (1280×800).
3. Commit with `git -c user.name=storkdoc -c user.email=storkdoc@users.noreply.github.com`, run `git pull --rebase origin main`, push to `origin main` (never force-push), remove the temporary worktree, and verify HTTP 200 on the live page, `episodes/index.json`, `episodes/YYYY-MM-DD.json`, and new assets.
