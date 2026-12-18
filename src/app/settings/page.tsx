import { SiteHeader } from "@/components/site-header";
import Link from "next/link";
import { connection } from "next/server";

async function status() {
  // Read the environment when the page is requested, not once while building.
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
      <SiteHeader
        active="settings"
        subtitle="Connection settings & request contract"
      />

      <div className="page-stack">
        <div className="stage-toolbar">
          <Link href="/" className="btn btn-ghost btn-compact">
            ← Evaluation workspace
          </Link>
        </div>

        <div className="spec-grid">
          <section className="surface-panel">
            <div className="panel-header-row">
              <div>
                <h2>OpenRouter gateway</h2>
                <div className="meta">Server environment status</div>
              </div>
              <span className={s.configured ? "pill pill-live" : "pill"}>
                {s.configured ? "Server key set" : "BYOK mode"}
              </span>
            </div>

            <dl className="kv-list">
              <div className="kv-row">
                <dt className="kv-key">Gateway</dt>
                <dd className="kv-val" style={{ margin: 0 }}>
                  {s.gateway}
                </dd>
              </div>
              <div className="kv-row">
                <dt className="kv-key">Key mode</dt>
                <dd className="kv-val" style={{ margin: 0 }}>
                  {s.configured
                    ? "Server key configured. You can also supply a personal OpenRouter key (BYOK) per tab."
                    : "Bring your own OpenRouter API key in the workspace for live calls, or load the bundled CC0 walkthrough with no key."}
                </dd>
              </div>
              <div className="kv-row">
                <dt className="kv-key">Mock mode</dt>
                <dd className="kv-val" style={{ margin: 0 }}>
                  {s.mockMode
                    ? "Enabled — responses are marked MOCK and do not contact external providers."
                    : "Disabled — live evaluation mode."}
                </dd>
              </div>
              <div className="kv-row">
                <dt className="kv-key">BYOK handling</dt>
                <dd className="kv-val meta" style={{ margin: 0 }}>
                  Forwarded per request via HTTPS header to OpenRouter. Never
                  stored server-side, logged, or exported.
                </dd>
              </div>
            </dl>
          </section>

          <section className="surface-panel">
            <div className="panel-header-row">
              <div>
                <h2>Request contract</h2>
                <div className="meta">Fixed defaults across every model</div>
              </div>
              <span className="pill">Controlled</span>
            </div>

            <dl className="kv-list">
              <div className="kv-row">
                <dt className="kv-key">Temperature</dt>
                <dd className="kv-val meta" style={{ margin: 0 }}>
                  0.2
                </dd>
              </div>
              <div className="kv-row">
                <dt className="kv-key">Max output</dt>
                <dd className="kv-val meta" style={{ margin: 0 }}>
                  8,000 tokens
                </dd>
              </div>
              <div className="kv-row">
                <dt className="kv-key">Timeout</dt>
                <dd className="kv-val meta" style={{ margin: 0 }}>
                  240 seconds
                </dd>
              </div>
              <div className="kv-row">
                <dt className="kv-key">Routing</dt>
                <dd className="kv-val meta" style={{ margin: 0 }}>
                  Exact model slugs · provider fallbacks disabled · all
                  requested parameters required
                </dd>
              </div>
              <div className="kv-row">
                <dt className="kv-key">Audio limits</dt>
                <dd className="kv-val meta" style={{ margin: 0 }}>
                  WAV, MP3, FLAC, M4A/AAC, OGG · max 20 MiB / 120 seconds
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </main>
  );
}
