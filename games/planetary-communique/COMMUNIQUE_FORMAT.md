# PLANETARY COMMUNIQUÉ — communiqué format

Communiqués live in `communiques.json`. The player (`game.js`) reads this file at load, so a new
transmission only needs new media, new narration and one new entry in `communiques`.

## Top level

| Field | Meaning |
| --- | --- |
| `game` | `PLANETARY COMMUNIQUÉ` |
| `version` | Format version, currently `1`. |
| `timezone` | `America/New_York`. The featured communiqué is the newest one dated on or before today in Eastern Time. |
| `communiques` | Array of communiqué objects. |
| `interceptFallback` | Headlines shown in the orbital ticker and Live Intercept panel when live feeds cannot be reached. |
| `mockeryTemplates` | Grawth commentary templates for intercepted headlines. `{h}` is replaced by the headline. |

## Communiqué object

| Field | Meaning |
| --- | --- |
| `id` | Unique id, e.g. `2026-12-27-c1`. Used by `?ep=<id>` and by saved grades. |
| `date` | `YYYY-MM-DD`. |
| `communiqueNumber` | Running number shown as COMMUNIQUÉ N. |
| `title`, `tagline` | Shown on the launch screen and in the archive. |
| `dateline`, `byline` | Magazine-style credit, e.g. From the Star-Flecked Despair of Overlord Grawth's Viewing Throne. |
| `narratorVoice` | `{ voice, rate, pitch, label }` describing the edge-tts voice used. |
| `cast` | `[{ name, role }]`. |
| `poster` | Launch background image, relative to this folder. |
| `startMeters` | `{ contempt, humiliation, readiness }`, each 0–100. |
| `newsSources` | Real news items the communiqué mocks, for the record. |
| `scenes` | 5–6 acts (see below). Exactly 3 acts carry a `choice`. |
| `verdict` | `{ headline, summary }` for the Imperial Assessment. |
| `watchEdicts` | Optional list of edicts quoted from the broadcast. |

## Act (scene)

| Field | Meaning |
| --- | --- |
| `chapter` | `Act One: Title`. The part before the colon becomes the small kicker. |
| `video` | Muted H.264 960×540 `.mp4`, relative path. The poster is the same name with `.jpg`. |
| `narration` | Full narration text, also used for synced captions. |
| `audio` | Narration `.mp3`. |
| `choice` | Optional turning point. |

## Choice

```json
"choice": {
  "prompt": "Question put to the decree-maker",
  "options": [
    {
      "id": "a",
      "style": "Pompous Condescension",
      "label": "The decree as shown on the card",
      "meters": { "contempt": 8, "humiliation": 4, "readiness": 2 },
      "points": 14,
      "reaction": "Grawth's narrated reaction",
      "reactionAudio": "audio/....mp3"
    }
  ]
}
```

- Each choice has exactly 3 options. `id` is `a`, `b` or `c` and colours the card.
- `style` is one of `Pompous Condescension`, `Bureaucratic Cosmic Sanction`, `Theatrical Overlord Ridicule`.
- `meters` are deltas applied to IMPERIAL CONTEMPT, EARTH HUMILIATION and INVASION READINESS.
- `points` scores the decree. The Planet Earth Grade compares the chosen points with the best and worst possible totals: S at 90% or more, A at 65%, B at 35%, otherwise C. Vary which option scores highest from one turning point to the next.
- In Play Mode the act pauses after its narration for the decree, then plays the reaction. Sit Back & Watch skips the decree and the reaction and continues straight through.
- Best grades are saved in `localStorage` under `planetaryCommunique.v1`.

## Adding a communiqué

1. Write 6 acts in Grawth / Hojack voice that mock real, current news. Avoid making light of deaths or disasters.
2. Generate 6 photorealistic clips and encode them as muted 960×540 H.264 MP4 plus JPG posters in `media/`.
3. Record narration and reactions with `/workspace/news-tts/bin/edge-tts`, and check every MP3's duration.
4. Add the entry to `communiques.json`, run `node games/planetary-communique/tests/smoke.test.js`, then publish.
