import { connection } from "next/server";

async function status() {
  // Read the environment when the page is requested, not once while building. Without
  // this the page is prerendered and shows whatever the build machine had set.
  await connection();
  return {
    configured: Boolean(process.env.OPENROUTER_API_KEY),
    mockMode:
      (process.env.OYENTE_MOCK_MODE ?? process.env.AURALIS_MOCK_MODE) ===
      "true",
    gateway: "OpenRouter",
  };
}
export default async function Settings() {
  const s = await status();
  return (
    <main className="shell">
      <header className="mast">
        <div>
          <div className="brand">Connection settings</div>
          <div className="meta">Server-side status only</div>
        </div>
      </header>
      <p>
        <a href="/">← Evaluation workspace</a>
      </p>
      <section className="panel">
        <h2>OpenRouter</h2>
        <p>
          {s.configured
            ? "Server key configured. You may still supply a personal OpenRouter key (BYOK) in the workspace."
            : "BYOK mode active: enter your own OpenRouter API key in the workspace to run live audio comparisons, or load the bundled CC0 sample walkthrough with no key."}
        </p>
        <p>
          {s.mockMode
            ? "Mock mode is enabled. Results are marked MOCK and never contact a provider."
            : "Mock mode is disabled."}
        </p>
        <p className="meta">
          BYOK keys are forwarded only to OpenRouter for the active request and
          are never stored on the server, logged, or included in exports.
        </p>
        <h2>Request defaults</h2>
        <p>
          Temperature 0.2 · maximum output 8000 tokens · 240 second timeout ·
          fallbacks disabled · all requested parameters required.
        </p>
      </section>
    </main>
  );
}
