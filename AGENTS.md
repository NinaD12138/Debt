# Debt development guidelines

- Developer A owns the frontend in `web/`, including the HTML, CSS, JavaScript and game assets. Use placeholders until the assets arrive. Developer B owns `server/`, `data/`, the API and the tests.
- Use English for player-facing dialogue, model instructions, API fields, documentation and tests.
- Run the server on Node.js 20 or later with Express. The project uses ES modules (`"type": "module"`), so write `import` and `export`, not `require`. Use `npm install`, `npm start` and `npm test` during development.
- Each live turn calls GPT-6.2 Sol once for `score`, `line` and `emotion`. `emotion` is one of `suspicious`, `calm`, `scared` or `angry`. The pure function `step(state, score, rules)` in `server/rules.js` reads `data/rules.json`, clamps the score and calculates trust, fear, stage changes, events and endings. The model never decides an outcome.
- A game lasts at most 10 turns. Act 1 (door closed) lasts at most 3 turns and scores trust from -20 to +40 per turn: starts at 30 and opens the door at 70 or higher, below 25 calls the police, and 3 turns without opening ends in `slammed`. Act 2 (door open) scores fear from 0 to 30 per turn: starts at 40 and reaches 85 or higher for `paid`, below 15 after 3 turns of Act 2 calls the police, and reaching turn 10 ends in `kicked`.
- The state is `{ stage, turn, stageTurn, trust, fear, ending, history }`. `history` keeps the last 20 lines. If the model times out or returns invalid output, the turn is void: the response has `void: true`, the line "What?" and the unchanged state.
- `data/npc.json` holds the persona and the voice settings. `emotionInstructions` has a `closed` set for Act 1 and an `open` set for Act 2, one description per emotion. The stage always comes from the game state.
- Follow the API contract in the README. The frontend handles microphone and keyboard input, a filler after 700 ms, audio playback, the 15-second turn deadline and restarting the game. A player's line ends after 3 seconds of silence or 15 seconds in total.
- Store keys in the local `.env`. Keep credentials, installed dependencies and playtest logs out of commits.
- The one-day build covers two acts and four endings: `police`, `slammed`, `paid` and `kicked`. Test a complete game with text and voice, and measure the time from the end of the player's line to the start of the NPC's reply.
