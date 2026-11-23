"""The conversion pipeline: probe → separate stems → transcribe → note events, plus song structure.

Imports the ML stack lazily: it exists only in the Linux image (the `ml` extra).
Thresholds here were tuned on synthesized fixtures only; see tests/test_ml.py.
"""

import io
import json
import logging
import subprocess
import tempfile
import warnings
from collections.abc import Callable
from contextlib import contextmanager, redirect_stdout
from functools import cache
from pathlib import Path

from streusel_convert.pipeline import ConversionError, TooLong

# Keep the production-proven four-stem model. The experimental htdemucs_6s model exceeded #66's
# CPU stop rule by more than 5x; #81 tracks profiling it and optional GPU execution. Vocals remain
# separated so they don't bleed into the instruments, but are never transcribed.
SEPARATION_MODEL = "htdemucs"
PITCHED_STEMS = ("bass", "other")
# Stems quieter than this (RMS, dBFS) are bleed, not instruments. The benchmark's vocal-free track
# still produced hundreds of "vocals" notes without this.
SILENT_STEM_DBFS = -38.0
# Basic Pitch notes below these are mostly ghost notes from bleed.
MIN_NOTE_AMPLITUDE = 0.35
MIN_NOTE_SECONDS = 0.06


class UnreadableAudio(ConversionError):
    code = "unsupported_format"


def probe_duration(path: Path) -> float:
    """Duration in seconds via ffprobe. Unreadable or zero-length audio is unsupported_format."""
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)],
        capture_output=True,
        text=True,
        timeout=30,
    )
    try:
        duration = float(json.loads(out.stdout)["format"]["duration"])
    except (KeyError, ValueError, json.JSONDecodeError) as e:
        raise UnreadableAudio() from e
    if duration <= 0:
        raise UnreadableAudio()
    return duration


def resolve_device(device: str) -> str:
    import torch

    if device == "auto":
        return "cuda" if torch.cuda.is_available() else "cpu"
    return device


@cache
def _separator(device: str, models_dir: Path):
    from demucs.api import Separator

    checkpoint_dir = models_dir / "demucs" / "hybrid_transformer"
    return Separator(model=SEPARATION_MODEL, repo=checkpoint_dir, device=device, progress=False)


@cache
def _pitch_model():
    # basic-pitch logs a warning per missing backend at import and prints per file: neither is a
    # JSON log line, so keep them out of the worker's output.
    with _quiet():
        from basic_pitch import ICASSP_2022_MODEL_PATH
        from basic_pitch.inference import Model

        return Model(ICASSP_2022_MODEL_PATH)


@contextmanager
def _quiet():
    root = logging.getLogger()
    level = root.level
    root.setLevel(logging.ERROR)
    try:
        with warnings.catch_warnings(), redirect_stdout(io.StringIO()):
            warnings.simplefilter("ignore")
            yield
    finally:
        root.setLevel(level)


def warmup() -> None:
    """Loads the Basic Pitch model that ships inside its package; never downloads Demucs."""
    _pitch_model()


def _dbfs(mono) -> float:
    import numpy as np

    rms = float(np.sqrt(np.mean(np.square(mono)))) if mono.size else 0.0
    return 20 * np.log10(rms) if rms > 0 else -np.inf


def transcribe_pitched(wav: Path, stem: str) -> list[dict]:
    model = _pitch_model()
    with _quiet():
        from basic_pitch.inference import predict

        _, _, events = predict(str(wav), model, minimum_note_length=MIN_NOTE_SECONDS * 1000)
    notes = []
    for start, end, pitch, amplitude, _bends in events:
        if amplitude < MIN_NOTE_AMPLITUDE or end - start < MIN_NOTE_SECONDS:
            continue
        notes.append(
            {
                "kind": "pitched",
                "stem": stem,
                "startSec": round(float(start), 4),
                "endSec": round(float(end), 4),
                "midi": int(pitch),
                "velocity": round(min(1.0, float(amplitude)), 3),
            }
        )
    return notes


# Drum classification works on the energy each hit *adds* (spectrum just after the onset minus
# just before it), so the tail of the previous hit doesn't count. Tuned on synthesized fixtures.
HIT_WINDOW_SECONDS = 0.04
KICK_MIN_LOW_RATIO = 0.5  # share of added energy below 150 Hz
KICK_MIN_RELATIVE_LOW = (
    0.25  # added low energy vs the loudest kick, so bleed under quiet hits isn't a kick
)
SNARE_MIN_BODY_RATIO = 0.25  # share of added energy in the 150-1000 Hz body


