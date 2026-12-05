const ui = {
  engine: document.querySelector("#engine-status"),
  form: document.querySelector("#speech-form"),
  line: document.querySelector("#line"),
  send: document.querySelector("#send"),
  stop: document.querySelector("#stop"),
  status: document.querySelector("#run-status"),
  first: document.querySelector("#first-chunk"),
  started: document.querySelector("#started"),
  generated: document.querySelector("#generated"),
  gaps: document.querySelector("#gaps"),
  history: document.querySelector("#runs"),
  historyWrap: document.querySelector("#history-wrap"),
  emptyHistory: document.querySelector("#empty-history"),
};

const sampleRate = 48000;
const prefillSamples = sampleRate * 0.8;
let ready = false;
let activeRun;
let audioContext;

const seconds = (ms) => ms == null ? "—" : (ms / 1000).toFixed(2) + " 秒";

function updateControls() {
  ui.line.disabled = Boolean(activeRun);
  ui.send.disabled = !ready || Boolean(activeRun) || !ui.line.value.trim();
  ui.stop.hidden = !activeRun;
}

function showStatus(text, error = false) {
  ui.status.textContent = text;
  ui.status.dataset.error = String(error);
}

async function checkEngine() {
  try {
    const response = await fetch("/api/state", { cache: "no-store" });
    if (!response.ok) throw new Error("暂时连不上语音服务。页面会自动重试。");
    const state = await response.json();
    ready = state.ready;
    if (!ready) {
      ui.engine.dataset.state = state.error ? "error" : "waiting";
      ui.engine.textContent = state.error ? "引擎启动失败" : "正在预热引擎";
      if (state.error) showStatus(state.error, true);
      updateControls();
      setTimeout(checkEngine, 900);
      return;
    }
    ui.engine.dataset.state = "ready";
    ui.engine.textContent = "引擎已预热";
    updateControls();
    showStatus("输入台词后点发送。");
  } catch (error) {
    ready = false;
    ui.engine.dataset.state = "error";
    ui.engine.textContent = "语音服务未连接";
    showStatus(error.message, true);
    updateControls();
    setTimeout(checkEngine, 1000);
  }
}

function display(run) {
  ui.first.textContent = seconds(run.firstChunk);
  ui.started.textContent = seconds(run.audibleMs);
  ui.generated.textContent = seconds(run.generated);
  ui.gaps.textContent = run.startedAt == null ? "—" : String(run.gaps) + " 次";
}

function appendHistory(run) {
  const row = document.createElement("tr");
  row.title = run.text;
  for (const value of [run.text, seconds(run.firstChunk), seconds(run.audibleMs),
    seconds(run.generated), String(run.gaps) + " 次"]) {
    const cell = document.createElement("td");
    cell.textContent = value;
    row.append(cell);
  }
  ui.history.prepend(row);
  if (ui.history.rows.length > 8) ui.history.deleteRow(-1);
  ui.historyWrap.hidden = false;
  ui.emptyHistory.hidden = true;
}

function finish(run, status, error = false) {
  clearInterval(run.clock);
  if (activeRun === run) {
    activeRun = undefined;
    updateControls();
    showStatus(status, error);
  }
}

function interrupt(run) {
  run.controller.abort();
  for (const node of run.sources) node.stop();
  run.sources.clear();
}

function updatePlaybackClock(run) {
  if (run.audibleMs == null && run.firstSound != null) {
    const timestamp = audioContext.getOutputTimestamp?.();
    if (timestamp && timestamp.performanceTime > 0) {
      if (timestamp.contextTime >= run.firstSound) {
        run.audibleMs = Math.max(0, timestamp.performanceTime
          + (run.firstSound - timestamp.contextTime) * 1000 - run.clickedAt);
      }
    } else if (audioContext.currentTime >= run.firstSound) {
      run.audibleMs = performance.now() - run.clickedAt;
    }
  }
  display(run);
  if (run.done && run.sources.size === 0) {
    appendHistory(run);
    finish(run, "播放完成。");
  }
}

