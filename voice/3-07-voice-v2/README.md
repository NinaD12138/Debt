# NPC 3-07 语音包 v2

取代 v1（`3-07-voice-v1-handoff.zip`）。v1 的两个问题：隔门棒读、开门后太自信。v2 已经试听通过。

## 和 v1 比改了什么

| | v1 | v2 |
|---|---|---|
| 隔门引擎 | Pocket TTS `javert`，没法加表演 | VoxCPM2，用 javert 的声音做参考，加「凶 / 不耐烦」的表演指令 |
| 开门后引擎 | VoxCPM2 接着一句合成的引子往下说（引子本身说得太稳） | VoxCPM2，用 06 的声音做参考，加「慌 / 吓到」的表演指令，不再用引子 |
| 台词 | 原句，没有结巴 | 开门后台词里写进结巴、重复、「uh / um」 |
| 语速 | 原速 | 全部加快到 **1.3 倍**（音高不变，合成后用 ffmpeg `atempo` 处理） |

现在两种状态共用**一个模型**（VoxCPM2）。门一开只换两样：参考声音（`reference/` 里的两段）和表演指令（`render.py` 的 `STYLE`）。

## 验收音频（试听选定的四条）

| 时机 | 风格 | 文件 |
|---|---|---|
| 门关着 | 凶 fierce | `demo/closed_fierce.wav` |
| 门关着 | 不耐烦 impatient | `demo/closed_impatient.wav` |
| 门开着 | 慌 nervous | `demo/open_nervous.wav` |
| 门开着 | 吓到 startled | `demo/open_startled.wav` |

四条都已经是 1.3 倍速。`render.py --demo` 用固定随机种子重新生成这四条，已经验证音频采样和 `demo/` 里的文件**完全一致**。

## 怎么接进游戏

1. 门关着用 `door="closed"`，门开着用 `door="open"`。
2. 风格先这样选：
   - 隔门时，玩家在催、在质问，用 `fierce`；其他时候用 `impatient`。
   - 刚开门的第一句用 `startled`，之后用 `nervous`。
3. Luna 先写完一整句，再交给 `render(model, door, style, text)`。模型启动时只加载一次。
4. `render()` 会自动加速到 1.3 倍（`SPEED`），所以运行环境里要装 ffmpeg。

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python render.py --model /path/to/VoxCPM2-4bit --demo --out ./check
.venv/bin/python render.py --model /path/to/VoxCPM2-4bit --door open --style nervous --text "I— I get paid Friday, okay?" --out line.wav
```

模型用 [mlx-community/VoxCPM2-4bit](https://huggingface.co/mlx-community/VoxCPM2-4bit/tree/dc9e5c187858da5f4a13dc4c247e297339216381)，和 v1 同一个版本。

## 给 Luna 的人设补充（必须加）

开门后的慌，一半靠台词。台词写得顺，声音就慌不起来。在人物提示词末尾加上 `luna_prompt_addendum.txt` 里的那段。

## 还没验证的

- **延迟**：v1 的隔门用 Pocket，很快。v2 的隔门换成了 VoxCPM2，首声会比 Pocket 慢，要实测。
- **Windows**：只在 Apple Silicon 上跑过。
- **吓到那条比较长**（1.3 倍速后约 9 秒）：开头的「Oh, uh」拖得久。实时对话里要是嫌慢，第一句也可以用 `nervous`。

## 来源

`reference/closed-identity.wav` 是 Kyutai Pocket TTS `javert` 声音的合成样本（CC BY 4.0，再分发时保留署名）。`reference/open-identity.wav` 是本项目原创合成的 06 声音。
