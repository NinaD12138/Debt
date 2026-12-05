"""NPC 3-07 voice v2: one VoxCPM2 model, a reference voice per door state, plus a performance instruction."""
import argparse
import subprocess
import tempfile
from pathlib import Path

import mlx.core as mx
from mlx_audio.tts.utils import load_model
import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent

# Approved speaking rate: every line is sped up 1.3x after synthesis (pitch unchanged, via ffmpeg atempo).
SPEED = 1.3

# Door state -> reference voice (timbre)
REFERENCE = {
    "closed": ROOT / "reference/closed-identity.wav",
    "open": ROOT / "reference/open-identity.wav",
}

# (door state, style) -> performance instruction. These four were approved by listening.
STYLE = {
    ("closed", "fierce"): "an annoyed, loud, gruff man shouting through a door, bossy and impatient, heavy stress on words",
    ("closed", "impatient"): "a rude, arrogant middle-aged man yelling, irritated, barking",
    ("open", "nervous"): "a scared, nervous man caught off guard, trembling breathy voice, stammering, losing confidence, trailing off",
    ("open", "startled"): "panicked and flustered, voice shaking, quiet and timid, swallowing words",
}

# Approved demo lines and seeds, for reproduction checks.
DEMO = {
    "closed_fierce": ("closed", "fierce", "Yeah, I HEARD you the first time! What do you WANT?", 2),
    "closed_impatient": ("closed", "impatient", "Yeah, yeah, I heard you the first time. What do you want?!", 1),
    "open_nervous": ("open", "nervous", "Y-yeah... w-well... I, uh... I don't— I don't keep that kind of cash in the house...", 1),
    "open_startled": ("open", "startled", "Oh! Uh— h-hi... Yeah... well... I don't, um... I don't keep that kind of cash... in the house. Heh...", 2),
}


def render(model, door, style, text, seed=None):
    """Return (audio float32 mono, sample_rate) for one line."""
    if seed is not None:
        mx.random.seed(seed)
    chunks = list(model.generate(
        text=text.strip(),
        ref_audio=str(REFERENCE[door]),
        instruct=STYLE[(door, style)],
        inference_timesteps=10,
        cfg_value=2.0,
        max_tokens=300,
    ))
    if not chunks:
        raise RuntimeError("The model produced no audio.")
    rate = chunks[0].sample_rate
    audio = np.concatenate([np.asarray(c.audio).reshape(-1) for c in chunks])
    audio = audio * (0.95 / max(1e-6, float(np.abs(audio).max())))
    return speed_up(audio, rate), rate


def speed_up(audio, rate, speed=SPEED):
    """Speed up speech without changing pitch (ffmpeg atempo). Returns float32 mono."""
    if speed == 1.0:
        return audio
    with tempfile.TemporaryDirectory() as tmp:
        src, dst = Path(tmp) / "in.wav", Path(tmp) / "out.wav"
        sf.write(src, audio, rate, subtype="PCM_16")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-af", f"atempo={speed}", str(dst)], check=True)
        out, _ = sf.read(dst, dtype="float32")
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--model", type=Path, required=True, help="Local VoxCPM2 model directory")
    p.add_argument("--out", type=Path, required=True, help="Output WAV, or a directory with --demo")
    p.add_argument("--door", choices=["closed", "open"])
    p.add_argument("--style", choices=["fierce", "impatient", "nervous", "startled"])
    p.add_argument("--text")
    p.add_argument("--seed", type=int)
    p.add_argument("--demo", action="store_true", help="Re-render the four approved demos")
    a = p.parse_args()
    model = load_model(a.model)
    if a.demo:
        a.out.mkdir(parents=True, exist_ok=True)
        for name, (door, style, text, seed) in DEMO.items():
            audio, rate = render(model, door, style, text, seed)
            sf.write(a.out / f"{name}.wav", audio, rate, subtype="PCM_16")
            print(name, f"{len(audio)/rate:.2f}s")
        return
    if not (a.door and a.style and a.text):
        p.error("--door, --style and --text are required without --demo")
    audio, rate = render(model, a.door, a.style, a.text, a.seed)
    sf.write(a.out, audio, rate, subtype="PCM_16")
    print(a.out, f"{len(audio)/rate:.2f}s")


if __name__ == "__main__":
    main()