function enqueue(run, encoded) {
  const bytes = atob(encoded);
  const byteCount = bytes.length + Number(run.leftover != null);
  const audio = new Float32Array(Math.floor(byteCount / 2));
  let next = 0;
  for (let offset = 0; offset < bytes.length; offset++) {
    const value = bytes.charCodeAt(offset);
    if (run.leftover == null) {
      run.leftover = value;
    } else {
      const sample = run.leftover | (value << 8);
      audio[next++] = (sample >= 32768 ? sample - 65536 : sample) / 32768;
      run.leftover = undefined;
    }
  }
  if (!audio.length) return;
  run.pending.push(audio);
  run.pendingSamples += audio.length;
}

function schedule(run) {
  if (!run.pendingSamples) return;
  if (!run.done && run.startedAt == null && run.pendingSamples < prefillSamples) return;

  const now = audioContext.currentTime;
  const earliest = now + 0.025;
  const playbackStart = run.scheduledUntil != null && run.scheduledUntil > now + 0.008
    ? run.scheduledUntil : earliest;
  if (run.scheduledUntil != null && playbackStart - run.scheduledUntil > 0.03) run.gaps++;
  if (run.startedAt == null) {
    run.startedAt = playbackStart;
    showStatus(run.done ? "生成完成，正在播放。" : "正在播放，后续音频继续生成。");
  }

  const audio = audioContext.createBuffer(1, run.pendingSamples, sampleRate);
  const channel = audio.getChannelData(0);
  let offset = 0;
  for (const pcm of run.pending) {
    channel.set(pcm, offset);
    offset += pcm.length;
  }
  if (run.firstSound == null) {
    const audibleIndex = channel.findIndex((sample) => Math.abs(sample) >= 0.012);
    if (audibleIndex >= 0) run.firstSound = playbackStart + audibleIndex / sampleRate;
  }
  run.pending = [];
  run.pendingSamples = 0;

  const source = audioContext.createBufferSource();
  source.buffer = audio;
  source.connect(audioContext.destination);
  run.sources.add(source);
  source.addEventListener("ended", () => {
    run.sources.delete(source);
    source.disconnect();
    if (activeRun === run) updatePlaybackClock(run);
  }, { once: true });
  source.start(playbackStart);
  run.scheduledUntil = playbackStart + audio.duration;
}

async function readSpeech(run) {
  const response = await fetch("/api/speech", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ style: "open_nervous", text: run.text }),
    signal: run.controller.signal,
  });
  if (!response.ok) {
    const failure = await response.json().catch(() => ({}));
    throw new Error(failure.error || "语音生成遇到问题。");
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let tail = "";
  try {
    while (true) {
      const packet = await reader.read();
      if (packet.done) break;
      const lines = (tail + packet.value).split("\n");
      tail = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        const message = JSON.parse(line);
        if (message.type === "error") throw new Error(message.message);
        if (message.type === "pcm") {
          if (run.firstChunk == null) {
            run.firstChunk = performance.now() - run.clickedAt;
            showStatus("已收到首批音频，正在缓冲。");
          }
          enqueue(run, message.audio);
        }
        if (message.type === "done") {
          run.done = true;
          run.generated = performance.now() - run.clickedAt;
          if (run.firstChunk == null || run.leftover != null) throw new Error("引擎返回的音频不完整。");
        }
      }
      schedule(run);
      display(run);
    }
  } finally {
    reader.releaseLock();
  }
  if (!run.done) throw new Error("音频连接提前断开，可以重试。");
}

async function play() {
  const text = ui.line.value.trim();
  if (!ready || activeRun || !text) return;
  const run = {
    text,
    clickedAt: performance.now(),
    controller: new AbortController(),
    pending: [],
    pendingSamples: 0,
    sources: new Set(),
    gaps: 0,
  };
  activeRun = run;
  showStatus("正在合成…");
  display(run);
  updateControls();
  try {
    audioContext ??= new AudioContext({ latencyHint: "interactive" });
    await audioContext.resume();
    if (activeRun !== run) return;
    run.clock = setInterval(() => updatePlaybackClock(run), 25);
    await readSpeech(run);
  } catch (error) {
    if (activeRun !== run) return;
    interrupt(run);
    finish(run, error.message, true);
  }
}

ui.line.addEventListener("input", updateControls);
ui.form.addEventListener("submit", (event) => {
  event.preventDefault();
  play();
});
ui.stop.addEventListener("click", () => {
  if (!activeRun) return;
  interrupt(activeRun);
  finish(activeRun, "已停止。");
});
checkEngine();
