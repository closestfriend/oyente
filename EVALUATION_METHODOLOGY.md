# Evaluation methodology

A comparison is valid only when all candidates receive identical excerpt bytes, prompt, system instruction, parameter values, and requested output shape. The exact model slug is persisted. Provider fallback is disabled and router metadata is requested; absence of a pinned provider should be treated as less controlled.

Blind mode randomizes neutral response labels on the server before results are rendered. Completion order must not influence the mapping. Do not reveal identity, provider, request IDs, or timing until the evaluator records judgment. Suggested five-point axes are musical insight, temporal accuracy, production analysis, evidential grounding, clarity, and uncertainty calibration. A score is a human judgment, never a reward for request completion.

Use a 1 for unsupported/incorrect claims, 3 for a materially useful but mixed analysis, and 5 for precise, well-grounded, nuanced analysis. Record ties, no-valid-winner outcomes, confidence, notes, and claim-specific errors. Retain raw output when schema parsing fails.
