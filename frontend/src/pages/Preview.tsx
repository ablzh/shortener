import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ApiClientError } from "../api/client";
import { getLinkPreview } from "../api/links";

function formatStatusLabel(status: string): string {
  return status.replace("_", " ");
}

export function Preview() {
  const { slug = "" } = useParams();

  const { data, isLoading, error } = useQuery({
    queryKey: ["link-preview", slug],
    queryFn: () => getLinkPreview(slug),
    enabled: slug.length > 0,
    retry: false,
  });

  if (isLoading) {
    return (
      <section className="hero card">
        <p className="muted">Checking link destination…</p>
      </section>
    );
  }

  if (error || !data) {
    const isNotFound = error instanceof ApiClientError && error.status === 404;
    return (
      <section className="hero card stack" aria-labelledby="preview-err">
        <h1 id="preview-err">
          {isNotFound ? "Short link not found" : "Could not load preview"}
        </h1>
        <p className="muted">
          {isNotFound
            ? `No link exists for slug "${slug}".`
            : "Something went wrong while inspecting this short link."}
        </p>
        <div>
          <Link to="/" className="btn">
            Back to Home
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="hero card stack" aria-labelledby="preview-heading">
      <div className="space-between">
        <h1 id="preview-heading">Safe Link Preview</h1>
        <span className={`badge ${data.status}`}>
          {formatStatusLabel(data.status)}
        </span>
      </div>

      {data.title && (
        <div>
          <div className="hint">Title</div>
          <strong>{data.title}</strong>
        </div>
      )}

      <div>
        <div className="hint">Destination URL</div>
        <p className="mono" style={{ wordBreak: "break-all", margin: "0.25rem 0" }}>
          {data.original_url}
        </p>
      </div>

      {data.is_available ? (
        <div className="row">
          <a href={`/s/${data.slug}`} className="btn primary">
            Continue to destination
          </a>
          <Link to="/" className="btn">
            Cancel
          </Link>
        </div>
      ) : (
        <div className="stack">
          <p role="status" className="alert info">
            This short link is currently{" "}
            <strong>{formatStatusLabel(data.status)}</strong> and will not
            redirect.
          </p>
          <div>
            <Link to="/" className="btn">
              Back to Home
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
