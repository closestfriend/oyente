import { SiteHeader } from "@/components/site-header";
import { getRun } from "@/lib/store";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function Detail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const data = await getRun(id);
  if (!data.run) notFound();
  const r = data.run;

  return (
    <main className="shell">
      <SiteHeader active="runs" subtitle={`Audit record · ${r.id}`} />

      <div className="page-stack">
        <div className="stage-toolbar">
          <Link href="/runs" className="btn btn-ghost btn-compact">
            ← Run ledger
          </Link>
          <span className={r.mock ? "pill pill-mock" : "pill pill-live"}>
            {r.mock ? "MOCK" : "LIVE"}
          </span>
        </div>

        <div className="spec-grid">
          <section className="surface-panel">
            <h2>Audio provenance</h2>
            <dl className="kv-list">
              <div className="kv-row">
                <dt className="kv-key">File</dt>
                <dd className="kv-val" style={{ margin: 0 }}>
                  {r.audioName}
                </dd>
              </div>
              <div className="kv-row">
                <dt className="kv-key">Format &amp; length</dt>
                <dd className="kv-val meta" style={{ margin: 0 }}>
                  {r.mimeType} · {r.duration}s
                </dd>
              </div>
              <div className="kv-row">
                <dt className="kv-key">SHA-256</dt>
                <dd className="kv-val meta" style={{ margin: 0 }}>
                  {r.audioHash}
                </dd>
              </div>
              <div className="kv-row">
                <dt className="kv-key">Preprocessing</dt>
                <dd className="kv-val meta" style={{ margin: 0 }}>
                  {r.preprocessing}
                </dd>
              </div>
            </dl>
          </section>

          <section className="surface-panel">
            <h2>Prompt</h2>
            <p style={{ margin: "12px 0 0", lineHeight: 1.6 }}>{r.prompt}</p>
          </section>
        </div>

        <section className="surface-panel">
          <div className="panel-header-row" style={{ marginBottom: 16 }}>
            <div>
              <h2>Recorded model responses</h2>
              <div className="meta">{data.responses.length} entries</div>
            </div>
          </div>

          <div className="responses-grid">
            {data.responses.map((x) => (
              <article className="response-card" key={x.id}>
                <div className="response-head">
                  <div className="response-identity">
                    <div className="identity-badges">
                      <span className="badge-diagnostic">{x.model}</span>
                      <span className="pill">{x.blindLabel}</span>
                    </div>
                    <div className="telemetry-line">
                      Returned: {x.returnedModel ?? "—"} · request{" "}
                      {x.requestId ?? "—"} ·{" "}
                      {x.latencyMs ? `${(x.latencyMs / 1000).toFixed(2)} s` : "—"}
                    </div>
                  </div>
                </div>
                <div className="response-body">
                  <pre className="raw-pre">{x.raw ?? x.error}</pre>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
