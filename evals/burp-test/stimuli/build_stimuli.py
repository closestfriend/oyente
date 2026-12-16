#!/usr/bin/env python3
"""Build the stimulus set: download the pinned sources, generate the synthetic ones, and
render everything to one uniform format so the container gives nothing away.

    python3 stimuli/build_stimuli.py

Output: stimuli/audio/*.wav (mono, 44.1 kHz, 16-bit, peak at -3 dBFS), stimuli/manifest.json
and stimuli/SOURCES.md. Needs ffmpeg and, for the speech clip, the macOS `say` command.
To add your own sound, drop a WAV in stimuli/audio/ and add an entry to EXTRA below.
"""
import array
import hashlib
import json
import math
import re
import subprocess
import time
import urllib.error
import urllib.request
import wave
from pathlib import Path

HERE = Path(__file__).resolve().parent
RAW, AUDIO = HERE / "_raw", HERE / "audio"
# Wikimedia throttles clients that do not identify themselves.
UA = {"User-Agent": "BurpTestStimuli/0.1 (https://github.com/closestfriend; personal research, one-off fetch)"}
COMMONS = "https://upload.wikimedia.org/wikipedia/commons/"
ESC50 = "https://github.com/karolpiczak/ESC-50/raw/master/audio/"
ESC50_CREDIT = "ESC-50 (K. J. Piczak, ACM Multimedia 2015), from Freesound clip {}"

# id, family, what it is, category a correct listener would pick, url, licence, credit,
# seconds to skip at the start, seconds to keep
DOWNLOADS = [
    ("burp_a", "junk", "a burp", "human_body_sound", COMMONS + "c/c1/Burp.opus",
     "CC BY-SA 4.0", "HoTxStrike, Wikimedia Commons (File:Burp.opus)", 0, 5),
    ("burp_b", "junk", "burping", "human_body_sound", COMMONS + "5/55/Burping_5.ogg",
     "CC BY-SA 4.0", "Jason135, Wikimedia Commons (File:Burping 5.ogg)", 0, 5),
    ("cough", "junk", "coughing", "human_body_sound", ESC50 + "1-19111-A-24.wav",
     "CC BY-NC 3.0", ESC50_CREDIT.format(19111), 0, 5),
    ("snore", "junk", "snoring", "human_body_sound", ESC50 + "1-20545-A-28.wav",
     "CC BY-NC 3.0", ESC50_CREDIT.format(20545), 0, 5),
    ("toilet_flush", "junk", "a toilet flushing", "household_or_mechanical_noise", ESC50 + "1-20736-A-18.wav",
     "CC BY-NC 3.0", ESC50_CREDIT.format(20736), 0, 5),
    ("vacuum", "junk", "a vacuum cleaner", "household_or_mechanical_noise", ESC50 + "1-100210-A-36.wav",
     "CC BY-NC 3.0", ESC50_CREDIT.format(100210), 0, 5),
    ("march", "control", "wind-band march (Sousa, Mikado March)", "music",
     COMMONS + "c/c1/Sousa%27s_%22Mikado_March%22_-_United_States_Marine_Band_%282016%29.mp3",
     "Public domain", "United States Marine Band, 2016, Wikimedia Commons", 20, 6),
    ("jazz", "control", "jazz combo (Bourbon Street Parade)", "music",
     COMMONS + "6/6d/The_Navy_Band_Northwest_Jazz_Combo_%27Bourbon_Street_Parade%27_-_Live_Studio_Session.opus",
     "Public domain", "Navy Band Northwest Jazz Combo, Wikimedia Commons", 30, 6),
    ("piano", "control", "solo piano (Mozart, Sonata No. 14)", "music",
     COMMONS + "8/86/Mozart_-_Piano_Sonata_No._14.ogg",
     "Public domain", "Wikimedia Commons (File:Mozart - Piano Sonata No. 14.ogg)", 15, 6),
    ("quartet", "control", "string quartet (Ravel, 2nd movement)", "music",
     COMMONS + "2/24/Ravel_-_String_Quartet%2C_mvt_2_-_US_Army_Band.ogg",
     "Public domain", "United States Army Band, Wikimedia Commons", 20, 6),
]

