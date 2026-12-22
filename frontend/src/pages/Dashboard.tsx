import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiClientError } from "../api/client";
import {
  createLink,
  deleteLink,
  listLinks,
  updateLink,
} from "../api/links";
import type { LinkResponse } from "../bindings/LinkResponse";
import type { LinkStatus } from "../bindings/LinkStatus";
import { ModalDialog } from "../components/ModalDialog";

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toUtcIsoOrNull(localValue: string): string | null {
  if (!localValue.trim()) return null;
  const d = new Date(localValue);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function formatStatus(status: LinkStatus): string {
  return status.replace("_", " ");
}

export function Dashboard() {
  const queryClient = useQueryClient();

  // Create form state
  const [originalUrl, setOriginalUrl] = useState("");
  const [customSlug, setCustomSlug] = useState("");
  const [title, setTitle] = useState("");
  const [maxClicks, setMaxClicks] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);

  // List filter & pagination state
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<LinkStatus | "">("");
  const [page, setPage] = useState(1);

  // Active modals & feedback
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [qrLink, setQrLink] = useState<LinkResponse | null>(null);
  const [editingLink, setEditingLink] = useState<LinkResponse | null>(null);
  const [deletingLink, setDeletingLink] = useState<LinkResponse | null>(null);

  // Edit modal fields
  const [editUrl, setEditUrl] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editMaxClicks, setEditMaxClicks] = useState("");
  const [editExpiresAt, setEditExpiresAt] = useState("");
  const [editIsActive, setEditIsActive] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    if (!search.trim()) {
      setDebouncedSearch("");
      return;
    }
    const timer = window.setTimeout(() => setDebouncedSearch(search), 200);
    return () => window.clearTimeout(timer);
  }, [search]);

  const linksQuery = useQuery({
    queryKey: ["links", { page, search: debouncedSearch, statusFilter }],
    queryFn: () =>
      listLinks({
        page,
        pageSize: 15,
        search: debouncedSearch,
        status: statusFilter,
      }),
  });

  const createMutation = useMutation({
    mutationFn: createLink,
    onSuccess: () => {
      setOriginalUrl("");
      setCustomSlug("");
      setTitle("");
      setMaxClicks("");
      setExpiresAt("");
      setCreateError(null);
      setPage(1);
      void queryClient.invalidateQueries({ queryKey: ["links"] });
    },
    onError: (err) => {
      setCreateError(
        err instanceof ApiClientError
          ? err.status === 409
            ? "That custom slug is already taken or reserved. Please choose another."
            : err.message
          : "Failed to create link.",
      );
    },
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) =>
      updateLink(id, { is_active: isActive }),
    onSuccess: (updated) => {
      setActionError(null);
      if (qrLink && qrLink.id === updated.id) {
        setQrLink(updated);
      }
      void queryClient.invalidateQueries({ queryKey: ["links"] });
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : "Failed to update link status.",
      );
    },
  });

  const editMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: number;
      payload: Parameters<typeof updateLink>[1];
    }) => updateLink(id, payload),
    onSuccess: () => {
      setEditingLink(null);
      setEditError(null);
      void queryClient.invalidateQueries({ queryKey: ["links"] });
    },
    onError: (err) => {
      setEditError(
        err instanceof ApiClientError ? err.message : "Failed to save changes.",
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteLink,
    onSuccess: () => {
      setDeletingLink(null);
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ["links"] });
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiClientError ? err.message : "Failed to delete link.",
      );
    },
  });

  function handleCreateSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreateError(null);

    const parsedMax = maxClicks.trim() ? Number(maxClicks.trim()) : null;
    if (
      parsedMax !== null &&
      (!Number.isInteger(parsedMax) || parsedMax <= 0)
    ) {
      setCreateError("Max clicks must be a positive whole number.");
      return;
    }

    createMutation.mutate({
      original_url: originalUrl.trim(),
      custom_slug: customSlug.trim() || null,
      title: title.trim() || null,
      max_clicks: parsedMax,
      expires_at: toUtcIsoOrNull(expiresAt),
    });
  }

  function openEditModal(link: LinkResponse) {
    setEditingLink(link);
    setEditUrl(link.original_url);
    setEditTitle(link.title ?? "");
    setEditMaxClicks(link.max_clicks !== null ? String(link.max_clicks) : "");
    setEditExpiresAt(toDatetimeLocalValue(link.expires_at));
    setEditIsActive(link.is_active);
    setEditError(null);
  }

  function handleEditSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingLink) return;
    setEditError(null);

    const parsedMax = editMaxClicks.trim()
      ? Number(editMaxClicks.trim())
      : null;
    if (
      parsedMax !== null &&
      (!Number.isInteger(parsedMax) || parsedMax <= 0)
    ) {
      setEditError("Max clicks must be a positive whole number.");
      return;
    }

    editMutation.mutate({
      id: editingLink.id,
      payload: {
        original_url: editUrl.trim(),
        title: editTitle.trim() || null,
        is_active: editIsActive,
        max_clicks: parsedMax,
        expires_at: toUtcIsoOrNull(editExpiresAt),
      },
    });
  }

  async function handleCopy(link: LinkResponse) {
    try {
      await navigator.clipboard.writeText(link.short_url);
      setCopiedId(link.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  }

  const pageData = linksQuery.data;

  return (
    <div className="stack">
      <section className="card" aria-labelledby="create-link-heading">
        <h1 id="create-link-heading">Create Short Link</h1>
        <form onSubmit={handleCreateSubmit} className="stack" method="post">
          <div className="field">
            <label htmlFor="dash-url">Destination URL</label>
            <input
              id="dash-url"
              name="original_url"
              type="url"
              placeholder="https://example.com/campaign"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={originalUrl}
              onChange={(e) => {
                setOriginalUrl(e.target.value);
                if (createError) setCreateError(null);
              }}
            />
          </div>

          <div className="field-grid">
            <div className="field">
              <label htmlFor="dash-slug">Custom slug (optional)</label>
              <input
                id="dash-slug"
                name="custom_slug"
                type="text"
                placeholder="spring-launch"
                minLength={3}
                maxLength={32}
                pattern={"[A-Za-z0-9_\\-]{3,32}"}
                title="3–32 characters: letters, numbers, hyphens (-), or underscores (_)"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-describedby="dash-slug-hint"
                value={customSlug}
                onChange={(e) => {
                  setCustomSlug(e.target.value);
                  if (createError) setCreateError(null);
                }}
              />
              <span id="dash-slug-hint" className="hint">
                3–32 chars (letters, numbers, - or _). Lowercased and immutable
                after creation.
              </span>
            </div>

            <div className="field">
              <label htmlFor="dash-title">Title (optional)</label>
              <input
                id="dash-title"
                name="title"
                type="text"
                placeholder="Spring Campaign"
                maxLength={200}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (createError) setCreateError(null);
                }}
              />
            </div>

            <div className="field">
              <label htmlFor="dash-max-clicks">Max clicks (optional)</label>
              <input
                id="dash-max-clicks"
                name="max_clicks"
                type="number"
                min={1}
                step={1}
                placeholder="Unlimited"
                value={maxClicks}
                onChange={(e) => {
                  setMaxClicks(e.target.value);
                  if (createError) setCreateError(null);
                }}
              />
            </div>

            <div className="field">
              <label htmlFor="dash-expires">Expires at (optional)</label>
              <div className="input-with-action">
                <input
                  id="dash-expires"
                  name="expires_at"
                  type="datetime-local"
                  value={expiresAt}
                  onChange={(e) => {
                    setExpiresAt(e.target.value);
                    if (createError) setCreateError(null);
                  }}
                />
                {expiresAt && (
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => setExpiresAt("")}
                    aria-label="Clear expiration date"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="row">
            <button
              type="submit"
              className="btn primary"
              disabled={createMutation.isPending}
            >
              {createMutation.isPending ? "Creating…" : "Create link"}
            </button>
          </div>
        </form>

        {createError && (
          <p role="alert" className="alert error" style={{ marginTop: "1rem" }}>
            {createError}
          </p>
        )}
      </section>

      <section className="card stack" aria-labelledby="links-heading">
        <div className="space-between">
          <h2 id="links-heading" style={{ margin: 0 }}>
            Your Links
          </h2>
          <search className="filter-search">
            <form
              className="filter-form"
              onSubmit={(e) => e.preventDefault()}
              aria-label="Filter links"
            >
              <div className="filter-control">
                <label htmlFor="filter-search" className="hint">
                  Search
                </label>
                <input
                  id="filter-search"
                  name="search"
                  type="search"
                  placeholder="Slug, title, or URL…"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <div className="filter-control filter-status">
                <label htmlFor="filter-status" className="hint">
                  Status
                </label>
                <select
                  id="filter-status"
                  name="status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as LinkStatus | "");
                    setPage(1);
                  }}
                >
                  <option value="">All statuses</option>
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                  <option value="expired">Expired</option>
                  <option value="limit_reached">Limit reached</option>
                </select>
              </div>
            </form>
          </search>
        </div>

        {actionError && (
          <p role="alert" className="alert error">
            {actionError}
          </p>
        )}

        {linksQuery.isLoading ? (
          <p className="muted">Loading links…</p>
        ) : linksQuery.isError ? (
          <p role="alert" className="alert error">
            Failed to load your links.
          </p>
        ) : pageData && pageData.items.length === 0 ? (
          <p className="muted">
            No links match your current filter. Create your first short link
            above.
          </p>
        ) : pageData ? (
          <>
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="links-heading"
              className="table-wrapper"
            >
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Short Link</th>
                    <th scope="col">Destination</th>
                    <th scope="col">Status</th>
                    <th scope="col">Clicks</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pageData.items.map((link) => (
                    <tr key={link.id}>
                      <th scope="row">
                        <div className="stack" style={{ gap: "0.2rem" }}>
                          <a
                            href={`/s/${link.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            className="mono truncate slug-cell"
                            title={`/s/${link.slug}`}
                          >
                            /s/{link.slug}
                          </a>
                          {link.title && (
                            <span
                              className="hint truncate slug-cell"
                              title={link.title}
                            >
                              {link.title}
                            </span>
                          )}
                        </div>
                      </th>
                      <td data-label="Destination">
                        <span
                          className="truncate dest-cell"
                          title={link.original_url}
                        >
                          {link.original_url}
                        </span>
                      </td>
                      <td data-label="Status" className="nowrap-cell">
                        <span className={`badge ${link.status}`}>
                          {formatStatus(link.status)}
                        </span>
                      </td>
                      <td data-label="Clicks" className="nowrap-cell">
                        {link.clicks_count}
                        {link.max_clicks !== null ? ` / ${link.max_clicks}` : ""}
                      </td>
                      <td data-label="Actions">
                        <div className="row actions-row">
                          <button
                            type="button"
                            className="btn sm"
                            onClick={() => handleCopy(link)}
                          >
                            {copiedId === link.id ? "Copied" : "Copy"}
                          </button>
                          <button
                            type="button"
                            className="btn sm"
                            onClick={() => setQrLink(link)}
                          >
                            QR
                          </button>
                          <Link
                            to={`/links/${link.id}`}
                            className="btn sm"
                          >
                            Analytics
                          </Link>
                          <button
                            type="button"
                            className="btn sm"
                            onClick={() =>
                              toggleMutation.mutate({
                                id: link.id,
                                isActive: !link.is_active,
                              })
                            }
                            disabled={toggleMutation.isPending}
                          >
                            {link.is_active ? "Pause" : "Activate"}
                          </button>
                          <button
                            type="button"
                            className="btn sm"
                            onClick={() => openEditModal(link)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn danger sm"
                            onClick={() => setDeletingLink(link)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {pageData.total_pages > 1 && (
              <div className="space-between">
                <span className="hint">
                  Page {pageData.page} of {pageData.total_pages} (
                  {pageData.total_items} links)
                </span>
                <div className="row">
                  <button
                    type="button"
                    className="btn sm"
                    disabled={pageData.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="btn sm"
                    disabled={pageData.page >= pageData.total_pages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        ) : null}
      </section>

      {/* Dynamic QR Modal */}
      <ModalDialog
        open={qrLink !== null}
        title={qrLink ? `QR Code — /s/${qrLink.slug}` : "QR Code"}
        onClose={() => setQrLink(null)}
      >
        {qrLink && (
          <div className="stack" style={{ alignItems: "center" }}>
            <div className="mono">{qrLink.short_url}</div>
            {qrLink.status === "active" ? (
              <>
                <div className="qr-frame large">
                  <img
                    src={`/qr/${qrLink.slug}?v=${encodeURIComponent(qrLink.updated_at)}`}
                    alt={`QR code for ${qrLink.short_url}`}
                    width={240}
                    height={240}
                  />
                </div>
                <div className="row">
                  <a
                    href={`/qr/${qrLink.slug}`}
                    download={`${qrLink.slug}.svg`}
                    className="btn primary"
                  >
                    Download SVG
                  </a>
                  <Link
                    to={`/preview/${qrLink.slug}`}
                    className="btn"
                    onClick={() => setQrLink(null)}
                  >
                    Open preview
                  </Link>
                </div>
              </>
            ) : (
              <div className="stack" style={{ width: "100%" }}>
                <p role="status" className="alert info">
                  This link is currently{" "}
                  <strong>{formatStatus(qrLink.status)}</strong>, so{" "}
                  <code className="mono">/qr/{qrLink.slug}</code> returns{" "}
                  <strong>410 Gone</strong>.
                </p>
                {!qrLink.is_active && (
                  <button
                    type="button"
                    className="btn primary"
                    disabled={toggleMutation.isPending}
                    onClick={() =>
                      toggleMutation.mutate({ id: qrLink.id, isActive: true })
                    }
                  >
                    Activate link to view QR
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </ModalDialog>

      {/* Edit Link Modal */}
      <ModalDialog
        open={editingLink !== null}
        title={editingLink ? `Edit /s/${editingLink.slug}` : "Edit Link"}
        onClose={() => setEditingLink(null)}
      >
        {editingLink && (
          <form onSubmit={handleEditSubmit} className="stack" method="post">
            <div className="field">
              <label htmlFor="edit-slug">Slug (immutable)</label>
              <input
                id="edit-slug"
                type="text"
                value={editingLink.slug}
                readOnly
                disabled
              />
            </div>
            <div className="field">
              <label htmlFor="edit-url">Destination URL</label>
              <input
                id="edit-url"
                name="original_url"
                type="url"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={editUrl}
                onChange={(e) => {
                  setEditUrl(e.target.value);
                  if (editError) setEditError(null);
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="edit-title">Title</label>
              <input
                id="edit-title"
                name="title"
                type="text"
                maxLength={200}
                value={editTitle}
                onChange={(e) => {
                  setEditTitle(e.target.value);
                  if (editError) setEditError(null);
                }}
              />
            </div>
            <div className="field-grid">
              <div className="field">
                <label htmlFor="edit-max-clicks">Max clicks</label>
                <input
                  id="edit-max-clicks"
                  name="max_clicks"
                  type="number"
                  min={1}
                  step={1}
                  placeholder="Unlimited"
                  value={editMaxClicks}
                  onChange={(e) => {
                    setEditMaxClicks(e.target.value);
                    if (editError) setEditError(null);
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor="edit-expires">Expires at</label>
                <div className="input-with-action">
                  <input
                    id="edit-expires"
                    name="expires_at"
                    type="datetime-local"
                    value={editExpiresAt}
                    onChange={(e) => {
                      setEditExpiresAt(e.target.value);
                      if (editError) setEditError(null);
                    }}
                  />
                  {editExpiresAt && (
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => setEditExpiresAt("")}
                      aria-label="Clear expiration date"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={editIsActive}
                onChange={(e) => setEditIsActive(e.target.checked)}
              />
              Link is active
            </label>
            {editError && (
              <p role="alert" className="alert error">
                {editError}
              </p>
            )}
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn"
                onClick={() => setEditingLink(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn primary"
                disabled={editMutation.isPending}
              >
                {editMutation.isPending ? "Saving…" : "Save changes"}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Delete Confirmation Modal */}
      <ModalDialog
        open={deletingLink !== null}
        title="Delete link?"
        onClose={() => setDeletingLink(null)}
      >
        {deletingLink && (
          <div className="stack">
            <p className="muted" style={{ margin: 0 }}>
              Permanently delete{" "}
              <strong className="mono">/s/{deletingLink.slug}</strong> and all
              of its recorded click analytics? Printed QR codes pointing to this
              slug will stop working.
            </p>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn"
                autoFocus
                onClick={() => setDeletingLink(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn danger"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(deletingLink.id)}
              >
                {deleteMutation.isPending ? "Deleting…" : "Delete link"}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
