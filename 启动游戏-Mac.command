#!/bin/zsh
set -eu
cd "${0:A:h}"
runtime="$PWD/.voice-runtime"
export PATH="$runtime/node/bin:$runtime/studio/ffmpeg:$PATH"
node="$runtime/node/bin/node"
python="$runtime/studio/python/bin/python3"
engine="$runtime/vox/audiocpp_server"
model="$runtime/vox/voxcpm2-q8_0.gguf"

case "${1:-}" in
  --render)
    shift
    export HF_HUB_OFFLINE=1
    exec "$python" -I voice/3-07-voice-v2/render.py --model "$runtime/studio/VoxCPM2-4bit" "$@"
    ;;
  --preview)
    print '3-07 语音预览：http://127.0.0.1:8073/'
    exec "$python" -I voice/v2-preview/server.py --engine "$engine" --model "$model" \
      --backend metal --package voice/3-07-voice-v2-handoff.zip
    ;;
esac

export PORT="${PORT:-3958}"
export DEBT_VOX_SERVER_PORT="${DEBT_VOX_SERVER_PORT:-8396}"
url="http://127.0.0.1:$PORT"
voice_url="http://127.0.0.1:$DEBT_VOX_SERVER_PORT"
game_ready() {
  curl -fsS --max-time 2 "$url/api/rules" 2>/dev/null |
    "$node" -e 'try { const r=JSON.parse(require("node:fs").readFileSync(0)); process.exit(r.stage1 && r.stage2 ? 0 : 1) } catch { process.exit(1) }'
}
voice_ready() {
  curl -fsS --max-time 2 "$voice_url/v1/models" 2>/dev/null |
    "$node" -e 'try { const r=JSON.parse(require("node:fs").readFileSync(0)); process.exit(r.data.some(m=>m.id==="debt-06" && m.loaded) ? 0 : 1) } catch { process.exit(1) }'
}
open_game() {
  print "游戏地址：$url/"
  if [[ "${DEBT_NO_OPEN:-0}" != 1 ]]; then /usr/bin/open "$url/"; fi
}
if game_ready; then open_game; exit 0; fi

voice_pid=''
game_pid=''
cleanup() {
  if [[ -n "$game_pid" ]]; then kill "$game_pid" 2>/dev/null || true; fi
  if [[ -n "$voice_pid" ]]; then kill "$voice_pid" 2>/dev/null || true; fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP
mkdir -p logs
if ! voice_ready; then
  "$engine" --config voice/audiocpp-server.json --host 127.0.0.1 --backend metal \
    --port "$DEBT_VOX_SERVER_PORT" >logs/mac-voice.log 2>&1 &
  voice_pid=$!
  for ((i=0;i<120;i++)); do
    if ! kill -0 "$voice_pid" 2>/dev/null; then print -u2 '语音引擎启动失败，请查看 logs/mac-voice.log'; exit 1; fi
    if voice_ready; then break; fi
    sleep 0.5
  done
  if ! voice_ready; then print -u2 '语音模型未就绪，请查看 logs/mac-voice.log'; exit 1; fi
fi
"$node" server/index.js &
game_pid=$!
for ((i=0;i<40;i++)); do
  if ! kill -0 "$game_pid" 2>/dev/null; then wait "$game_pid"; exit 1; fi
  if game_ready; then open_game; wait "$game_pid"; exit 0; fi
  sleep 0.25
done
print -u2 '游戏服务启动超时。'
exit 1
