"""Song structure from the mix (#66, task brief E6): the first downbeat and lettered sections.

Sections are stretches of whole bars. Repeats of the same music share a `group`; pattern-gen
letters groups A, B, C… in order of first appearance. Nothing here names a section's role (intro,
chorus…).

Method: beat tracking; the downbeat phase is the beat of four the kicks land on most. The mix is
split into harmonic and percussive parts. Per bar: chroma (harmony), and the percussive part's
16-step onset pattern, MFCC and loudness (drums). A section is music that is heard again: runs of
high similarity along the bar self-similarity matrix's diagonals (repeats at least
MIN_SECTION_BARS long) give the boundaries. Sections that match bar for bar then join a group.
Harmony moving chord by chord inside a section doesn't create boundaries, because whole passages
are compared, not single bars. Any failure, or a clip shorter than MIN_BARS bars, gives one section
and `fell_back=True`. Thresholds were tuned on synthesized songs only (tests/test_structure.py).

Runs on in-memory arrays inside the job: nothing is written to disk and nothing about the audio is
kept.
"""

from __future__ import annotations

from dataclasses import dataclass

BEATS_PER_BAR = 4
# Fewer bars than this is a clip, not a song: one section.
MIN_BARS = 8
MIN_SECTION_BARS = 4
# Bars at least this alike are the same music (raised to the song's REPEAT_QUANTILE of bar pairs).
REPEAT_MIN = 0.95
# Bars of repeats that must mark a boundary for it to count.
MIN_BOUNDARY_SUPPORT = 8
REPEAT_QUANTILE = 0.95
MAX_SECTIONS = 64
MAX_GROUPS = 26
KICK_TOLERANCE_SEC = 0.07
HOP = 512
ANALYSIS_SR = 22050


@dataclass(frozen=True)
class Structure:
    downbeat_sec: float | None
    sections: list[dict]
    fell_back: bool


def one_section(duration: float, downbeat: float | None) -> list[dict]:
    start = downbeat if downbeat is not None and downbeat < duration else 0.0
    return [{"startSec": round(start, 3), "endSec": round(duration, 3), "group": 0}]


def detect_structure(mix, sr: int, tempo_bpm: float | None, kick_times=()) -> Structure:
    """`mix` is mono float audio. `kick_times` (seconds) help find the downbeat when there are
    drums."""
    duration = len(mix) / sr
    try:
        return _detect(mix, sr, tempo_bpm, kick_times, duration)
    except Exception:  # noqa: BLE001 - structure is optional: one section instead of a failed job
        return Structure(None, one_section(duration, None), True)


