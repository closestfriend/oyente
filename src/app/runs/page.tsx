import { LocalRunsPanel } from "@/components/local-runs-panel";
import { listRuns } from "@/lib/store";
export const dynamic = "force-dynamic";
export default async function Runs() {
  const rows = await listRuns();
  return (
    <main className="shell">
      <header className="mast">
        <div>
          <div className="brand">Run ledger</div>
          <div className="meta">
            Browser BYOK history &amp; server audit records · {rows.length}{" "}
            server records
          </div>
        </div>
      </header>
      <p>
        <a href="/">← Evaluation workspace</a> ·{" "}
        <a href="/api/export?format=json">JSON export</a> ·{" "}
        <a href="/api/export?format=csv">CSV export</a>
      </p>
      <LocalRunsPanel />
      <section className="panel">
        <h2>Server ledger</h2>
        {rows.length ? (
          rows.map((r) => (
            <p key={r.id}>
              <a href={`/runs/${r.id}`}>{r.id}</a> · {r.audioName} · {r.status}{" "}
              · {r.mock ? "MOCK" : "LIVE"} · {r.createdAt.toLocaleString()}
            </p>
          ))
        ) : (
          <p>
            No server-persisted comparisons yet. Hosted BYOK runs are saved
            privately in your browser above; local CLI and self-hosted runs
            appear here.
          </p>
        )}
      </section>
    </main>
  );
}
