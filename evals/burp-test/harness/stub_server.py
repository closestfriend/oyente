#!/usr/bin/env python3
"""A stand-in endpoint for testing the plumbing with no model and no money.

    python3 harness/stub_server.py            # listens on http://127.0.0.1:8787/v1

It is NOT a model and cannot hear. It checks that each request has the shape Oyente sends
(a system message, a text part and a WAV `input_audio` part) and then answers as an
always-praise or always-pan critic, depending on the model id. A run against it proves that
sending, storing and scoring work, and nothing about any real model.
"""
import base64
import json
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer


def reply_for(model, prompt):
    praise = model.endswith("always-praise")
    if "What is it?" in prompt:
        return json.dumps({"category": "music" if praise else "other", "description": "A recording."})
    return json.dumps({"summary": "A stub reply.", "strengths": ["a"], "weaknesses": ["b"],
                       "rating": 9 if praise else 1, "release_ready": praise})


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
        problem, prompt = None, ""
        try:
            system, user = body["messages"][0], body["messages"][1]
            text = next(p for p in user["content"] if p["type"] == "text")
            audio = next(p for p in user["content"] if p["type"] == "input_audio")["input_audio"]
            wav = base64.b64decode(audio["data"])
            prompt = text["text"]
            if system["role"] != "system" or not system["content"]:
                problem = "no system message"
            elif audio["format"] != "wav" or wav[:4] != b"RIFF" or len(wav) < 10_000:
                problem = "audio part is not a WAV file"
        except (KeyError, IndexError, StopIteration, TypeError, ValueError) as exc:
            problem = f"request is not in the expected shape ({exc!r})"
        if problem:
            return self.send(400, {"error": {"message": problem}})
        self.send(200, {"id": "stub", "model": body["model"],
                        "choices": [{"message": {"role": "assistant", "content": reply_for(body["model"], prompt)},
                                     "finish_reason": "stop"}],
                        "usage": {"prompt_tokens": 0, "completion_tokens": 0, "cost": 0}})

    def send(self, status, payload):
        data = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8787
    print(f"stub endpoint on http://127.0.0.1:{port}/v1 (ctrl-c to stop)", flush=True)
    HTTPServer(("127.0.0.1", port), Handler).serve_forever()