def _detect(mix, sr, tempo_bpm, kick_times, duration) -> Structure:
    import librosa
    import numpy as np

    # Analysis rate: chroma, MFCCs and onsets need nothing above ~11 kHz, and it halves the cost.
    if sr != ANALYSIS_SR:
        mix = librosa.resample(np.asarray(mix, dtype=np.float32), orig_sr=sr, target_sr=ANALYSIS_SR)
        sr = ANALYSIS_SR

    onset = librosa.onset.onset_strength(y=mix, sr=sr, hop_length=HOP)
    _tempo, beats = librosa.beat.beat_track(
        onset_envelope=onset,
        sr=sr,
        hop_length=HOP,
        start_bpm=tempo_bpm or 120.0,
        units="frames",
        trim=False,
    )
    beats = _extend_back(np.asarray(beats, dtype=int))
    if len(beats) < MIN_BARS * BEATS_PER_BAR:
        downbeat = (
            float(librosa.frames_to_time(beats[0], sr=sr, hop_length=HOP)) if len(beats) else None
        )
        return Structure(downbeat, one_section(duration, downbeat), True)
    beat_times = librosa.frames_to_time(beats, sr=sr, hop_length=HOP)

    phase = _downbeat_phase(mix, sr, beats, beat_times, kick_times)
    bar_frames = beats[phase::BEATS_PER_BAR]
    downbeat = float(beat_times[phase])
    n_bars = len(bar_frames)
    if n_bars < MIN_BARS:
        return Structure(downbeat, one_section(duration, downbeat), True)

    end_frame = int(np.ceil(duration * sr / HOP))
    bounds = np.append(bar_frames, max(end_frame, bar_frames[-1] + 1))
    # Harmonic and percussive parts: chords for matching repeats, drums for finding boundaries.
    spec = librosa.stft(mix, hop_length=HOP)
    harmonic, percussive = librosa.decompose.hpss(spec)
    perc = librosa.istft(percussive, hop_length=HOP, length=len(mix))
    chroma = librosa.feature.chroma_stft(S=np.abs(harmonic) ** 2, sr=sr, hop_length=HOP)
    perc_mfcc = librosa.feature.mfcc(y=perc, sr=sr, n_mfcc=13, hop_length=HOP)
    perc_onset = librosa.onset.onset_strength(y=perc, sr=sr, hop_length=HOP)
    chroma_bars = librosa.util.sync(chroma, bounds, aggregate=np.mean, pad=False)
    mfcc_bars = librosa.util.sync(perc_mfcc, bounds, aggregate=np.mean, pad=False)
    rhythm_bars = _rhythm(perc_onset, bounds)
    loudness = np.log1p(librosa.util.sync(perc_onset[np.newaxis, :], bounds, pad=False))
    # Boundaries come from the drums (pattern, timbre, loudness), which hold steady through a
    # section; harmony moves chord by chord inside one, so it would mark every chord change.
    # Repeats are matched on everything.
    texture = _unit(
        np.vstack([_unit(rhythm_bars), _unit(_zscore(mfcc_bars)), _unit(_zscore(loudness)) * 0.5])
    )
    features = _unit(np.vstack([_unit(chroma_bars), texture]))

    similarity = features.T @ features
    threshold = _repeat_threshold(similarity)
    starts = _boundaries(similarity, threshold)
    segments, groups = _group(starts, similarity, threshold)
    bar_times = librosa.frames_to_time(bar_frames, sr=sr, hop_length=HOP)
    sections = []
    for (a, b), group in zip(segments, groups, strict=True):
        start = float(bar_times[a])
        end = float(bar_times[b]) if b < n_bars else duration
        if end > start:
            sections.append({"startSec": round(start, 3), "endSec": round(end, 3), "group": group})
    return Structure(round(downbeat, 3), sections, False)


def _rhythm(onset, bounds):
    """Each bar's drum pattern: percussive onset strength at 16 even steps through the bar."""
    import numpy as np

    steps = 16
    columns = []
    for a, b in zip(bounds[:-1], bounds[1:], strict=True):
        positions = np.linspace(a, b, steps, endpoint=False)
        columns.append(np.interp(positions, np.arange(len(onset)), onset))
    return np.array(columns).T


