"""Serve the local v2 voice timing page with a resident native audio.cpp model."""

import argparse
import ast
import base64
from contextlib import closing
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import os
from pathlib import Path
import re
import signal
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Event, Lock, Thread
from time import monotonic
import wave
from zipfile import BadZipFile, ZipFile, is_zipfile


PAGE = Path(__file__).resolve().parent
LOOPBACK = '127.0.0.1'
MODEL_ID = 'debt-v2-stream'
SAMPLE_RATE = 48_000
STYLES = ('closed_fierce', 'closed_impatient', 'open_nervous', 'open_startled')
OPEN_TEST_DELIVERY = (
    'a scared, nervous man caught off guard, with a trembling, breathy voice, losing confidence '
    'and trailing off, with short pauses and the hesitations written in the line'
)
WRITTEN_STUTTER = re.compile(
    r'\b([a-z])[-‐‑–—]\s*\1(?=[a-z])|\b([a-z]+)(?:\s*[-–—,…]\s*|\s+)\2\b',
    re.IGNORECASE,
)
STUTTER_WORD = re.compile(r"\b(?:yeah|I)\b(?!['’])", re.IGNORECASE)
ASSETS = {
    '/': ('index.html', 'text/html; charset=utf-8'),
    '/style.css': ('style.css', 'text/css; charset=utf-8'),
    '/player.js': ('player.js', 'text/javascript; charset=utf-8'),
}


def read_profile(package, scratch):
    with ZipFile(package) as archive:
        prefix = '3-07-voice-v2/'
        tree = ast.parse(archive.read(prefix + 'render.py'))
        values = {
            item.targets[0].id: ast.literal_eval(item.value)
            for item in tree.body
            if isinstance(item, ast.Assign) and isinstance(item.targets[0], ast.Name)
            and item.targets[0].id in ('DEMO', 'STYLE')
        }
        for stage in ('closed', 'open'):
            filename = f'{stage}-identity.wav'
            (scratch / filename).write_bytes(archive.read(prefix + 'reference/' + filename))
    return values


def free_port():
    with socket.socket() as sock:
        sock.bind((LOOPBACK, 0))
        return sock.getsockname()[1]


def with_short_stutter(text):
    if WRITTEN_STUTTER.search(text):
        return text
    match = STUTTER_WORD.search(text)
    if match is None:
        return text
    word = match.group()
    hesitation = f'{word}— {word}' if word.lower() == 'i' else f'{word[0]}-{word.lower()}'
    return text[:match.start()] + hesitation + text[match.end():]


def native_pcm(port, payload, timeout):
    with closing(http.client.HTTPConnection(LOOPBACK, port, timeout=timeout)) as connection:
        connection.request('POST', '/v1/tasks/stream', json.dumps(payload).encode(),
                           {'Content-Type': 'application/json'})
        with connection.getresponse() as response:
            if response.status != 200:
                raise RuntimeError(f'语音引擎响应 HTTP {response.status}。')
            complete = False
            for packet in response:
                if not packet.startswith(b'data: '):
                    continue
                if packet.strip() == b'data: [DONE]':
                    break
                message = json.loads(packet[6:])
                if message.get('type') == 'error':
                    raise RuntimeError(message['error']['message'])
                if message.get('type') == 'task.stream.done':
                    complete = True
                    continue
                event = message.get('event', {})
                audio_items = [item['audio'] for item in event.get('named_audio_outputs', [])]
                if event.get('audio'):
                    audio_items.insert(0, event['audio'])
                for audio in audio_items:
                    with wave.open(io.BytesIO(base64.b64decode(audio, validate=True)), 'rb') as wav:
                        if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (1, 2, SAMPLE_RATE):
                            raise RuntimeError('语音引擎返回了不支持的音频格式。')
                        pcm = wav.readframes(wav.getnframes())
                        if len(pcm) != 2 * wav.getnframes():
                            raise RuntimeError('语音引擎的 WAV 数据不完整。')
                        if pcm:
                            yield pcm
            if not complete:
                raise RuntimeError('语音引擎在完成前中断。')


