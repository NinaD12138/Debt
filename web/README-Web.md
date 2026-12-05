# Debt at the Door — Compact Frontend

This document describes the supplied compact interface, available at `/original.html`. The merged animated game runs at `/` with the same mock and replay query parameters. The animated interface uses the score display in its header and retains the wall dialogue panel.

A voice-driven comedy game. The guy in Unit 3-07 owes 80K to a loan shark.
**Act 1:** he won't open the door — talk your way in.
**Act 2:** the door is open — scare him enough to get paid before he calls your bluff.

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
| `game.js` | Game flow: calling the backend, door/NPC animation, trust/fear meter, subtitles, endings, cutscenes, replays |
| `voice.js` | Audio: speech recognition (a line ends after 3 s of silence or 15 s in total), TTS playback with a muffled "through the door" filter, filler lines, sound effects, browser-voice fallback |
| `mockRules.js` | Mock backend used only with `?mock=1`; a copy of `server/rules.js` with keyword scoring. Type `void` to test a void turn |
| `replays/demo.json` | Sample game: talk your way in, then scare him → **paid** |
| `replays/slammed.json` | Sample game: never convincing enough → **slammed** |
| `assets/` | Images, video, voice and sound effects (see below) |

## How a turn works

1. The player speaks (Chrome speech recognition) or types a line.
2. The frontend sends `{ state, text }` to `POST /api/turn`.
3. The backend's model **scores** the line and writes the NPC's reply; the backend's rule code (`server/rules.js`) computes the new state, events and ending. The model never decides the outcome.
4. The frontend plays the line via `POST /api/tts`. The old state stays on screen until the line **starts playing**; then the meter, face and subtitles update together.

Latency safeguards: a filler line plays if the reply takes over 700 ms; the whole turn has a 15-second budget from submission to the start of playback; if TTS is slow or fails, the browser's own voice is used; if the request fails, the NPC says "Huh? What'd you say?" and the state stays the same.

## Game rules

The backend README and `data/rules.json` are the source of truth. In short:

| Act | Turns | Score per turn | Outcome |
|---|---|---|---|
| 1, door closed | at most 3 | trust -20 to +40 | 70 or higher opens the door; below 25 → **police**; 3 turns without opening → **slammed** |
| 2, door open | up to turn 10 | fear +0 to +30 | 85 or higher → **paid**; below 15 after 3 turns of Act 2 → **police**; turn 10 → **kicked** |

The meter on the right shows trust in Act 1 and fear in Act 2. The green tick is the goal (70 / 85), the white tick the police line (25 / 15). These numbers are copied in `METER` in `game.js`; update them if the rules change.

## API contract

See the backend `README.md` ("Frontend integration"). The frontend follows it as below.

### `POST /api/turn`

Start with this state, then always send back exactly the `state` the previous response returned:

```json
{ "state": { "stage": 1, "turn": 0, "stageTurn": 0, "trust": 30, "fear": 0, "ending": null, "history": [] },
  "text": "Hi, building management. Your water's leaking downstairs." }
```

Response: `{ state, score, line, emotion, events, ending, void }`.

- `history` (last 20 lines) is kept by the server. The frontend never edits it.
- `void: true`: the server couldn't judge the line. The NPC says the returned line ("What?"), nothing else changes, and the turn isn't recorded.
- `emotion`: `suspicious` | `calm` | `scared` | `angry` (drives the face, the warning sound and the "slam" effect)
- `events`: `door_open`
- `ending`: `null` | `police` | `slammed` | `paid` | `kicked`
- HTTP 409 (the game already ended): back to the title screen.

### `POST /api/tts`

Request `{ "stage": 1, "text": "..." }` → WAV audio. The stage is the one **at submission time**, so the line that opens the door still uses the closed-door voice.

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
| `video/end_paid.mp4`, `end_slammed.mp4`, `end_police.mp4`, `end_kicked.mp4` | Ending cutscenes |
| `voice/filler_s1_1.mp3` … `filler_s2_3.mp3` | Filler lines while waiting (count set by `FILLER_COUNT` in `voice.js`) |
| `sfx/knock.mp3`, `door_open.mp3`, `warn.mp3` (he gets angry), `win.mp3`, `lose.mp3` | Sound effects |
| `sfx/ambience.mp3` | Hallway ambience, looped |

Cutscenes can be skipped with a click, Space, Enter or Esc, and are capped at 30 seconds.

## Replay format

Used by `?replay=`, by AI self-play output, and by the debug panel's **Export game (JSON)** button:

```json
{ "source": "ai",
  "turns": [
    { "text": "what the collector said", "score": 30, "line": "the NPC's reply",
      "emotion": "suspicious", "events": [], "ending": null, "void": false,
      "state": { "stage": 1, "turn": 1, "stageTurn": 1, "trust": 30, "fear": 0, "ending": null } }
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
| Meter thresholds | `METER` in `game.js` (must match `data/rules.json`) |
| Mic silence / line length | `SILENCE_MS`, `MAX_LINE_MS` in `voice.js` |

Press <kbd>`</kbd> (with an English keyboard layout) to open the debug panel: current state, each turn's score, and JSON export.
