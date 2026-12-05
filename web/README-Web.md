# Debt at the Door — Web Frontend

A voice-driven comedy game. The guy in Unit 3-07 owes 80K to a loan shark.
**Act 1:** he won't open the door — talk your way in.
**Act 2:** the door is open — push hard enough to get paid, but cross the line and it blows up.

This folder is the browser frontend: plain HTML, CSS and JavaScript, no framework, no build step. Use **Chrome** (speech recognition and microphone access need it).

## Running it

| URL | What it does |
|---|---|
| `http://localhost:3000` | Full game, talking to the backend's `/api/turn` and `/api/tts` |
| `http://localhost:3000/?mock=1` | **Mock mode**: no backend needed; replies are picked by keywords using the same rules |
| `http://localhost:3000/?replay=replays/demo.json` | **Replay mode**: plays back a recorded game turn by turn |

Without the backend, serve this folder with any static server and use mock or replay mode:

```bash
npx serve . -l 3000
# or: python -m http.server 3000
# or: VS Code → right-click index.html → "Open with Live Server"
```

Opening `index.html` directly as a file (`file:///...`) won't work: replays can't load and the mic is blocked.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page structure: title screen, game screen, ending screen, cutscene player, debug panel |
| `style.css` | Look and layout: sizes, colors, positions, animations |
| `game.js` | Game flow: state machine, calling the backend, door/NPC animation, pressure meter, subtitles, endings, cutscenes, replays |
| `voice.js` | Audio: speech recognition, TTS playback with a muffled "through the door" filter, filler lines, sound effects, browser-voice fallback |
| `mockRules.js` | Mock backend used only with `?mock=1` |
| `replays/demo.json` | Sample game: talk your way in, apply pressure, ease off → **paid** |
| `replays/fight.json` | Sample game: push too far → **fight** |
| `assets/` | Images, video, voice and sound effects (see below) |

## How a turn works

1. The player speaks (Chrome speech recognition) or types a line.
2. The frontend sends `{ state, text }` to `POST /api/turn`.
3. The backend's model only **classifies** the line (a label) and writes the NPC's reply; the backend's **rule code** computes the new state, events and ending. The model never decides the outcome directly.
4. The frontend checks the reply, updates the screen, and plays the line via `POST /api/tts`.

Latency safeguards: a filler line plays if the reply takes over 700 ms; the whole turn (reply + voice) has a 15-second budget; if TTS is slow or fails, the browser's own voice is used; if the backend fails, the NPC says "Huh? What'd you say?" and the turn doesn't count.

## Game rules

**Act 1 (door closed)** — label for each player line: `convincing` / `unconvincing` / `busted`.
Convincing twice → the door opens. Busted twice → **police** ending.

**Act 2 (door open)** — label: `soft` (−10) / `hard` (+15) / `over_the_line` (+40) applied to a pressure value that starts at 30.

| Zone | Range | Meaning |
|---|---|---|
| Grey | 0–64 | He's stalling |
| Green | 65–79 | Scared enough to deal |
| Red | 80–100 | About to snap |

- **Brake:** if a single line would jump from below 80 to above 95, pressure stops at 95 and he grabs a bottle — one last chance to back off.
- **Endings:** pressure hits 100 → **fight**; two lines in a row in the green zone → **paid** (the only win); 8 lines without a result → **kicked**.

## API contract

### `POST /api/turn`

Request:
```json
{ "state": { "stage": 1, "turn": 0, "fooled": 0, "busted": 0, "pressure": 30, "greenStreak": 0, "history": [] },
  "text": "Hi, building management. Your water's leaking downstairs." }
```

Response:
```json
{ "state": { "...new state..." },
  "label": "convincing",
  "line": "A leak? Hang on...",
  "emotion": "suspicious",
  "events": [],
  "ending": null }
```

- `emotion`: `suspicious` | `calm` | `scared` | `angry` (drives the face, the voice tone and the "slam" effect)
- `events`: any of `door_open`, `enter_green`, `enter_red`, `brake`
- `ending`: `null` | `paid` | `fight` | `police` | `kicked`
- `history` (the last 6 lines) is maintained by the frontend; the backend only reads it.
- The frontend also accepts the original Chinese values for `label` and `emotion`, so the backend can switch languages independently.
- Replies are validated before the state changes: missing `events` / `emotion` / `ending` get defaults; a missing `state` or `line` makes the turn fail safely.

### `POST /api/tts`

Request `{ "text": "...", "emotion": "suspicious", "stage": 1 }` → response: `audio/mpeg` (or any audio format the browser can decode, e.g. WAV).

- `stage`: `1` = door closed (loud, bluffing voice), `2` = door open (softer, nervous voice). The backend chooses the voice for each stage.
- The stage sent is the act the line was spoken in, so the line that opens the door still uses the closed-door voice.

## Assets

Files are picked up automatically when they exist; until then, placeholders are shown and missing sounds are silent. **Names must match exactly** (lowercase, same extension).

| Path | Used for |
|---|---|
| `img/title.png` | Title screen background |
| `img/hallway.png` | Game background (hallway) |
| `img/door.png` | The door (transparent PNG); bounces with his voice |
| `img/npc_calm.png`, `img/npc_angry.png` | The NPC in Act 2 |
| `img/end_win.png`, `img/end_lose.png` | Ending screen backgrounds |
| `video/intro.mp4` | Plays after Start (first game only) |
| `video/door_open.mp4` | Door-opening cutscene (fallback: fade) |
| `video/end_paid.mp4`, `end_fight.mp4`, `end_police.mp4`, `end_kicked.mp4` | Ending cutscenes |
| `voice/filler_s1_1.mp3` … `filler_s2_3.mp3` | Filler lines while waiting (count set by `FILLER_COUNT` in `voice.js`) |
| `sfx/knock.mp3`, `door_open.mp3`, `warn.mp3`, `win.mp3`, `lose.mp3` | Sound effects |
| `sfx/ambience.mp3` | Hallway ambience, looped |

Cutscenes can be skipped with a click, Space, Enter or Esc, and are capped at 30 seconds.

## Replay format

Used by `?replay=`, by AI self-play output, and by the debug panel's **Export game (JSON)** button:

```json
{ "source": "ai",
  "turns": [
    { "text": "what the collector said", "label": "convincing", "line": "the NPC's reply",
      "emotion": "suspicious", "events": [], "ending": null,
      "state": { "stage": 1, "turn": 1, "fooled": 1, "busted": 0, "pressure": 30, "greenStreak": 0 } }
  ] }
```

## Tweaking

| What | Where |
|---|---|
| Ending text | `ENDINGS` in `game.js` |
| NPC name in subtitles | `NPC_NAME` in `game.js` |
| Timeout / filler delay | `TURN_TIMEOUT`, `FILLER_DELAY` in `game.js` |
| Speech language | `LANG` in `voice.js` (`en-US`, or `zh-CN` for Chinese) |
| Door / NPC size and position | `#door`, `#npc`, `.sprite` in `style.css` |
| Pressure zones | `.zone.red/.green/.grey` flex values in `style.css` (must match the backend rules) |

Press <kbd>`</kbd> (with an English keyboard layout) to open the debug panel: current state, each turn's label, and JSON export.