class ResidentEngine:
    def __init__(self, scratch, args):
        self.scratch = scratch
        self.profile = read_profile(args.package, scratch)
        self.port = free_port()
        self.ready = Event()
        self.stopping = Event()
        self.busy = Lock()
        self.error = None
        self.startup_timeout = 180 if args.backend == 'cpu' else 60
        self.audio_timeout = 180 if args.backend == 'cpu' else 40
        config = scratch / 'server.json'
        settings = {
            'host': LOOPBACK, 'port': self.port, 'backend': args.backend, 'threads': args.threads, 'ui': False,
            'lazy_load': False, 'idle_unload_ms': 0,
            'models': [{'id': MODEL_ID, 'family': 'voxcpm2', 'task': 'tts', 'path': str(args.model),
                        'mode': 'streaming', 'session_options': {'voxcpm2.prompt_cache_slots': 2}}],
        }
        if args.device is not None:
            settings['device'] = args.device
        config.write_text(json.dumps(settings), encoding='utf-8')
        with (scratch / 'engine.log').open('w') as log:
            self.process = subprocess.Popen([str(args.engine), '--config', str(config)],
                                            cwd=args.engine.parent, stdout=log, stderr=log)

    def state(self):
        error = self.error
        if not error and self.process.poll() is not None:
            error = '语音引擎已退出。'
        state = {'ready': not error and self.ready.is_set(),
                 'presets': {name: {'text': self.profile['DEMO'][name][2]} for name in STYLES}}
        if error:
            state['error'] = error
        return state

    def packets(self, style, text, exact=False):
        stage, kind, _, seed = self.profile['DEMO'][style]
        instruction = self.profile['STYLE'][(stage, kind)]
        if style == 'open_nervous':
            instruction = OPEN_TEST_DELIVERY
            if not exact:
                text = with_short_stutter(text)
        return native_pcm(self.port, {'model': MODEL_ID, 'stream_format': 'sse', 'request': {
            'text': f'({instruction}){text}', 'voice_ref': str(self.scratch / f'{stage}-identity.wav'),
            'options': {'seed': seed, 'num_inference_steps': 10, 'guidance_scale': 2, 'max_tokens': 300,
                        'retry_badcase': False, 'stream_chunk_policy': 'grow', 'stream_frames_per_event': 4},
        }}, self.audio_timeout)

    def warm(self):
        try:
            deadline = monotonic() + self.startup_timeout
            while not self.stopping.is_set():
                if self.process.poll() is not None:
                    raise RuntimeError('语音引擎在启动时退出。')
                if monotonic() >= deadline:
                    raise RuntimeError('语音引擎启动超时。')
                try:
                    with closing(http.client.HTTPConnection(LOOPBACK, self.port, timeout=0.5)) as connection:
                        connection.request('GET', '/v1/models')
                        with connection.getresponse() as response:
                            if response.status == 200:
                                break
                except (OSError, http.client.HTTPException):
                    pass
                self.stopping.wait(0.1)
            for style in ('closed_fierce', 'open_nervous'):
                if self.stopping.is_set():
                    return
                if not sum(map(len, self.packets(style, 'Hey.'))):
                    raise RuntimeError('语音引擎预热时未生成声音。')
            self.ready.set()
        except Exception as error:
            if not self.stopping.is_set():
                self.error = str(error)
                print(f'Voice warm-up failed: {error}', flush=True)

    def close(self):
        self.stopping.set()
        self.process.terminate()
        try:
            self.process.wait(timeout=6)
        except subprocess.TimeoutExpired:
            self.process.kill()
            self.process.wait()


class ClientDisconnected(ConnectionError):
    pass


