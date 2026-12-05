# 在 Apple 芯片 Mac 上运行《讨债人》

解压完整包后，打开同一目录下的 **启动游戏-Mac.command**。启动器会加载 06 语音模型并打开游戏。默认游戏地址是 <http://127.0.0.1:3958/>。双击启动器前已经打开游戏的，可以继续当前一局。

游戏的文字对话和评分需要联网，并从启动环境或项目根目录的 `.env` 读取 `OPENAI_API_KEY`。换到另一台 Mac 时，可将 `.env.example` 复制为 `.env` 后填入自己的密钥。语音合成使用随包的本地模型。离线试玩入口是 <http://127.0.0.1:3958/?mock=1>，该模式按游戏原有设计使用模拟对白和浏览器语音。

## 正式游戏

| 部分 | 随包文件与用途 |
| --- | --- |
| 游戏服务 | Node.js 24.18.0 和工程锁定的 npm 依赖，已随包安装。 |
| 隔门对白 | Pocket TTS 原生程序、英文模型、分词器和 Javert 预设。NPC 答应开门的那句仍使用 Javert。 |
| 面对面对白 | audio.cpp v0.9.7 Apple Silicon / Metal、VoxCPM2 Q8_0、`voice/reference/06-identity.wav` 和 `06-cue.wav`。开门后的第一句使用 06。 |
| 游戏资源 | 已合并的前后端、动画、三下敲门音效、收据和回放。 |

启动器默认在本机 8396 端口运行常驻语音服务。它与 Node 服务一起启动。关闭启动器所在的终端会结束由它启动的服务。

## 试听和重新制作 v2 样音

团队提供的原包位于 `voice/3-07-voice-v2-handoff.zip`。四段验收样音和两段参考音可在 `voice/3-07-voice-v2/` 下直接打开。正式游戏使用上表中的两段式语音，v2 预览和样音制作各自使用交接包里的表演参数。

在工程目录的终端执行下面的命令，打开 <http://127.0.0.1:8073/> 可输入自己的台词试听。

```sh
./启动游戏-Mac.command --preview
```

下面的命令将交接包的四条样音重新生成到 `试听输出`。随包提供 Python 3.12.13、MLX 0.32.5、mlx-audio 0.6.9、SoundFile 0.14.0、FFmpeg 和交接包指定版本的 VoxCPM2 4-bit 模型。

```sh
./启动游戏-Mac.command --render --demo --out ./试听输出
```

## 下载来源

- Node.js 使用官方 macOS arm64 发行包。[Node.js v24.18.0](https://nodejs.org/dist/v24.18.0/)
- Pocket TTS 使用 Kyutai 官方二进制和英文预设模型，Javert 使用模型库自带的声音嵌入。模型署名及声音资料已随包放入 `.voice-runtime/pocket/`。[Pocket TTS Release](https://github.com/kyutai-labs/pocket-tts/releases/tag/v4.0.1) · [英文模型与预设](https://huggingface.co/kyutai/pocket-tts-without-voice-cloning)
- 正式游戏使用 Metal 版 audio.cpp 和项目所需的 Q8_0 权重。[audio.cpp v0.9.7](https://github.com/0xShug0/audio.cpp/releases/tag/v0.9.7) · [VoxCPM2 GGUF](https://huggingface.co/audio-cpp/audio.cpp-gguf/tree/main/VoxCPM2-GGUF)
- 样音制作使用交接包固定的 MLX 权重修订。FFmpeg 来自 darwin-arm64 二进制发行包。[VoxCPM2 4-bit](https://huggingface.co/mlx-community/VoxCPM2-4bit/tree/dc9e5c187858da5f4a13dc4c247e297339216381) · [FFmpeg 发行包](https://www.npmjs.com/package/@ffmpeg-installer/darwin-arm64)
