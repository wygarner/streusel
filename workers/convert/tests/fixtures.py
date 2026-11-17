"""Synthesized test audio. Never use commercial recordings in tests (bootstrap guide §9.3)."""

import numpy as np

SR = 44100
BPM = 120
BASS_NOTES = [36, 36, 43, 41]  # C2 C2 G2 F2, one per bar


def hz(midi: int) -> float:
    return 440.0 * 2 ** ((midi - 69) / 12)


def synth_track(seconds: float = 8.0, drums: bool = True, bass: bool = True) -> np.ndarray:
    """A 120 BPM loop: kick on 1 and 3, snare on 2 and 4, eighth-note hats, a bass note per beat."""
    rng = np.random.default_rng(0)
    n = int(SR * seconds)
    mix = np.zeros(n, dtype=np.float32)
    beat = SR * 60 // BPM

    def add(sig, at):
        end = min(n, at + len(sig))
        mix[at:end] += sig[: end - at]

    t_kick = np.arange(int(0.25 * SR)) / SR
    kick = np.sin(2 * np.pi * (50 + 80 * np.exp(-t_kick * 30)) * t_kick) * np.exp(-t_kick * 12)
    # A snare is a pitched body (~200 Hz) plus a noise rattle; a hi-hat is short, quiet noise.
    t_snare = np.arange(int(0.15 * SR)) / SR
    snare = 0.5 * np.sin(2 * np.pi * 200 * t_snare) * np.exp(
        -t_snare * 25
    ) + 0.3 * rng.standard_normal(len(t_snare)) * np.exp(-t_snare * 30)
    hat = rng.standard_normal(int(0.04 * SR)) * np.exp(-np.arange(int(0.04 * SR)) / SR * 120) * 0.15
    tb = np.arange(beat) / SR
    for b in range(n // beat):
        s = b * beat
        if drums:
            add(kick if b % 2 == 0 else snare, s)
            add(hat, s)
            add(hat, s + beat // 2)
        if bass:
            midi = BASS_NOTES[(b // 4) % len(BASS_NOTES)]
            add(0.35 * np.sin(2 * np.pi * hz(midi) * tb) * np.exp(-tb * 3), s)
    mix /= np.abs(mix).max() * 1.1
    return np.stack([mix, mix], axis=1)