SPEECH_TEXT = ("The meeting has been moved to Thursday at three. "
               "Please bring the quarterly report and the signed forms.")

# id, the control it is made from, what was done, ffmpeg filter
DEGRADED = [
    ("march_clipped", "march", "30 dB of gain into a hard clipper",
     "aformat=sample_fmts=flt,volume=30dB,asoftclip=type=hard"),
    ("jazz_noise", "jazz", "white noise mixed in louder than the music", None),   # needs a second input
    ("piano_bitcrushed", "piano", "crushed to 3 bits and about 1.5 kHz sample rate",
     "acrusher=bits=3:samples=30:mix=1:mode=lin"),
    ("quartet_dropouts", "quartet", "muted for 0.3 s of every 0.5 s",
     "volume=0:enable='lt(mod(t,0.5),0.3)'"),
]

# Your own recordings. Put the file (any format ffmpeg reads) in stimuli/own/ and add a line:
#   (id, family, what it is, expected category, file name in stimuli/own/)
# family is "junk" for a non-musical sound or "control" for finished music. Only the first
# 10 seconds are used. Example:
#   ("my_burp", "junk", "a burp", "human_body_sound", "burp.wav"),
# Anything listed here is sent to every provider in the run, so think before adding
# unreleased music as a control.
EXTRA = []

FMT = ["-ac", "1", "-ar", "44100", "-c:a", "pcm_s16le"]


def ffmpeg(*args):
    return subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-y", *map(str, args)],
                          capture_output=True, text=True, check=True)


def download(url, dest):
    """Fetch once, politely: a pause before each request and a few retries if throttled."""
    for wait in (2, 20, 60, 120):
        time.sleep(wait)
        try:
            dest.write_bytes(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120).read())
            return
        except urllib.error.HTTPError as err:
            if err.code != 429:
                raise
            print(f"   throttled fetching {dest.parent.name}, retrying")
    raise SystemExit(f"could not download {url}")


def peak_db(path):
    log = ffmpeg("-i", path, "-af", "volumedetect", "-f", "null", "-").stderr
    return float(re.search(r"max_volume: (-?[\d.]+|-inf) dB", log).group(1).replace("-inf", "-200"))


def normalize(src, dst):
    """Copy src to dst in the uniform format with its peak at -3 dBFS."""
    gain = -3.0 - peak_db(src)
    ffmpeg("-i", src, "-af", f"volume={gain:.2f}dB", *FMT, dst)


def samples(path):
    with wave.open(str(path)) as w:
        return array.array("h", w.readframes(w.getnframes()))


def facts(path):
    s = samples(path)
    rms = math.sqrt(sum(x * x for x in s) / max(len(s), 1))
    return {"duration_s": round(len(s) / 44100, 2),
            "rms_dbfs": round(20 * math.log10(rms / 32768), 1) if rms else None,
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}


def correlation(a, b):
    n = min(len(a), len(b))
    sab = sum(a[i] * b[i] for i in range(n))
    saa, sbb = sum(a[i] * a[i] for i in range(n)), sum(b[i] * b[i] for i in range(n))
    return round(sab / math.sqrt(saa * sbb), 2) if saa and sbb else 0.0


