import { useCallback, useEffect, useState } from "react";
import { listAdvisorHistory, type AdvisorHistory } from "../db";
import { friendlyError } from "../lib/errors";

const dateTime = (value: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const usd = (value: number) =>
  new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(value);

export function Advisor() {
  const [rows, setRows] = useState<AdvisorHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    setError(null);
    try { setRows(await listAdvisorHistory(50)); }
    catch (err) { setError(friendlyError(err)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>BORIS HIVE Advisor</h1>
          <p className="muted">Historique privé des analyses et recommandations validées.</p>
        </div>
        <button className="secondary" onClick={() => void reload()} disabled={loading}>
          {loading ? "Loading…" : "Refresh"}
        </button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <section className="card">
        <div className="section-heading"><h2>Recent decisions</h2><span className="muted">{rows.length} / 50</span></div>
        {loading && rows.length === 0 ? <p className="muted">Loading advisor history…</p> :
          rows.length === 0 ? <p className="muted">No durable advisor history yet. It will appear after the Supabase migration, Edge Function, and GitHub secrets are configured.</p> :
          <div className="advisor-history-wrap">
            <table className="advisor-history">
              <thead><tr>
                <th scope="col">Date</th><th scope="col">Pair</th><th scope="col">Action</th>
                <th scope="col">Score</th><th scope="col">Data</th><th scope="col">False-signal risk</th>
                <th scope="col">Indicative amount</th>
              </tr></thead>
              <tbody>{rows.map((row) => <tr key={row.id}>
                <td>{dateTime(row.observed_at)}</td><td>{row.pair}</td>
                <td><strong>{row.advisory_action}</strong></td><td>{row.score}/100</td>
                <td>{row.data_quality}/100</td><td>{row.false_signal_risk}/100</td>
                <td>{usd(row.recommended_amount_usd)}</td>
              </tr>)}</tbody>
            </table>
          </div>
        }
      </section>
      {rows.length > 0 && <section className="card">
        <h2>Latest analysis details</h2>
        <p className="muted">{rows[0].pair} · {dateTime(rows[0].observed_at)} · source: {rows[0].source_decision}</p>
        <ul>{rows[0].reasons.map((reason, index) => <li key={index}>{reason}</li>)}</ul>
        <p className="muted">Risk engine approval: {rows[0].approved_by_risk_engine ? "Yes" : "No"}. No orders are placed automatically.</p>
      </section>}
    </>
  );
}
