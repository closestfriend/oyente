import { LocalRunsPanel } from "@/components/local-runs-panel";
import { SiteHeader } from "@/components/site-header";
import { listRuns } from "@/lib/store";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function Runs() {
  const rows = await listRuns();
  return (
    <main className="shell">
      <SiteHeader
        active="runs"
        subtitle={`Run ledger · browser BYOK history & ${rows.length} server audit ${rows.length === 1 ? "record" : "records"}`}
      />

      <div className="page-stack">
        <div className="stage-toolbar">
          <div className="toolbar-group">
            <Link href="/" className="btn btn-ghost btn-compact">
              ← Evaluation workspace
            </Link>
          </div>
          <div className="toolbar-group">
            <a
              href="/api/export?format=json"
              className="btn btn-ghost btn-compact"
            >
              Server JSON export
            </a>
            <a
              href="/api/export?format=csv"
              className="btn btn-ghost btn-compact"
            >
              Server CSV export
            </a>
          </div>
        </div>

        <LocalRunsPanel />

        <section className="surface-panel">
          <div className="panel-header-row">
            <div>
              <h2>Server SQLite ledger</h2>
              <div className="meta">
                CLI and self-hosted runs recorded with SHA-256 audio provenance
              </div>
            </div>
            <span className="pill">{rows.length} records</span>
          </div>

          {rows.length > 0 ? (
            <div className="ledger-list">
              {rows.map((r) => (
                <div className="ledger-row" key={r.id}>
                  <div className="ledger-row-top">
                    <div className="ledger-title">
                      <Link href={`/runs/${r.id}`}>
                        <strong>{r.audioName}</strong>
                      </Link>
                      <span
                        className={r.mock ? "pill pill-mock" : "pill pill-live"}
                      >
                        {r.mock ? "MOCK" : "LIVE"}
                      </span>
                      <span className="pill">{r.status}</span>
                    </div>
                    <div className="toolbar-group">
                      <span className="meta">
                        {r.createdAt.toLocaleString()}
                      </span>
                      <Link
                        href={`/runs/${r.id}`}
                        className="btn btn-ghost btn-compact"
                      >
                        Open record →
                      </Link>
                    </div>
                  </div>
                  <div className="meta">ID: {r.id}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="meta" style={{ marginTop: 14, marginBottom: 0 }}>
              No server-persisted comparisons on this instance. Browser BYOK
              runs are saved privately in your browser ledger above; local CLI
              and self-hosted runs appear here.
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
