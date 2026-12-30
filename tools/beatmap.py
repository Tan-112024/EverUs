"""Offline beat extraction. Requires ffmpeg and Python with numpy + scipy.

    python beatmap.py path/to/music.mp3 --debug

Writes an ascending JSON array of beat times in seconds, on the media clock.
"""

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter1d, minimum_filter1d
from scipy.signal import correlate


RATE = 24000
HOP = 120
FPS = RATE / HOP


def audio(path):
    command = ["ffmpeg", "-v", "error", "-i", str(path), "-vn", "-ac", "1",
               "-ar", str(RATE), "-f", "f32le", "pipe:1"]
    return np.frombuffer(subprocess.check_output(command), dtype="<f4")


def onsets(signal):
    """Combine bass, snare and bright percussion transients at 5 ms resolution."""
    size = 960
    padded = np.pad(signal, size // 2)
    frames = np.lib.stride_tricks.sliding_window_view(padded, size)[::HOP]
    spectrum = np.abs(np.fft.rfft(frames * np.hanning(size).astype("f"), axis=1))
    flux = np.zeros(len(frames))
    # 25 Hz bins. Weight the kick above fast hi-hats and sustained chords.
    for lo, hi, weight in [(1, 7, .40), (7, 22, .17), (22, 104, .22), (104, 420, .21)]:
        band = spectrum[:, lo:hi]
        level = np.percentile(np.max(band, axis=1), 98)
        if level < 1e-5:
            continue
        energy = np.log1p(band / (level * .035))
        change = np.maximum(energy[4:] - energy[:-4], 0).mean(axis=1)
        attack = np.pad(change, (2, 2))
        attack -= minimum_filter1d(attack, 25)
        flux += weight * np.minimum(attack / max(np.percentile(attack, 98), 1e-5), 2)
    return gaussian_filter1d(flux, 1.8)


def estimate_tempo(flux):
    """Reward repeated accent patterns up to two bars apart."""
    ac = correlate(flux - flux.mean(), flux - flux.mean(), mode="full", method="fft")
    ac = ac[len(flux)-1:]
    if ac[0] < 1e-6:
        raise ValueError("No rhythmic events found")
    ac /= ac[0]
    candidates = np.arange(75, 180, .05)
    periods = 60 * FPS / candidates
    score = sum(np.interp(periods * n, np.arange(len(ac)), ac, right=0) / n**.5
                for n in (1, 2, 3, 4, 6, 8))
    # A weak tempo prior disambiguates half- and double-time interpretations.
    score *= .75 + .25 * np.exp(-.5 * ((candidates - 120) / 27)**2)
    return float(candidates[score.argmax()])


def track(flux, tempo):
    """Follow the strongest consistent pulse, allowing local tempo changes."""
    period = FPS * 60 / tempo
    gaps = np.arange(round(.8 * period), round(1.2 * period) + 1)
    penalty = 140 * (gaps / period - 1)**2
    strength = flux / max(np.percentile(flux, 98), 1e-6)
    score = np.zeros(len(flux))
    previous = np.full(len(flux), -1)
    for i in range(len(flux)):
        possible = np.searchsorted(gaps, i, side="right")
        if possible:
            candidates = i - gaps[:possible]
            values = score[candidates] - penalty[:possible]
            best = values.argmax()
            if values[best] > 0:
                previous[i] = candidates[best]
                score[i] = values[best]
        score[i] += strength[i]

    i = score.argmax()
    path = []
    while i >= 0:
        path.append(i)
        i = previous[i]
    # Drop projected beats in an opening silence or a trailing reverb wash.
    strong = np.flatnonzero(strength[path] >= .38)
    if len(strong) < 2:
        return np.array([])
    path = path[strong[0]:strong[-1]+1]

    # Smooth the predicted grid through rests. When an instrumental attack is
    # clearly audible, pull the grid towards its measured leading edge.
    path = np.array(path[::-1], dtype=float)
    baseline = np.arange(len(path)) * period
    beats = baseline + gaussian_filter1d(path - baseline, .62)
    for i, frame in enumerate(path.astype(int)):
        lo = max(frame - 5, 0)
        peak = lo + strength[lo:frame+6].argmax()
        beats[i] += (peak - beats[i]) * .70 * np.clip(strength[peak] - .25, 0, 1)
    # A symmetric analysis window registers the attack slightly before its peak.
    return beats / FPS + .005


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("music", type=Path)
    parser.add_argument("-o", "--output", type=Path, default=Path("beats.json"))
    parser.add_argument("--bpm", type=float, help="override tempo estimate")
    parser.add_argument("--debug", action="store_true", help="show each beat's strength")
    args = parser.parse_args()
    samples = audio(args.music)
    if len(samples) < RATE * 2:
        parser.error("Music is too short")
    flux = onsets(samples)
    bpm = args.bpm or estimate_tempo(flux)
    if not 30 <= bpm <= 300:
        parser.error("Expected a tempo between 30 and 300 bpm")
    beats = track(flux, bpm)
    beats = beats[(beats >= 0) & (beats < len(samples) / RATE)]
    if len(beats) < 2:
        parser.error("Could not track a pulse")
    print(f"{len(samples) / RATE:.3f}s | {bpm:.2f} bpm | {len(beats)} beats | "
          f"{beats[0]:.3f}s to {beats[-1]:.3f}s")
    if args.debug:
        for i, t in enumerate(beats):
            level = flux[round((t - .005) * FPS)]
            print(f"{i+1:3}  {t:7.3f}s  {level:.3f}  " + "▮" * int(24 * level))
    args.output.write_text(json.dumps(beats.round(3).tolist()) + "\n")


if __name__ == "__main__":
    main()