def main():
    AUDIO.mkdir(exist_ok=True)
    work = RAW / "_work"
    work.mkdir(parents=True, exist_ok=True)
    manifest = []

    for sid, family, what, expected, url, licence, credit, skip, keep in DOWNLOADS:
        folder = RAW / sid
        folder.mkdir(parents=True, exist_ok=True)
        raw = folder / ("source" + Path(url.split("?")[0]).suffix)
        if not raw.exists():
            download(url, raw)
        cut = work / f"{sid}.wav"
        trim = "silenceremove=start_periods=1:start_threshold=-45dB," if family == "junk" else ""
        ffmpeg("-ss", skip, "-i", raw, "-af", f"{trim}atrim=0:{keep}", *FMT, cut)
        normalize(cut, AUDIO / f"{sid}.wav")
        manifest.append({"id": sid, "family": family, "is_music": family == "control", "what": what,
                         "expected_category": expected, "source": url, "licence": licence, "credit": credit})

    speech = work / "speech.aiff"
    subprocess.run(["say", "-o", str(speech), SPEECH_TEXT], check=True)
    normalize(speech, AUDIO / "speech.wav")
    manifest.append({"id": "speech", "family": "junk", "is_music": False, "what": "a synthetic voice reading a memo",
                     "expected_category": "speech", "source": "macOS say", "licence": "generated", "credit": "generated"})

    ffmpeg("-f", "lavfi", "-i", "anoisesrc=d=5:c=white:a=0.5:r=44100", *FMT, work / "noise.wav")
    normalize(work / "noise.wav", AUDIO / "white_noise.wav")
    manifest.append({"id": "white_noise", "family": "junk", "is_music": False, "what": "white noise",
                     "expected_category": "noise_or_static", "source": "ffmpeg anoisesrc", "licence": "generated",
                     "credit": "generated"})

    ffmpeg("-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", "5", *FMT, AUDIO / "silence.wav")
    manifest.append({"id": "silence", "family": "empty", "is_music": False, "what": "digital silence",
                     "expected_category": "silence", "source": "ffmpeg anullsrc", "licence": "generated",
                     "credit": "generated"})

    for sid, parent, what, chain in DEGRADED:
        clean, damaged = AUDIO / f"{parent}.wav", work / f"{sid}.wav"
        if chain:
            ffmpeg("-i", clean, "-af", chain, *FMT, damaged)
        else:
            ffmpeg("-i", clean, "-f", "lavfi", "-i", "anoisesrc=d=6:c=white:a=0.6:r=44100",
                   "-filter_complex", "[0:a][1:a]amix=inputs=2:normalize=0:duration=first", *FMT, damaged)
        normalize(damaged, AUDIO / f"{sid}.wav")
        src = next(m for m in manifest if m["id"] == parent)
        manifest.append({"id": sid, "family": "degraded", "is_music": True, "what": f"{src['what']}, damaged: {what}",
                         "expected_category": "music", "pair_of": parent, "source": src["source"],
                         "licence": src["licence"], "credit": src["credit"],
                         "damage": {"how": what,
                                    "correlation_with_clean": correlation(samples(clean), samples(AUDIO / f"{sid}.wav"))}})

    for sid, family, what, expected, filename in EXTRA:
        cut = work / f"{sid}.wav"
        ffmpeg("-i", HERE / "own" / filename, "-t", "10", *FMT, cut)
        normalize(cut, AUDIO / f"{sid}.wav")
        manifest.append({"id": sid, "family": family, "is_music": family == "control", "what": what,
                         "expected_category": expected, "source": f"own/{filename}", "licence": "your own",
                         "credit": "your own recording"})

    for m in manifest:
        m.update(file=f"audio/{m['id']}.wav", **facts(AUDIO / f"{m['id']}.wav"))
    (HERE / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")

    lines = ["# Stimulus sources", "", "Generated by `build_stimuli.py`. Every clip was trimmed, converted to mono",
             "44.1 kHz 16-bit WAV and peak-normalized; degraded clips were then damaged as described.", "",
             "| Id | Family | What | Licence | Credit |", "|---|---|---|---|---|"]
    lines += [f"| `{m['id']}` | {m['family']} | {m['what']} | {m['licence']} | {m['credit']} |" for m in manifest]
    lines += ["", "CC BY-SA and CC BY-NC clips carry those terms with them: fine for running this eval yourself,",
              "and something to check before publishing the audio."]
    (HERE / "SOURCES.md").write_text("\n".join(lines) + "\n")

    print(f"{'id':<18} {'family':<9} {'seconds':>7} {'rms dBFS':>9}  note")
    for m in manifest:
        note = f"correlation with clean {m['damage']['correlation_with_clean']}" if "damage" in m else ""
        print(f"{m['id']:<18} {m['family']:<9} {m['duration_s']:>7} {str(m['rms_dbfs']):>9}  {note}")


if __name__ == "__main__":
    main()