class Handler(BaseHTTPRequestHandler):
    timeout = 8

    def send_bytes(self, status, body, content_type):
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, status, body):
        self.send_bytes(status, json.dumps(body).encode(), 'application/json; charset=utf-8')

    def do_GET(self):
        route = self.path.partition('?')[0]
        if route == '/api/state':
            self.send_json(200, self.server.engine.state())
        elif route in ASSETS:
            filename, content_type = ASSETS[route]
            try:
                data = (PAGE / filename).read_bytes()
            except FileNotFoundError:
                self.send_json(404, {'error': '页面资源未找到。'})
                return
            self.send_bytes(200, data, content_type)
        else:
            self.send_json(404, {'error': '页面资源未找到。'})

    def do_POST(self):
        if self.path != '/api/speech':
            self.send_json(404, {'error': '语音接口未找到。'})
            return
        if self.headers.get_content_type() != 'application/json':
            self.send_json(415, {'error': '请发送 JSON 请求。'})
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 16_384:
                raise ValueError('Invalid request size')
            body = json.loads(self.rfile.read(length))
            style, text = (body.get('style'), body.get('text')) if isinstance(body, dict) else (None, None)
            if style not in STYLES or not isinstance(text, str) or not 0 < len(text.strip()) <= 1000 or '\x00' in text:
                raise ValueError('Invalid style or text')
        except (ValueError, TimeoutError):
            self.send_json(400, {'error': '请选择一种声音，并输入 1 到 1000 个字符的台词。'})
            return

        engine = self.server.engine
        state = engine.state()
        if not state['ready']:
            self.send_json(503, {'error': state.get('error', '语音引擎正在预热。')})
            return
        if not engine.busy.acquire(blocking=False):
            self.send_json(429, {'error': '语音引擎正在生成另一条台词。'})
            return

        def emit(body):
            try:
                self.wfile.write(json.dumps(body, separators=(',', ':')).encode() + b'\n')
                self.wfile.flush()
            except OSError as error:
                raise ClientDisconnected from error

        try:
            self.send_response(200)
            self.send_header('Content-Type', 'application/x-ndjson; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            sent_audio = False
            with closing(engine.packets(style, text.strip(), exact=body.get('exact') is True)) as packets:
                for pcm in packets:
                    emit({'type': 'pcm', 'audio': base64.b64encode(pcm).decode('ascii')})
                    sent_audio = True
            if not sent_audio:
                raise RuntimeError('语音引擎没有生成音频。')
            emit({'type': 'done'})
        except ClientDisconnected:
            pass
        except Exception as error:
            try:
                emit({'type': 'error', 'message': str(error)})
            except ClientDisconnected:
                pass
        finally:
            engine.busy.release()


class LocalServer(ThreadingHTTPServer):
    daemon_threads = False


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--engine', type=Path, required=True, help='Path to audiocpp_server or audiocpp_server.exe.')
    cli.add_argument('--model', type=Path, required=True, help='Path to voxcpm2-q8_0.gguf.')
    cli.add_argument('--package', type=Path, required=True, help='Path to the approved v2 handoff ZIP.')
    cli.add_argument('--backend', choices=('metal', 'cuda', 'cpu'),
                     default='metal' if sys.platform == 'darwin' else 'cpu',
                     help='Match the backend of the native bundle. Defaults to Metal on macOS, CPU elsewhere.')
    cli.add_argument('--threads', type=int, default=4, help='Number of worker threads. Defaults to 4.')
    cli.add_argument('--device', type=int, help='Optional Metal or CUDA device index.')
    cli.add_argument('--port', type=int, default=8073)
    args = cli.parse_args()
    if not 1 <= args.port <= 65535:
        cli.error('--port must be between 1 and 65535.')
    if args.threads < 1:
        cli.error('--threads must be positive.')
    if args.device is not None and (args.device < 0 or args.backend == 'cpu'):
        cli.error('--device must be a nonnegative index and requires Metal or CUDA.')
    for name in ('engine', 'model', 'package'):
        path = getattr(args, name).expanduser().resolve()
        if not path.is_file():
            cli.error(f'--{name} must name an existing local file.')
        setattr(args, name, path)
    if os.name != 'nt' and not os.access(args.engine, os.X_OK):
        cli.error('--engine must be executable.')
    try:
        with args.model.open('rb') as model:
            if model.read(4) != b'GGUF':
                cli.error('--model must be a GGUF file.')
        if not is_zipfile(args.package):
            cli.error('--package must be the v2 handoff ZIP.')
    except OSError as error:
        cli.error(str(error))

    stopping = Event()

    def stop(_signum, _frame):
        stopping.set()

    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)
    with TemporaryDirectory(prefix='debt-v2-page-') as path, LocalServer((LOOPBACK, args.port), Handler) as server:
        server.timeout = 0.25
        try:
            server.engine = ResidentEngine(Path(path), args)
        except (BadZipFile, KeyError, OSError, SyntaxError, ValueError) as error:
            cli.error(f'Could not start the local voice engine: {error}')
        warmup = Thread(target=server.engine.warm)
        try:
            warmup.start()
            print(f'http://{LOOPBACK}:{args.port}/', flush=True)
            while not stopping.is_set():
                server.handle_request()
        finally:
            server.engine.close()
            if warmup.ident is not None:
                warmup.join()


if __name__ == '__main__':
    main()
