export const promptTemplates = [
  {
    label: "Instrumentation and orchestration",
    prompt:
      "Describe the instruments and voices you can hear. Explain how they work together, what enters or leaves over time, and distinguish audible details from uncertainty.",
  },
  {
    label: "Harmony and tonal movement",
    prompt:
      "Describe the harmonic mood and movement in plain language. Identify changes in tension, release, brightness, darkness, or stability, and cite timestamps when the feeling changes.",
  },
  {
    label: "Rhythm, meter, groove, and tempo",
    prompt:
      "Describe the pulse, groove, tempo feel, rhythmic layers, and how easy or difficult the track is to follow physically. Cite timestamps for changes.",
  },
  {
    label: "Structure and sectional development",
    prompt:
      "Map the track’s sections in accessible language: opening, build, drop, chorus, bridge, breakdown, or other changes. Explain how the energy develops over time with timestamps.",
  },
  {
    label: "Production, spatial image, and dynamics",
    prompt:
      "Describe how the track is produced: balance, stereo space, depth, loudness, dynamics, texture, effects, and sound design. Separate directly audible facts from interpretation.",
  },
  {
    label: "Emotional trajectory and tension/release",
    prompt:
      "Describe the emotional path of the track and where tension builds, releases, surprises, or settles. Cite timestamps and state uncertainty where appropriate.",
  },
  {
    label: "Mix clarity and balance",
    prompt:
      "Listen like a thoughtful music listener, not an engineer. Describe whether the vocal, drums, bass, melody, and background details feel balanced and easy to hear. Point out any parts that feel crowded, harsh, too quiet, too loud, or disconnected, with timestamps.",
  },
  {
    label: "Danceability and movement",
    prompt:
      "Estimate how danceable this track feels on a 1–10 scale. Explain what creates or weakens that pull: tempo feel, beat consistency, bass movement, rhythm, energy, transitions, and whether the groove makes you want to move. Cite timestamps for important changes and state uncertainty.",
  },
  {
    label: "Production improvement notes",
    prompt:
      "Give constructive, production-level improvement notes for this recording. Identify specific moments that could sound better and recommend specific production changes—for example EQ ranges, compression behavior, level balance, arrangement edits, stereo placement, reverb/delay choices, transitions, or sound replacement. Explain the likely effect of each change and avoid vague advice such as ‘make it better.’ Cite timestamps and separate audible observations from suggestions.",
  },
  {
    label: "First-listen verdict",
    prompt:
      "Give a first-listen verdict in plain language. What grabs attention immediately, what feels memorable or emotionally effective, and what feels confusing, generic, or underdeveloped? Distinguish audible observations from personal interpretation and cite timestamps.",
  },
  {
    label: "Vocal clarity and presence",
    prompt:
      "Focus on the vocal or lead melody. Is it intelligible, expressive, and well placed in the mix? Identify moments where it feels buried, too dry, over-processed, too dominant, or disconnected from the track, with timestamps and concrete observations.",
  },
  {
    label: "Hook and replay value",
    prompt:
      "Identify the main hook or memorable moment and when it arrives. Assess replay value: does the arrangement build anticipation, deliver a payoff, and avoid wearing out its strongest idea? Cite timestamps and explain your reasoning in accessible language.",
  },
  {
    label: "Energy for a setting",
    prompt:
      "Assess where this track is most likely to work: headphones, car, gym, club, party, background listening, or live crowd. Explain how tempo feel, loudness, dynamics, groove, and arrangement support or weaken that setting. State uncertainty where the audio alone is insufficient.",
  },
  {
    label: "Reference-track comparison",
    prompt:
      "Compare this recording with a reference track or mix supplied in the prompt. Identify practical differences in arrangement, sonic balance, impact, vocal placement, low end, and energy. Do not assume the reference is better; describe tradeoffs and give specific improvement options for this track.",
  },
  {
    label: "Intro and ending effectiveness",
    prompt:
      "Evaluate the opening and ending. Does the intro establish interest quickly? Does the ending feel intentional and satisfying rather than abrupt or overextended? Cite timestamps and offer concrete arrangement or production edits where useful.",
  },
  {
    label: "Low-end and impact check",
    prompt:
      "Focus on the kick, bass, sub-bass, and overall impact. Describe punch, weight, clarity, muddiness, masking, and whether the low end supports the groove without overwhelming the track. Cite timestamps and clearly separate audible facts from recommendations.",
  },
  {
    label: "Accessibility for casual listeners",
    prompt:
      "Respond as a thoughtful casual listener. What would a non-musician notice, enjoy, remember, or struggle with? Explain the track in everyday language, including any moments that feel immediately inviting, confusing, tiring, or emotionally resonant.",
  },
  {
    label: "Song lineage and scene context",
    prompt:
      "Place this song among plausible contemporaries based on the audio alone. Identify the most likely subgenre, era cues, production conventions, and a proximal cohort of artists, scenes, or releases it resembles. Explain the audible evidence for each comparison, avoid asserting direct influence or exact identity without evidence, and state uncertainty clearly where the lineage is ambiguous.",
  },
  {
    label: "Drum sequencing transcription (MIDI-oriented)",
    prompt: `This is an isolated drum/percussion stem, separated by AI from a rap instrumental (expect some bleed and artifacts), containing a looped pattern, ideally two or more repeats. I want to transcribe the drum sequencing into MIDI. No genre commentary, praise, production advice, or guessing artists. Cite timestamps from the start of this clip. If you can't resolve something, say so instead of filling the gap.

Use the JSON keys like this:

observations, one string per item, in this order:
1. "TEMPO: <BPM>; feel <straight / half-time / double-time / triplet>; bar 1 beat 1 first lands at <seconds>; the pattern repeats every <N> bars, first repeat at <seconds>".
2. One string per distinct percussive sound: "V1: <what it resembles: kick, 808, snare, clap, rimshot, closed hat, open hat, shaker, or FX/one-shot (describe it, e.g. 'metallic click', 'vocal chop')> | register low/mid/high | short or ringing | same sample every time or varies | confidence high/med/low".
3. Grid lines for the first full bar of the loop, then every bar that differs: "BAR n | V1 | ................" using exactly 16 characters = sixteenth notes from beat 1. x = hit, X = loud hit, o = quiet/ghost hit, . = rest. For flams or rolls between grid steps, append e.g. "+ flam after step 7, ~65 ms".
4. "BACKBEAT: which beat(s) of the bar carry the main snare-like hit (beat 3 only? beats 2 and 4? something else?) and which voice plays it".

interpretations: which voices play the role of kick, snare and hat; what stands in where a conventional drum hit would normally go; any swing or triplet feel, hits noticeably early or late, and layered or flammed doubles.

uncertainties: everything you couldn't resolve: dense passages, unidentified sounds, places your grid could be off by a step.

summary: three sentences max: tempo, loop length, and the single most unusual placement choice.`,
  },
] as const;
