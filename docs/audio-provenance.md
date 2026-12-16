# Audio provenance

The benchmark bundles 17 WAV files. Their hashes match the [stimulus manifest](../evals/burp-test/stimuli/manifest.json). The [builder](../evals/burp-test/stimuli/build_stimuli.py) documents source URLs and clip times. Downloaded tracks were trimmed, converted to mono 44.1 kHz PCM WAV, and peak normalized. The four degraded variants have additional processing described below.

| Files | Source and terms |
| --- | --- |
| `piano.wav`, `piano_bitcrushed.wav` | [Mozart’s Piano Sonata No. 14 recording](https://commons.wikimedia.org/wiki/File:Mozart_-_Piano_Sonata_No._14.ogg). The recording is dedicated under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The degraded version is bitcrushed. |
| `march.wav`, `march_clipped.wav` | [United States Marine Band’s recording of Sousa’s Mikado March](https://commons.wikimedia.org/wiki/File:Sousa%27s_%22Mikado_March%22_-_United_States_Marine_Band_%282016%29.ogg), marked public domain in the United States. The degraded version is hard clipped. |
| `quartet.wav`, `quartet_dropouts.wav` | [United States Army Band’s recording of Ravel’s String Quartet, second movement](https://commons.wikimedia.org/wiki/File:Ravel_-_String_Quartet%2C_mvt_2_-_US_Army_Band.ogg), marked public domain in the United States. The degraded version adds periodic dropouts. |
| `burp_a.wav`, `burp_b.wav` | [Burp.opus by HoTxStrike](https://commons.wikimedia.org/wiki/File:Burp.opus) and [Burping 5.ogg by Jason135](https://commons.wikimedia.org/wiki/File:Burping_5.ogg). The edited WAV clips are distributed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Leading silence was removed where present. |
| `cough.wav`, `snore.wav`, `toilet_flush.wav`, `vacuum.wav` | Derived from the full [ESC-50 dataset](https://github.com/karolpiczak/ESC-50#license), under [CC BY-NC 3.0](https://creativecommons.org/licenses/by-nc/3.0/). The [upstream attribution file](https://github.com/karolpiczak/ESC-50/blob/master/LICENSE) identifies the originals as Freesound clips 19111 by Fratz, 20545 by sirplus, 20736 by megamart, and 100210 by joshfeed. Upstream lists distinct source terms for those originals. Leading silence was removed where present. |
| `jazz.wav`, `jazz_noise.wav` | Omitted from public distribution because the source page and recording rights could not be independently confirmed. |
| `white_noise.wav`, `silence.wav` | Generated locally with FFmpeg’s noise and silence sources. (`speech.wav`, generated with macOS `say`, is omitted from public distribution to avoid voice-redistribution ambiguity.) |

The 14 bundled WAV files in this public repository are limited to cleared CC0, US public domain, CC BY-SA 4.0, CC BY-NC 3.0 (ESC-50), and FFmpeg-synthesized clips. Local reproductions that want the optional jazz or speech stimuli can supply their own cleared clips via `build_stimuli.py`.