def _extend_back(beats):
    """Quiet openings get no tracked beats: continue the regular grid back towards 0 s."""
    import numpy as np

    if len(beats) < 2:
        return beats
    step = int(round(float(np.median(np.diff(beats)))))
    if step <= 0:
        return beats
    lead = np.arange(beats[0] - step, -step // 2, -step)[::-1]
    return np.concatenate([lead[lead >= 0], beats])


def _downbeat_phase(mix, sr, beats, beat_times, kick_times) -> int:
    """Which of the first four beats starts bar 1: the one the kicks (or low-end onsets) favour."""
    import librosa
    import numpy as np

    kicks = np.asarray(sorted(kick_times), dtype=float)
    scores = []
    if len(kicks) >= MIN_BARS:
        for p in range(BEATS_PER_BAR):
            downs = beat_times[p::BEATS_PER_BAR]
            near = np.abs(downs[:, None] - kicks[None, :]).min(axis=1) <= KICK_TOLERANCE_SEC
            scores.append(float(near.mean()))
    else:
        low = librosa.onset.onset_strength(y=mix, sr=sr, hop_length=HOP, fmax=200.0, n_mels=32)
        for p in range(BEATS_PER_BAR):
            frames = beats[p::BEATS_PER_BAR]
            scores.append(float(low[np.clip(frames, 0, len(low) - 1)].mean()))
    return int(np.argmax(scores))


def _repeat_threshold(similarity) -> float:
    """How alike two bars must be to count as the same music: high for this song, never below 0.95.

    Bars inside one section share their drums, so even different chords score fairly high; a true
    repeat scores near 1. Too strict only means fewer, longer sections, never wrong ones."""
    import numpy as np

    n = similarity.shape[0]
    off = similarity[np.triu_indices(n, MIN_SECTION_BARS)]
    return max(REPEAT_MIN, float(np.quantile(off, REPEAT_QUANTILE))) if off.size else REPEAT_MIN


def _boundaries(similarity, threshold: float) -> list[int]:
    """Section starts (bar indexes, first is 0) from repeats.

    Music heard again L bars later is a run of high similarity along the diagonal at lag L. Each run
    of at least MIN_SECTION_BARS bars marks four boundaries: where it starts and ends, and where its
    repeat starts and ends. A boundary's support is the total length of the runs that mark it; one
    needs MIN_BOUNDARY_SUPPORT bars (a chance 4-bar match isn't enough), and boundaries closer than
    MIN_SECTION_BARS keep the best supported.
    """
    import numpy as np

    n = similarity.shape[0]
    votes: dict[int, int] = {}
    for lag in range(MIN_SECTION_BARS, n - MIN_SECTION_BARS + 1):
        diagonal = np.array([similarity[i, i + lag] for i in range(n - lag)])
        above = diagonal >= threshold
        # One odd bar inside a repeat (a fill, a variation) doesn't break it.
        for i in range(1, len(above) - 1):
            if not above[i] and above[i - 1] and above[i + 1]:
                above[i] = True
        i = 0
        while i < len(above):
            if not above[i]:
                i += 1
                continue
            j = i
            while j < len(above) and above[j]:
                j += 1
            if j - i >= MIN_SECTION_BARS:
                for edge in (i, j, i + lag, j + lag):
                    if 0 < edge < n:
                        votes[edge] = votes.get(edge, 0) + (j - i)
            i = j
    chosen: list[int] = []
    for edge in sorted(votes, key=lambda e: (-votes[e], e)):
        if len(chosen) >= MAX_SECTIONS - 1 or votes[edge] < MIN_BOUNDARY_SUPPORT:
            break
        if (
            all(abs(edge - c) >= MIN_SECTION_BARS for c in chosen)
            and MIN_SECTION_BARS <= edge <= n - MIN_SECTION_BARS
        ):
            chosen.append(edge)
    return [0, *sorted(chosen)]


def _group(starts, similarity, threshold: float) -> tuple[list[tuple[int, int]], list[int]]:
    """Sections and their repeat groups.

    A section joins the first earlier group it matches bar for bar (median similarity at least
    `threshold`), else starts a new one. A section played twice in a row stays two sections: the
    arrangement lists each time it is heard."""
    import numpy as np

    n = similarity.shape[0]
    segments = list(zip(starts, [*starts[1:], n], strict=True))

    def match(a, b) -> float:
        # The median, so one odd bar (a fill, or the very first bar's edge effects) doesn't decide;
        # and the best of a one-bar shift either way, since a boundary may be a bar off.
        best = -1.0
        for shift in (-1, 0, 1):
            pairs = [
                (a[0] + i, b[0] + i + shift)
                for i in range(a[1] - a[0])
                if b[0] <= b[0] + i + shift < b[1]
            ]
            if len(pairs) >= MIN_SECTION_BARS:
                best = max(best, float(np.median([similarity[x, y] for x, y in pairs])))
        return best

    reps: list[tuple[int, int]] = []
    labels: list[int] = []
    for seg in segments:
        scores = [match(seg, rep) for rep in reps]
        best = int(np.argmax(scores)) if scores else -1
        if best >= 0 and (scores[best] >= threshold or len(reps) >= MAX_GROUPS):
            labels.append(best)
        else:
            reps.append(seg)
            labels.append(len(reps) - 1)
    return segments, labels


def _zscore(x):
    return (x - x.mean(axis=1, keepdims=True)) / (x.std(axis=1, keepdims=True) + 1e-9)


def _unit(x):
    import numpy as np

    return x / (np.linalg.norm(x, axis=0, keepdims=True) + 1e-9)
