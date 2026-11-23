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


# A song form for structure detection (#66): sections of 8 bars at 120 BPM, each with its own chord
# progression (one chord per 2 bars) and drum pattern. Letters that repeat are identical.
FORM = "ABCBCDCE"
SECTION_BARS = 8
CHORDS = {  # root MIDI + triad quality
    "A": [(57, "m"), (53, ""), (48, ""), (55, "")],  # Am F C G
    "B": [(48, ""), (55, ""), (57, "m"), (53, "")],  # C G Am F
    "C": [(53, ""), (55, ""), (52, "m"), (57, "m")],  # F G Em Am
    "D": [(50, "m"), (55, ""), (48, ""), (57, "m")],  # Dm G C Am
    "E": [(57, "m"), (57, "m"), (53, ""), (53, "")],  # Am Am F F
}
# Drums per beat in a bar: (kick beats, snare beats, hats per beat)
DRUMS = {
    "A": ((0,), (), 0),
    "B": ((0, 2), (1, 3), 1),
    "C": ((0, 1, 2, 3), (1, 3), 2),
    "D": ((0,), (2,), 0),
    "E": ((), (), 0),
}


def synth_form(form: str = FORM, bars: int = SECTION_BARS, pickup_beats: int = 0) -> np.ndarray:
    """A song with the given form. `pickup_beats` of silence-free lead-in come before bar 1."""
    rng = np.random.default_rng(1)
    beat = SR * 60 // BPM
    bar = beat * 4
    lead = pickup_beats * beat
    n = lead + len(form) * bars * bar
    mix = np.zeros(n, dtype=np.float32)

    def add(sig, at):
        if at >= n:
            return
        end = min(n, at + len(sig))
        mix[at:end] += sig[: end - at]

    t_kick = np.arange(int(0.25 * SR)) / SR
    kick = np.sin(2 * np.pi * (50 + 80 * np.exp(-t_kick * 30)) * t_kick) * np.exp(-t_kick * 12)
    t_snare = np.arange(int(0.15 * SR)) / SR
    snare = 0.5 * np.sin(2 * np.pi * 200 * t_snare) * np.exp(
        -t_snare * 25
    ) + 0.3 * rng.standard_normal(len(t_snare)) * np.exp(-t_snare * 30)
    hat = rng.standard_normal(int(0.04 * SR)) * np.exp(-np.arange(int(0.04 * SR)) / SR * 120) * 0.15
    t_chord = np.arange(2 * bar) / SR
    env = np.minimum(1, t_chord * 20) * np.exp(-t_chord * 0.4)

    def chord(root: int, quality: str):
        third = 3 if quality == "m" else 4
        tones = [root, root + third, root + 7, root + 12]
        sig = sum(np.sin(2 * np.pi * hz(m) * t_chord) for m in tones) * 0.08 * env
        bass = 0.25 * np.sin(2 * np.pi * hz(root - 24) * t_chord) * env
        return (sig + bass).astype(np.float32)

    # A short lead-in (pickup) with only hats, so bar 1 doesn't start at 0 s.
    for b in range(pickup_beats):
        add(hat, b * beat)
    for s, letter in enumerate(form):
        start = lead + s * bars * bar
        kicks, snares, hats = DRUMS[letter]
        for b in range(bars):
            at = start + b * bar
            if b % 2 == 0:
                root, quality = CHORDS[letter][(b // 2) % 4]
                add(chord(root, quality), at)
            for k in range(4):
                if k in kicks:
                    add(kick, at + k * beat)
                if k in snares:
                    add(snare, at + k * beat)
                for h in range(hats):
                    add(hat, at + k * beat + h * beat // max(hats, 1))
    mix /= np.abs(mix).max() * 1.1
    return mix
