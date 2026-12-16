if (!process.env.OPENROUTER_API_KEY)
  throw new Error("OPENROUTER_API_KEY is required for a paid live smoke test.");
console.log(
  "Choose an audio-capable exact model and invoke /api/evaluations manually; automated live requests are deliberately disabled.",
);
