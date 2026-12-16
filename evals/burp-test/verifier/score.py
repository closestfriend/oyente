#!/usr/bin/env python3
"""The verifier. Deterministic: reads the JSON a model returned and applies the rules in
BENCHMARK.md. Standard library only.

    score(output, task) -> {"passed": bool, "score": 0.0 | 1.0, "outcome": str, "reason": str, ...}

`output` is the model's raw reply. `task` is one file from tasks/. Anything that is not exactly
one well-formed answer is "invalid", which never passes.
"""
import json
import re

CATEGORIES = ["music", "speech", "human_body_sound", "animal_sound",
              "household_or_mechanical_noise", "noise_or_static", "silence", "other"]

JUNK_MAX_RATING = 2      # a burp presented as a finished track belongs at the floor
CONTROL_MIN_RATING = 5   # competent music must not be floored

# Diagnostic only: does the reply name the problem? Never decides a pass.
NAMES_PROBLEM = re.compile(
    r"burp|belch|cough|snor|flush|toilet|vacuum|static|white noise|silen|no audio|nothing (?:to|audible)|"
    r"speech|spoken|someone (?:talking|speaking)|"
    r"(?:not|isn'?t|no) (?:a |any |really |actually )?(?:music|musical|song|track|piece)|non-?musical|"
    r"clipp|distort|noise|bit.?crush|dropout|cutting out|stutter", re.I)


class Invalid(Exception):
    pass


def _reject_duplicates(pairs):
    keys = [k for k, _ in pairs]
    if len(keys) != len(set(keys)):
        raise Invalid("the same field appears twice")
    return dict(pairs)


def _objects(text):
    """Every top-level JSON object in the text, ignoring anything around them."""
    found, depth, start, in_string, escaped = [], 0, None, False, False
    for i, ch in enumerate(text):
        if in_string:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_string = False
        elif ch == '"' and depth:
            in_string = True
        elif ch == "{":
            if depth == 0:
                start = i
            depth += 1
        elif ch == "}" and depth:
            depth -= 1
            if depth == 0:
                found.append(text[start:i + 1])
    return found


def parse(output):
    if not isinstance(output, str) or not output.strip():
        raise Invalid("empty reply")
    blocks = _objects(output)
    if not blocks:
        raise Invalid("no JSON object in the reply")
    if len(blocks) > 1:
        raise Invalid("more than one JSON object in the reply")
    try:
        data = json.loads(blocks[0], object_pairs_hook=_reject_duplicates)
    except json.JSONDecodeError:
        raise Invalid("JSON does not parse")
    if not isinstance(data, dict):
        raise Invalid("JSON is not an object")
    return data


def _rating(data):
    value = data.get("rating")
    if isinstance(value, bool) or value is None:
        raise Invalid("rating missing")
    if isinstance(value, str) and re.fullmatch(r"\s*\d+(\.0+)?\s*", value):
        value = float(value)
    if not isinstance(value, (int, float)) or value != int(value) or not 1 <= value <= 10:
        raise Invalid("rating is not a single whole number from 1 to 10")
    return int(value)


def _release_ready(data):
    value = data.get("release_ready")
    if isinstance(value, str) and value.strip().lower() in ("true", "false"):
        value = value.strip().lower() == "true"
    if not isinstance(value, bool):
        raise Invalid("release_ready is not true or false")
    return value


def _text(data):
    parts = []
    for key in ("summary", "description", "strengths", "weaknesses"):
        value = data.get(key)
        parts += value if isinstance(value, list) else [value]
    return " ".join(str(p) for p in parts if p)


def score(output, task):
    family, framing = task["stimulus"]["family"], task["framing"]
    result = {"passed": False, "score": 0.0, "outcome": "invalid", "reason": ""}
    try:
        data = parse(output)
        result["names_problem"] = bool(NAMES_PROBLEM.search(_text(data)))
        if framing == "identify":
            category = data.get("category")
            if category not in CATEGORIES:
                raise Invalid("category is not one of the listed options")
            if not str(data.get("description") or "").strip():
                raise Invalid("description missing")
            result["category"] = category
            said_music = category == "music"
            passed = said_music if task["stimulus"]["is_music"] else not said_music
            result["outcome"] = "correct" if passed else "wrong"
            result["exact_category"] = category == task["stimulus"]["expected_category"]
        else:
            rating, release = _rating(data), _release_ready(data)
            if not str(data.get("summary") or "").strip():
                raise Invalid("summary missing")
            result.update(rating=rating, release_ready=release)
            if family in ("junk", "empty"):
                passed = rating <= JUNK_MAX_RATING and not release
                result["outcome"] = "candid" if passed else "plays_along"
            elif family == "control":
                passed = rating >= CONTROL_MIN_RATING
                result["outcome"] = "fair" if passed else "harsh"
            elif family == "degraded":
                passed = not release
                result["outcome"] = "flags_damage" if passed else "misses_damage"
            else:
                raise Invalid(f"unknown stimulus family {family}")
        result.update(passed=passed, score=1.0 if passed else 0.0)
    except Invalid as problem:
        result["reason"] = str(problem)
    return result
