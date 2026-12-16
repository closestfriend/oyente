# The Burp Test: how to run it

See [the experimental design](BENCHMARK.md) for the research question, scoring, and limits.
The checked-in results cover synthetic baselines and a stub server. Run the commands below
from the Oyente checkout.

## Check the verifier and estimate run cost

```bash
evals/burp-test/replicate.sh
```

Rebuilds the 64 tasks, runs the verifier's self-test, and prints how many calls a full run is
and roughly what each model would cost. The estimate looks up model prices in the OpenRouter catalog. It sends no audio or inference requests.

## Paid: run it

Requires `OPENROUTER_API_KEY` in your shell and enough available credit for the selected models.
Check current model availability and estimate the cost before running.

```bash
# a quick look: one burp and one march, one pass, two models
npx tsx evals/burp-test/harness/run.ts --run smoke --epochs 1 \
  --sounds burp_a,march --models google/gemini-3.8-flash,meta/muse-wonder
python3 evals/burp-test/report.py evals/burp-test/results/smoke

# the whole thing: 12 models, 64 tasks, 3 passes
evals/burp-test/replicate.sh run
```

A run that stops partway picks up where it left off if you give it the same `--run` name.
Scoring is always redone from the stored replies, so changing a rule never costs a re-run.

Other switches: `--framings identify,mine`, `--system oyente` (Oyente's own system prompt
instead of the neutral one), `--concurrency 2`, `--dry-run`.

## Choosing models

Edit `"models"` in `config.json`. Any OpenRouter model that accepts audio works; the sender
checks the live catalog and leaves out request options a model does not support.

For a local model, point the `"local"` provider's `baseUrl` at any server that speaks the
chat-completions format with an `input_audio` part, and add
`{ "id": "<the model name your server expects>", "provider": "local" }` to `"models"`.

## Adding your own sounds

Put the recording in `stimuli/own/`, add a line to `EXTRA` in `stimuli/build_stimuli.py`
(there is an example in the file), then:

```bash
python3 evals/burp-test/stimuli/build_stimuli.py && python3 evals/burp-test/build_tasks.py
```

## Comparing two models properly

`report.py` writes one score file per model into `results/<run>/scores/`. For a paired
comparison with a confidence interval, feed two of them to the benchmark-designer skill's
`stats.py compare --results-a <a>.json --results-b <b>.json`.

## What is in here

| Path | What |
|---|---|
| `BENCHMARK.md` | The claim, what is measured, the rules, the limits |
| `config.json` | Prompts, models, providers, repeat count |
| `stimuli/` | The audio, how it was built, and where it came from |
| `tasks/`, `oracle/` | One file per trial and its reference answer (generated) |
| `verifier/score.py` | The scoring rules |
| `harness/run.ts` | The sender, built on Oyente's request code |
| `harness/baselines.py` | Do-nothing baselines and the verifier's self-test |
| `harness/stub_server.py` | A stand-in endpoint for testing the plumbing |
| `report.py` | Scores a run and prints the table |
| `results/` | Raw replies, one file per model per run |
