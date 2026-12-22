import { useState } from "react";
import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ApiClientError } from "../api/client";
import { getLinkAnalytics } from "../api/links";
import type { BreakdownItem } from "../bindings/BreakdownItem";

function BreakdownCard({
  title,
  items,
  total,
}: {
  title: string;
  items: BreakdownItem[];
  total: number;
}) {
  return (
    <section className="card">
      <h3>{title}</h3>
      {items.length === 0 ? (
        <p className="muted">No clicks recorded in the last 30 days.</p>
      ) : (
        <ul className="breakdown-list">
          {items.map((item) => {
            const pct = total > 0 ? Math.round((item.clicks / total) * 100) : 0;
            return (
              <li key={item.label}>
                <div className="space-between">
                  <span className="truncate" title={item.label}>
                    {item.label}
                  </span>
                  <span className="hint">
                    {item.clicks} ({pct}%)
                  </span>
                </div>
                <div className="breakdown-meter" aria-hidden="true">
                  <div
                    className="breakdown-fill"
                    style={{ width: `${Math.max(pct, 2)}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function LinkAnalytics() {
  const { id } = useParams();
  const numericId = Number(id);
  const validId = Number.isInteger(numericId) && numericId > 0;
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["link-analytics", numericId],
    queryFn: () => getLinkAnalytics(numericId),
    enabled: validId,
  });

  if (!validId) {
    return (
      <section className="card stack">
        <h1>Invalid link ID</h1>
        <div>
          <Link to="/dashboard" className="btn">
            Back to Dashboard
          </Link>
        </div>
      </section>
    );
  }

  if (isLoading) {
    return (
      <section className="card">
        <p className="muted">Loading 30-day analytics…</p>
      </section>
    );
  }

  if (error || !data) {
    const isNotFound = error instanceof ApiClientError && error.status === 404;
    return (
      <section className="card stack">
        <h1>{isNotFound ? "Link not found" : "Unable to load analytics"}</h1>
        <p className="muted">
          {isNotFound
            ? "This link does not exist or belongs to another account."
            : "Please try again in a moment."}
        </p>
        <div>
          <Link to="/dashboard" className="btn">
            Back to Dashboard
          </Link>
        </div>
      </section>
    );
  }

  const maxDaily = Math.max(
    1,
    ...data.daily_clicks.map((point) => point.clicks),
  );
  const firstDate = data.daily_clicks[0]?.date ?? "";
  const midDate =
    data.daily_clicks[Math.floor(data.daily_clicks.length / 2)]?.date ?? "";
  const lastDate = data.daily_clicks[data.daily_clicks.length - 1]?.date ?? "";
  const inspectedPoint =
    data.daily_clicks.find((point) => point.date === selectedDate) ?? null;

  return (
    <div className="stack">
      <div className="space-between">
        <div>
          <Link to="/dashboard" className="hint">
            ← Back to Dashboard
          </Link>
          <h1 style={{ marginTop: "0.25rem" }}>
            {data.link.title || `/s/${data.link.slug}`}
          </h1>
          <div className="row">
            <a
              href={`/s/${data.link.slug}`}
              target="_blank"
              rel="noreferrer"
              className="mono"
            >
              {data.link.short_url}
            </a>
            <span className={`badge ${data.link.status}`}>
              {data.link.status.replace("_", " ")}
            </span>
          </div>
          <p className="hint" style={{ wordBreak: "break-all" }}>
            Destination: {data.link.original_url}
          </p>
        </div>
        <div className="row">
          <Link to={`/preview/${data.link.slug}`} className="btn sm">
            Safe preview
          </Link>
          {data.link.status === "active" && (
            <a
              href={`/qr/${data.link.slug}`}
              download={`${data.link.slug}.svg`}
              className="btn sm"
            >
              Download QR SVG
            </a>
          )}
        </div>
      </div>

      <section className="kpi-grid" aria-label="Summary metrics">
        <div className="card">
          <div className="hint">Clicks (Last 30 Days)</div>
          <div className="kpi-value">{data.total_clicks}</div>
        </div>
        <div className="card">
          <div className="hint">Unique Visitors (30 Days)</div>
          <div className="kpi-value">{data.unique_visitors}</div>
        </div>
        <div className="card">
          <div className="hint">Total Lifetime Clicks</div>
          <div className="kpi-value">
            {data.link.clicks_count}
            {data.link.max_clicks !== null ? (
              <span className="hint" style={{ fontSize: "1rem" }}>
                {" "}
                / {data.link.max_clicks}
              </span>
            ) : null}
          </div>
        </div>
        <div className="card">
          <div className="hint">Expiration</div>
          <div style={{ marginTop: "0.45rem", fontWeight: 600 }}>
            {data.link.expires_at
              ? new Date(data.link.expires_at).toLocaleString()
              : "Never"}
          </div>
        </div>
      </section>

      <section className="card" aria-labelledby="daily-chart-heading">
        <div className="space-between">
          <h2 id="daily-chart-heading" style={{ margin: 0 }}>
            Daily Clicks (Last 30 Days, UTC)
          </h2>
          <span className="hint">
            Peak: {maxDaily === 1 && data.total_clicks === 0 ? 0 : maxDaily}/day
          </span>
        </div>

        <p className="chart-readout hint" aria-live="polite">
          {inspectedPoint ? (
            <>
              <strong className="mono">{inspectedPoint.date}</strong>:{" "}
              {inspectedPoint.clicks} click
              {inspectedPoint.clicks === 1 ? "" : "s"}
            </>
          ) : (
            "Select or hover any bar to inspect daily clicks."
          )}
        </p>

        <div
          className="chart-bars"
          role="group"
          aria-label={`Daily clicks over the last 30 days totaling ${data.total_clicks} clicks`}
        >
          {data.daily_clicks.map((point) => {
            const heightPct =
              point.clicks > 0
                ? Math.max(8, Math.round((point.clicks / maxDaily) * 100))
                : 3;
            const isSelected = selectedDate === point.date;
            const label = `${point.date}: ${point.clicks} click${point.clicks === 1 ? "" : "s"}`;
            return (
              <button
                key={point.date}
                type="button"
                className="chart-col"
                title={label}
                aria-label={label}
                aria-pressed={isSelected}
                onClick={() => setSelectedDate(point.date)}
                onMouseEnter={() => setSelectedDate(point.date)}
                onFocus={() => setSelectedDate(point.date)}
              >
                <span
                  className={`chart-bar${point.clicks === 0 ? " empty" : ""}${isSelected ? " selected" : ""}`}
                  style={{ height: `${heightPct}%` }}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>
        <div className="chart-axis">
          <span>{firstDate}</span>
          <span>{midDate}</span>
          <span>{lastDate}</span>
        </div>
      </section>

      <div className="breakdown-grid">
        <BreakdownCard
          title="Top Referers"
          items={data.top_referers}
          total={data.total_clicks}
        />
        <BreakdownCard
          title="Devices"
          items={data.devices}
          total={data.total_clicks}
        />
        <BreakdownCard
          title="Browsers"
          items={data.browsers}
          total={data.total_clicks}
        />
      </div>
    </div>
  );
}
