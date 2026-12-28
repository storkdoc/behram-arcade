# PLANETARY COMMUNIQUÉ — video-show format

Planetary Communiqué is a pure, watchable video show. The viewer taps **PLAY** and the featured communiqué runs straight through, like a TV or YouTube episode: six narrated acts, multi-shot picture, synced captions, a speaker badge, SavagePlanets branding, the Episode Archive, and the Live Earth Intercepts ticker.

There are no Play Mode choice stops, no Play Mode / Watch Mode toggle, no score meters, and no S–C grade screen. The show does not pause for decrees. When the last act ends, a simple **END TRANSMISSION** card offers replay, the next communiqué, intercepts, and the archive. It is not a score.

Communiqués live in `communiques.json`. The player (`game.js`) reads this file at load, so a new transmission needs new media, six narration files, and one new entry at the top of `communiques`.

## Top level

| Field | Meaning |
| --- | --- |
| `game` | `PLANETARY COMMUNIQUÉ` |
| `version` | Format version, currently `2`. |
| `format` | `straight-through video show`. |
| `timezone` | `America/New_York`. The featured communiqué is the newest one dated on or before today in Eastern Time. |
| `speakers` | Voice recipes for `grawth` and `hojack`. |
| `communiques` | Array of communiqué objects, newest first. |
| `interceptFallback` | Headlines shown in the Live Earth Intercepts ticker and panel when live feeds cannot be reached. |
| `mockeryTemplates` | Commentary templates for intercepted headlines. `{h}` is replaced by the headline. |

## Communiqué object

| Field | Meaning |
| --- | --- |
| `id` | Unique id, e.g. `2026-12-28`. Used by `?ep=<id>`. |
| `date` | `YYYY-MM-DD`. |
| `communiqueNumber` | Running number shown as COMMUNIQUÉ N. |
| `title`, `tagline` | Shown on the launch screen and in the archive. |
| `dateline`, `byline` | Magazine-style credit. |
| `poster` | Launch background image, relative to this folder. |
| `newsSources` | Real news items the communiqué mocks, for the record. |
| `scenes` | Exactly 6 narrated acts. No `choice` objects. |
| `endCard` | `{ headline, summary }` for the closing END TRANSMISSION card. No grade. |

## Act (scene)

| Field | Meaning |
| --- | --- |
| `chapter` | `Act One: Title`. The part before the colon becomes the small kicker. |
| `speaker` | `grawth` or `hojack`. Drives the badge and must match the voice, the script, and the sign-off. |
| `clips` | Ordered list of muted H.264 960×540 shots for this act. Each shot plays once. |
| `video` | First shot, kept for posters and older readers. |
| `narration` | Full narration text, also used for synced captions. |
| `audio` | One narration `.mp3` for the act. Six acts, six files. Do not record decree-reaction MP3s. |

## Voice & Comedy Tone

Planetary Communiqué derives its humor from three interlocking pillars. Every new communiqué must uphold all three:

1. **Grawth's dry, deeply derogatory pompousness:** Overlord Grawth is a towering, aristocratic galactic sovereign who regards humans as bafflingly primitive, self-congratulatory soft bipedal primates. His comedy comes from deadpan, weary condescension and genuine bewilderment at why humans do what they do—never cartoon shouting, exclamation-mark theatrics, sitcom punchlines, or cheesy puns. Humanity is an anthropological enigma to him.
2. **Hojack's eerie, earnest hero-worship (the cosmic irony):** Hojack, Celestial Envoy to Earth, treats Overlord Grawth with unsettling, deadpan, almost religious reverence—marveling at Grawth's "unmatched splendor," "effortless majesty," "glorious indolence," and "merciful restraint" in not vaporizing Earth yet. The irony is central to the show: Grawth is fat, lazy, petty, vain, and has zero redeeming moral value, yet he commands terrifying galactic power and could crush civilizations on a whim—and Hojack sincerely worships him for it while presenting Earth's pathetic news exhibits. Neither character winks at the audience.
3. **Sci-fi / alien-anthropological defamiliarization:** Every real Earth news item is examined through physics, biology, thermodynamics, and cosmic scale so ordinary human customs reveal their absurdity—such as harvesting forty years of solar photosynthesis to pulp trees into glossy sheets solely to wrap plastic objects that will be mailed back to a warehouse 72 hours later, excavating neutron-star debris (gold) just to re-bury it in concrete vaults, or building orbital telecommunications networks and neural networks to digitally stuff green grapes into selfies.

## Speakers, voices, and sign-off

Only two speakers narrate a communiqué.

- **Hojack**, badge `HOJACK · CELESTIAL ENVOY`. Wry, crisp, aristocratic British envoy. Voice: `en-GB-RyanNeural`, rate `-2%`, pitch `+0Hz`, then a light clean master. Hojack relays field reports and refers to Grawth in the third person. Hojack never says “I, Overlord Grawth”, “I am Overlord Grawth”, or “I, Grawth”, and never signs off as Grawth.
- **Overlord Grawth**, badge `OVERLORD GRAWTH`. Dramatically deeper, booming, guttural, and animalistic, but still intelligible. Base voice: `en-US-ChristopherNeural`, rate `-12%`, pitch `-10Hz`, then the creature DSP in the production notes: about 5 semitones down, a sub-octave growl layer, low-mid growl resonance, soft saturation, throne-room reverb, presence at 3 kHz, loudness normalization, and a short growl lead-in. Grawth speaks in the first person and signs off as Overlord Grawth.

Standard casting: Act 1 and Act 6 are always Grawth; middle acts may feature Grawth prominently (e.g., Grawth on Acts 1, 3, 5, 6 and Hojack on Acts 2, 4) or Hojack on Acts 2–5. The speaker, the recorded voice, the words, the sign-off, and the on-screen badge must agree 100% on every act.

## Picture: never the same video back to back

- Video elements must not loop.
- Each act is a multi-shot sequence. Play the listed `clips` in order, once each, cutting when a shot ends (about every 6 seconds for the older shots, or the full length of a longer distinct shot).
- Never play the same clip twice in a row inside an act.
- Never start an act on the clip that ended the previous act.
- If the shots finish before the narration, hold the last frame. Do not loop, and do not restart the same clip.
- The combined length of an act's distinct shots should cover that act's narration.

## News

Mock real, current news. Skip casualty, disaster, and tragedy stories.

## Adding a communiqué

1. Put the new communiqué at the top of `communiques`.
2. Write 6 acts with the speaker rules above.
3. Prepare distinct photorealistic shots and encode them as muted 960×540 H.264 MP4 plus JPG posters in `media/`. Reuse the fat, green, red-caped Grawth bridge shots for throne scenes.
4. Record exactly 6 narration MP3s, one per act, in the matching voice. Check duration and intelligibility.
5. Run `node games/planetary-communique/tests/smoke.test.js`, then publish.
