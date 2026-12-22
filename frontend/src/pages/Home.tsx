import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiClientError } from "../api/client";
import { createLink } from "../api/links";
import { useIsAuthenticated } from "../auth/token";
import type { LinkResponse } from "../bindings/LinkResponse";

export function Home() {
  const queryClient = useQueryClient();
  const [originalUrl, setOriginalUrl] = useState("");
  const [created, setCreated] = useState<LinkResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const isAuthenticated = useIsAuthenticated();

  const shortenMutation = useMutation({
    mutationFn: (url: string) => createLink({ original_url: url }),
    onSuccess: (link) => {
      setCreated(link);
      setCopied(false);
      void queryClient.invalidateQueries({ queryKey: ["links"] });
    },
  });

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!originalUrl.trim()) return;
    setCreated(null);
    setCopied(false);
    shortenMutation.mutate(originalUrl.trim());
  }

  async function handleCopy() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.short_url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const errorMessage =
    shortenMutation.error instanceof ApiClientError
      ? shortenMutation.error.message
      : shortenMutation.error
        ? "Could not shorten this URL."
        : null;

  return (
    <section className="hero stack" aria-labelledby="home-heading">
      <div className="card">
        <h1 id="home-heading">Shorten URLs &amp; generate dynamic QR codes</h1>
        <p className="muted">
          Paste any http:// or https:// URL for an instant short link and
          scalable SVG QR code.{" "}
          {isAuthenticated ? (
            <>
              Need custom slugs or analytics? Open your{" "}
              <Link to="/dashboard">Dashboard</Link>.
            </>
          ) : (
            <>
              <Link to="/register">Sign up</Link> for custom slugs, expiration
              dates, click limits, and 30-day analytics.
            </>
          )}
        </p>

        <form onSubmit={handleSubmit} className="stack" method="post">
          <div className="field">
            <label htmlFor="guest-url">Destination URL</label>
            <input
              id="guest-url"
              name="original_url"
              type="url"
              placeholder="https://example.com/article"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              aria-invalid={errorMessage ? "true" : undefined}
              aria-describedby={errorMessage ? "guest-url-error" : undefined}
              value={originalUrl}
              onChange={(e) => {
                setOriginalUrl(e.target.value);
                if (shortenMutation.isError) {
                  shortenMutation.reset();
                }
              }}
            />
          </div>
          <div className="row">
            <button
              type="submit"
              className="btn primary"
              disabled={shortenMutation.isPending}
            >
              {shortenMutation.isPending ? "Shortening…" : "Shorten URL"}
            </button>
          </div>
        </form>

        {errorMessage && (
          <p
            id="guest-url-error"
            role="alert"
            className="alert error"
            style={{ marginTop: "1rem" }}
          >
            {errorMessage}
          </p>
        )}

        {created && (
          <div className="result-panel" aria-live="polite">
            <div className="stack" style={{ gap: "0.65rem" }}>
              <div>
                <div className="hint">Short link</div>
                <a
                  href={`/s/${created.slug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mono"
                  style={{ fontWeight: 600, fontSize: "1.05rem" }}
                >
                  {created.short_url}
                </a>
              </div>
              <div className="hint truncate" title={created.original_url}>
                Destination: {created.original_url}
              </div>
              <div className="row">
                <button
                  type="button"
                  className="btn primary sm"
                  onClick={handleCopy}
                >
                  {copied ? "Copied!" : "Copy link"}
                </button>
                <a
                  href={`/qr/${created.slug}`}
                  download={`${created.slug}.svg`}
                  className="btn sm"
                >
                  Download SVG
                </a>
                <Link to={`/preview/${created.slug}`} className="btn sm">
                  Safe preview
                </Link>
              </div>
              {copied && (
                <span role="status" className="hint">
                  Short URL copied to clipboard.
                </span>
              )}
            </div>
            <div className="qr-frame">
              <img
                src={`/qr/${created.slug}`}
                alt={`QR code for ${created.short_url}`}
                width={168}
                height={168}
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
