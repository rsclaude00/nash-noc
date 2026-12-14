import type { ReactNode } from "react";
import type { Health } from "../api";

export function Dot({ h }: { h: Health }) {
  return <span className={`dot ${h}`} aria-label={h} />;
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      <div className="section-head">
        <h2>{title}</h2>
        {aside && <div className="section-aside">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: Health }) {
  return (
    <div className="stat">
      <div className="label">{label}</div>
      <div className={`value ${tone ? "z-" + tone : ""}`}>{value}</div>
      {sub && <div className="meta">{sub}</div>}
    </div>
  );
}

export function Loading({ error }: { error: string | null }) {
  return error ? <div className="banner bad">Couldn't load data: {error}</div> : <div className="empty">Loading…</div>;
}

export function Copy({ text }: { text: string }) {
  return (
    <button className="copy" title="Copy" onClick={() => navigator.clipboard?.writeText(text).catch(() => undefined)}>
      {text}
    </button>
  );
}
