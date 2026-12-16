import { getRun } from "@/lib/store";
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
      <header className="mast">
        <div>
          <div className="brand">Reproducible run</div>
          <div className="meta">{r.id}</div>
        </div>
      </header>
      <p>
        <a href="/runs">← Run ledger</a>
      </p>
      <section className="panel">
        <h2>Audio provenance</h2>
        <p>
          {r.audioName} · {r.mimeType} · {r.duration}s · SHA-256 {r.audioHash}
        </p>
        <p className="meta">{r.preprocessing}</p>
        <h2>Prompt</h2>
        <p>{r.prompt}</p>
        <h2>Responses</h2>
        {data.responses.map((x) => (
          <article className="response" key={x.id}>
            <span className="blind">{x.blindLabel}</span>
            <pre>{x.raw ?? x.error}</pre>
            <p className="meta">
              Requested: {x.model} · Returned: {x.returnedModel ?? "—"} ·
              request {x.requestId ?? "—"} · {x.latencyMs ?? "—"}ms
            </p>
          </article>
        ))}
      </section>
    </main>
  );
}