def _added_band_energy(mono, sample: int, sr: int) -> tuple[float, float, float]:
    """(low <150 Hz, body 150-1000 Hz, total) energy added at an onset."""
    import numpy as np

    w = int(HIT_WINDOW_SECONDS * sr)
    window = np.hanning(w)

    def power(x):
        return np.abs(np.fft.rfft(np.pad(x, (0, w - len(x))) * window)) ** 2

    added = np.maximum(
        power(mono[sample : sample + w]) - power(mono[max(0, sample - w) : sample]), 0
    )
    freqs = np.fft.rfftfreq(w, 1 / sr)
    return (
        float(added[freqs < 150].sum()),
        float(added[(freqs >= 150) & (freqs < 1000)].sum()),
        float(added.sum()),
    )


def classify_hits(bands: list[tuple[float, float, float]]) -> list[str]:
    """Kick if the hit adds loud low end, snare if it adds a mid body, otherwise hi-hat."""
    loudest_low = max((low for low, _, _ in bands), default=0.0) or 1.0
    hits = []
    for low, body, total in bands:
        total = total or 1.0
        if low / total > KICK_MIN_LOW_RATIO and low / loudest_low > KICK_MIN_RELATIVE_LOW:
            hits.append("kick")
        elif body / total > SNARE_MIN_BODY_RATIO:
            hits.append("snare")
        else:
            hits.append("hihat")
    return hits


def detect_drums(mono, sr: int) -> list[dict]:
    import librosa

    strength = librosa.onset.onset_strength(y=mono, sr=sr)
    onsets = librosa.onset.onset_detect(onset_envelope=strength, sr=sr, units="samples")
    if len(onsets) == 0:
        return []
    frames = librosa.samples_to_frames(onsets)
    peak = float(strength.max()) or 1.0
    kinds = classify_hits([_added_band_energy(mono, int(s), sr) for s in onsets])
    return [
        {
            "kind": "drum",
            "stem": "drums",
            "startSec": round(float(sample) / sr, 4),
            "hit": kind,
            "velocity": round(min(1.0, float(strength[min(frame, len(strength) - 1)]) / peak), 3),
        }
        for sample, frame, kind in zip(onsets, frames, kinds, strict=True)
    ]


def estimate_tempo(mono, sr: int) -> float | None:
    import librosa
    import numpy as np

    tempo, _beats = librosa.beat.beat_track(y=mono, sr=sr)
    value = float(np.atleast_1d(tempo)[0])
    return round(value, 2) if value > 0 else None


def convert(
    path: Path,
    *,
    max_seconds: int,
    device: str,
    models_dir: Path,
    on_stage: Callable[[str], None],
    on_event: Callable[[str], None] | None = None,
) -> tuple[float, dict]:
    import soundfile as sf

    from streusel_convert.structure import detect_structure

    duration = probe_duration(path)
    if duration > max_seconds:
        raise TooLong(duration)

    on_stage("separating")
    separator = _separator(resolve_device(device), models_dir)
    _origin, stems = separator.separate_audio_file(path)
    sr = separator.samplerate
    mono = {name: audio.mean(dim=0).numpy() for name, audio in stems.items()}

    on_stage("transcribing")
    notes: list[dict] = []
    with tempfile.TemporaryDirectory(prefix="streusel-") as tmp:
        for stem in PITCHED_STEMS:
            if _dbfs(mono[stem]) < SILENT_STEM_DBFS:
                continue
            wav = Path(tmp) / f"{stem}.wav"
            sf.write(wav, mono[stem], sr)
            notes += transcribe_pitched(wav, stem)
    drums_present = _dbfs(mono["drums"]) >= SILENT_STEM_DBFS
    if drums_present:
        notes += detect_drums(mono["drums"], sr)
    tempo_source = mono["drums"] if drums_present else sum(mono.values())
    tempo = estimate_tempo(tempo_source, sr)

    # Structure (#66) is part of the transcribing stage: no new stage, so no migration (E5).
    mix = sum(mono.values())
    kicks = [n["startSec"] for n in notes if n["kind"] == "drum" and n["hit"] == "kick"]
    structure = detect_structure(mix, sr, tempo, kick_times=kicks)
    if structure.fell_back and on_event is not None:
        on_event("structure_fallback")

    notes.sort(key=lambda n: n["startSec"])
    return duration, {
        "durationSec": round(duration, 3),
        "tempoBpm": tempo,
        "notes": notes,
        "downbeatSec": structure.downbeat_sec,
        # Stems can run a few ms past the probed duration: clamp, so no section ends after the song.
        "sections": [
            {**s, "endSec": min(s["endSec"], round(duration, 3))}
            for s in structure.sections
            if s["startSec"] < round(duration, 3)
        ],
    }
