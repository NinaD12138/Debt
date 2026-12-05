# Debt

Debt is a two-act voice comedy game played in English. In Act 1, the player speaks to Wang Jianguo through a closed door and tries to talk their way in. In Act 2, the door is open and they press him to repay. This package contains Developer B's Node.js server, game data and tests. Express also serves Developer A's webpage from `web/`.

## Run locally

Install Node.js 20 or later and open a terminal in the directory containing `package.json`. To set up a new checkout on Windows, run these commands in PowerShell.

```powershell
npm.cmd ci
Copy-Item .env.example .env
notepad .env
```

Enter your `OPENAI_API_KEY` in the local `.env`. Save the file, then run the tests and start the server.

```powershell
npm.cmd test
npm.cmd start
```

Open [localhost:3000](http://localhost:3000) in Chrome. Until Developer A supplies `web/index.html`, the home page displays the server status. On macOS or Linux, use `npm` and copy the environment template with `cp .env.example .env`.

The project uses ES modules (`"type": "module"` in `package.json`). Write `import` and `export`, not `require`.

All automated tests run without API keys. During play, a missing OpenAI key makes every turn void, so the NPC only says "What?". Restart the server after changing the environment, rules, character or prompt.

To test a live dialogue turn, start the server with the project's API key and use **Send and hear reply** on the voice test page.

## Local speech

For NPC speech, follow the [local voice setup and Jupyter example](voice/README.md), start the server and open [the voice test](http://localhost:3000/voice.html). The page plays the team's recordings and generates new NPC lines in Javert or 06. Windows, Linux and macOS use the same speech API.

To rehearse the approved v2 delivery and measure start of playback, use the [3-07 v2 timing preview](voice/v2-preview/README.md).

## Game rules

A game lasts at most 10 turns. The model scores each player line, and `server/rules.js` adds up the scores. The model never decides an outcome.

| Act | Turns | Score per turn | Outcome |
| --- | --- | --- | --- |
| Act 1, door closed | At most 3 | Trust, 10 to 40 | Total above 60 opens the door. Total below 25 ends in `police`. Three turns without opening end in `slammed`. |
| Act 2, door open | The rest, up to turn 10 | Fear, 0 to 30 | Total above 85 ends in `paid`. Below 15 after 3 turns of Act 2 ends in `police`. Reaching turn 10 ends in `kicked`. |

Scores outside the range are clamped. All thresholds live in `data/rules.json`.

## Frontend integration

**POST /api/turn** accepts `{ state, text }`. Begin with the state below. On each subsequent request, send back the complete state returned by the previous turn.

```json
{"stage":1,"turn":0,"stageTurn":0,"trust":0,"fear":0,"ending":null,"history":[]}
```

`turn` counts the whole game. `stageTurn` counts turns in the current act and resets to 0 when the door opens. `history` keeps the last 20 lines.

The response contains `state`, `score`, `line`, `emotion`, `events`, `ending` and `void`. The reply that opens the door is still spoken through the door. Use the stage from the request to play that line, then handle `door_open`.

| Field | Accepted values |
| --- | --- |
| Score | An integer within the act's range, or `null` on a void turn |
| Emotion | `suspicious`, `calm`, `scared`, `angry` |
| Events | `door_open` |
| Ending | `null`, `police`, `slammed`, `paid`, `kicked` |
| Void | `true` when the turn did not count, otherwise `false` |

Invalid input returns HTTP 400. Playing another turn after an ending returns HTTP 409.

If GPT-6.2 Sol takes more than eight seconds, the request fails or its reply fails validation, the turn is void. The response has `void: true`, `score: null`, the line "What?" with the `suspicious` emotion, and the state exactly as it was sent. The turn does not count.

The frontend's 15-second deadline runs from submission to the start of playback. Keep the old state until playback starts. If the deadline expires, discard the response and queued audio. The next request can continue from the old state because the server calculates each turn from the state it receives.

A player's line ends after 3 seconds of silence or 15 seconds in total.

Show `line` as subtitles and send `{ stage, text: line }` to `POST /api/tts` to receive the generated WAV. Use the stage at submission time. The response that opens the door still uses Javert, then the following turn uses 06. Queue playback using `web/voice.js`. The team's recorded clips and effects are served from `/assets/voice/` and `/assets/sfx/`.

## Test the endings

Run `node server/rules.test.js` to test the rules alone. Run `npm test` to also test the turn endpoint with simulated provider responses. The tests cover every ending, score clamping, model output validation, timeouts and logging.

| Ending | Test route (scores per turn) |
| --- | --- |
| Door opens | 30, 35. Trust reaches 65 on turn 2. |
| `police` in Act 1 | 12. Trust is 12 after turn 1. |
| `slammed` | 25, 15, 15. Trust is 55 after three turns. |
| `paid` | Open the door, then 30, 30, 30. Fear reaches 90. |
| `police` in Act 2 | Open the door, then 4, 4, 4. Fear is 12 after three turns. |
| `kicked` | Open the door, then 10 for eight turns. Fear is 80 at turn 10. |

Each turn adds a line to `logs/turns.jsonl` with a timestamp. Use `score`, `rawScore`, `trustBefore`, `trustAfter`, `fearBefore`, `fearAfter`, `events` and `ending` to trace a playtest. `rawScore` is what the model returned before clamping. If the NPC keeps saying "What?", check `fallbackReason`. The values `missing_key`, `http_401`, `timeout` and `invalid_output` indicate a missing key, rejected credentials, an expired request and an invalid reply respectively. `elapsedMs` measures backend judgment time. Measure asset loading and playback separately.

## Game data and models

- Change score ranges, thresholds and turn limits in `data/rules.json`. Edit the character in `data/npc.json`. Edit the dialogue and scoring instructions in `data/prompt.txt`.
- `data/npc.json` also keeps voice notes: `emotionInstructions` has a `closed` set for Act 1 and an `open` set for Act 2. Use them as the brief when recording or choosing clips.
- The dialogue service calls `gpt-6.2-sol` via OpenAI Chat Completions with low reasoning effort and JSON output. It returns the score, subtitle and emotion in one call. Set `DIALOGUE_MODEL` in `.env` to try another model. [GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol)
