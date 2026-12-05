# 3-07 v2 voice timing preview

This is the standalone browser preview used to approve 3-07's revised delivery. It runs on loopback and leaves the game's API untouched. Use the team's existing v2 handoff ZIP for reference audio.

Requirements are Python 3.10+, the audio.cpp v0.9.7 native server bundle for your platform, and `voxcpm2-q8_0.gguf`. Use Metal on the Apple Silicon showcase Mac. For Windows, use the equivalent CUDA bundle with a compatible NVIDIA GPU and driver, or the CPU bundle for compatibility testing.

From the repository root on the showcase Mac:

```sh
python3 voice/v2-preview/server.py --engine "/path/to/audiocpp_server" --model "/path/to/voxcpm2-q8_0.gguf" --package "/path/to/3-07-voice-v2-handoff.zip" --backend metal
```

On Windows, run the same command with `py -3` or `python`, the path to `audiocpp_server.exe`, and `--backend cuda` or `--backend cpu`.

Open [the local preview](http://127.0.0.1:8073/), wait for the warmup indicator, and paste a line. The timing starts at Send and covers local TTS and playback buffering. The approved free-text preview uses a breathy, nervous delivery at its natural rate and adds at most one brief written hesitation. Stop the server with Ctrl+C.
