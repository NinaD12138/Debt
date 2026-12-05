# Debt

Debt is a two-act voice comedy game played in English. In Act 1, the player speaks to Wang Jianguo through a closed door and tries to talk their way in. In Act 2, the door is open and they press him to repay. This edition includes the playable browser frontend, the Node.js server, all twenty handoff asset groups, and the additional C07 police escape. Express serves the game at the site root.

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

Open [localhost:3000](http://localhost:3000) in Chrome. Click the prologue to advance, or use **Skip prologue**. Speak using the microphone for browser dictation, or type and send a reply. On macOS or Linux, use `npm` and copy the environment template with `cp .env.example .env`.

The project uses ES modules (`"type": "module"` in `package.json`). Write `import` and `export`, not `require`.

All automated tests run without API keys. During play, a missing OpenAI key makes every turn void, and the page shows a configuration message. Restart the server after changing the environment, rules, character or prompt.

## Integrated game and asset previews

Open the home page for a live game. Both acts use the existing turn endpoint and rules. The included asset walkthrough is available at [the media preview](./web/media/J01%20右墙对话框%20·%20交互版/preview.html). The preview has example lines and scene controls and can be opened directly without a key. The animated homepage accepts `?mock=1` and `?replay=replays/demo.json`. Press the backtick outside the composer to inspect or export turns. The incoming compact frontend remains at `/original.html`. Individual previews and source artwork are under `web/media/`. The original handoff instructions describe example payment amounts. In the playable game the receipt only confirms collection.

- Police plays C07 after a closed-door warning, or when a recording specifies the police ending. In Act 1, failing to open the door uses the impact and closed-door portion of E05. Being kicked out in Act 2 plays E05 from the beginning. F01 plays the encounter and hospital sequence for the live fight ending.
- An angry payment uses E08. Other paying moods use E07. Both lead to the I01 receipt with the amount and its label hidden.
- While waiting for a reply, the next draft stays editable. A reply arriving after the 15-second deadline is discarded. On macOS, the system voice fallback uses Daniel through the closed door and the higher-pitched British Flo for the first reply after it opens. A speech engine error uses the subtitle and the supplied speaking animation. Muting sound also selects this subtitle path. A missing dialogue key keeps the original void-turn behavior.
- The microphone in the playable game uses browser dictation and lets you review the transcript before sending. It requires a supported browser and microphone permission. Standalone audio notes are available in the original J01 preview.

## Local speech

The repository includes the 06 reference recordings in `voice/reference/` and the v2 preview handoff in `voice/3-07-voice-v2-handoff.zip`. To use the original voices, install the speech engines and models under `.voice-runtime/`. Act 1 uses Pocket TTS with Javert. Act 2 uses audio.cpp with VoxCPM2 and the 06 references. See `server/tts.js` for the expected file locations. Text play requires only the dialogue key.

The Apple Silicon distribution bundles the runtimes and supports the Mac launcher. When running a source checkout, follow the npm steps above. To rehearse the v2 delivery with a local engine and model, use the [3-07 v2 timing preview](voice/v2-preview/README.md).

### Resident Act 2 speech on Windows

Use the [audio.cpp v0.9.7 release](https://github.com/0xShug0/audio.cpp/releases/tag/v0.9.7). For a Windows machine with a compatible NVIDIA GPU, use the Windows x64 CUDA bundle supported by its driver and the matching CUDA runtime. Use the Windows x64 CPU portable bundle for a CPU baseline. Extract your bundle into `.voice-runtime/vox-server/` with its companion files. Keep the existing model at `.voice-runtime/vox/voxcpm2-q8_0.gguf` and the two 06 WAVs in `voice/reference/`.

From the Debt folder, start the engine in its own PowerShell window. Set the backend to `cuda` for the CUDA bundle or `cpu` for the CPU bundle.

```powershell
New-Item -ItemType Directory -Force logs | Out-Null
$backend = 'cuda'
.\.voice-runtime\vox-server\audiocpp_server.exe --config .\voice\audiocpp-server.json --backend $backend --log-file .\logs\debt-06-native.log
```

Set `DEBT_VOX_SERVER_PORT=8396` in the existing `.env` and restart Debt with `npm.cmd start`. The two processes communicate on `127.0.0.1`. Unset `DEBT_VOX_SERVER_PORT` and restart Debt to select the original Act 2 CLI.

Before playtesting, run the first request to build both caches. Run the second to measure a new line with those caches populated. These requests exercise the same endpoint as the game and require no OpenAI key.

```powershell
$uri = 'http://127.0.0.1:3000/api/tts'
$lines = @('Friday. After six.', "Yeah, well… I don't keep that kind of cash in the house.")
for ($i = 0; $i -lt $lines.Count; $i++) {
  $body = @{ stage = 2; text = $lines[$i] } | ConvertTo-Json -Compress
  $time = Measure-Command {
    Invoke-WebRequest -UseBasicParsing -Uri $uri -Method Post -ContentType 'application/json; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes($body)) -OutFile "debt-06-test-$i.wav" -ErrorAction Stop
  }
  '{0:F2}s {1}' -f $time.TotalSeconds, $lines[$i]
}
Select-String -Path .\logs\debt-06-native.log -Pattern 'voxcpm2\.(prompt_cache\.hit|prompt_audio_embedding_cache\.hit|prompt_encode_ms)'
```

The first request should log `prompt_cache.hit 0`. The second should log `prompt_cache.hit 1` and near-zero `prompt_encode_ms`. This mode retains the weights and encoded references during the run. Measure the full in-game turn separately against the 15-second playback deadline.

## Game rules

The closed-door conversation has no turn limit. The model scores each player line, and `server/rules.js` adds up the scores. The model never decides an outcome.

| Act | Turns | Score per turn | Outcome |
| --- | --- | --- | --- |
| Act 1, door closed | Unlimited | Trust, -20 to +40 | Trust starts at 30. A total of 70 or higher opens the door. Two consecutive valid threats against Wang or declarations of forced entry trigger the police ending. |
| Act 2, door open | Unlimited | Fear, -15 to +25 | Fear starts at 40. A total of 85 or higher ends in `paid`. |

The model selects a fixed scoring category. Positive fear scores require a supporting quote from a recent NPC reply. In Act 2, a direct personal insult or explicit threat counts as hostile and scores zero. The first hostile turn triggers E04 and a spoken warning. Another hostile turn immediately afterward triggers F01 (`fight`). Any other valid reply clears the warning, including a greeting or a return to repayment. A void turn preserves it. Explicit de-escalation still lowers fear. All thresholds live in `data/rules.json`.

## Frontend integration

**POST /api/turn** accepts `{ state, text }`. Begin with the state below. On each subsequent request, send back the complete state returned by the previous turn.

```json
{"stage":1,"turn":0,"stageTurn":0,"trust":30,"fear":0,"warned":false,"ending":null,"history":[]}
```

`turn` counts the whole game. `stageTurn` counts turns in the current act and resets to 0 when the door opens. `history` keeps the last 20 lines.

`warned` records an active warning for the current act. Behind the door, a `door_threat` costs 10 trust and emits `police_warning`. Another on the next valid turn ends the visit. Other valid replies clear the warning, and a void turn preserves it. Ordinary insults, a discredited cover story and zero trust alone do not trigger a police warning. Older states may omit it.

The response contains `state`, `score`, `line`, `emotion`, `events`, `ending` and `void`. The reply that opens the door is still spoken through the door. Use the stage from the request to play that line, then handle `door_open`.

| Field | Accepted values |
| --- | --- |
| Score | An integer within the act's range, or `null` on a void turn |
| Emotion | `suspicious`, `calm`, `scared`, `angry` |
| Events | `door_open`, `police_warning`, `fight_warning` |
| Ending | `null`, `police`, `slammed`, `paid`, `kicked`, `fight` |
| Void | `true` when the turn did not count, otherwise `false` |

Invalid input returns HTTP 400. Playing another turn after an ending returns HTTP 409.

If GPT-6.2 Sol takes more than eight seconds, the request fails or its reply fails validation, the turn is void. The response has `void: true`, `score: null`, the line "What?" with the `suspicious` emotion, and the state exactly as it was sent. The turn does not count.

The frontend's 15-second deadline runs from submission to the start of playback. Keep the old state until playback starts. If the deadline expires, discard the response and queued audio. The next request can continue from the old state because the server calculates each turn from the state it receives.

A player's line ends after 3 seconds of silence or 15 seconds in total.

Show `line` as subtitles and send `{ stage, text: line }` to `POST /api/tts` to receive the generated WAV. Use the stage at submission time. The response that opens the door still uses Javert, then the following turn uses 06. The integrated frontend handles voice playback in `web/game.mjs` and animation in `web/scenes.mjs`. Included effects live alongside their scenes under `web/media/`.

## Test the endings

Run `node server/rules.test.js` to test the rules alone. Run `npm test` to also test the turn endpoint with simulated provider responses. The tests cover every ending, score clamping, model output validation, timeouts and logging.

| Ending | Test route (scores per turn) |
| --- | --- |
| Door opens | A score of 40 on the first turn reaches 70 trust. |
| `paid` | Open the door, then score 20 and 25 to reach 85 fear. |
| `police` | Threaten forced entry twice with the door still closed. Wang gives his unit number before C07 starts. |
| `fight` | Open the door, then directly insult Wang on two consecutive valid turns. |

Act 1 continues regardless of low trust or elapsed turns. Act 2 starts at 40 fear.

Each turn adds a line to `logs/turns.jsonl` with a timestamp. Use `score`, `rawScore`, `trustBefore`, `trustAfter`, `fearBefore`, `fearAfter`, `events` and `ending` to trace a playtest. `rawScore` is what the model returned before clamping. If the NPC keeps saying "What?", check `fallbackReason`. The values `missing_key`, `http_401`, `timeout` and `invalid_output` indicate a missing key, rejected credentials, an expired request and an invalid reply respectively. `elapsedMs` measures backend judgment time. Measure asset loading and playback separately.

## Game data and models

- Change score ranges, thresholds and turn limits in `data/rules.json`. Edit the character in `data/npc.json`. Edit the dialogue and scoring instructions in `data/prompt.txt`.
- `data/npc.json` also keeps voice notes: `emotionInstructions` has a `closed` set for Act 1 and an `open` set for Act 2. Use them as the brief when recording or choosing clips.
- The dialogue service calls `gpt-6.2-sol` via OpenAI Chat Completions with low reasoning effort and JSON output. It returns the assessment, supporting quote, subtitle and emotion in one call. Set `DIALOGUE_MODEL` in `.env` to try another model. [GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol)
