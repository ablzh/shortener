import { del, get, patch, post } from "./client";
import type { CreateLinkRequest } from "../bindings/CreateLinkRequest";
import type { LinkAnalyticsResponse } from "../bindings/LinkAnalyticsResponse";
import type { LinkPreviewResponse } from "../bindings/LinkPreviewResponse";
import type { LinkResponse } from "../bindings/LinkResponse";
import type { LinkStatus } from "../bindings/LinkStatus";
import type { Page } from "../bindings/Page";
import type { UpdateLinkRequest } from "../bindings/UpdateLinkRequest";

export interface ListLinksParams {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: LinkStatus | "";
}

export function createLink(payload: CreateLinkRequest): Promise<LinkResponse> {
  return post<LinkResponse>("/api/links", payload);
}

export function listLinks(
  params: ListLinksParams = {},
): Promise<Page<LinkResponse>> {
  const qs = new URLSearchParams();
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("page_size", String(params.pageSize));
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.status) qs.set("status", params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return get<Page<LinkResponse>>(`/api/links${suffix}`);
}

export function getLink(id: number): Promise<LinkResponse> {
  return get<LinkResponse>(`/api/links/${id}`);
}

export function updateLink(
  id: number,
  payload: UpdateLinkRequest,
): Promise<LinkResponse> {
  return patch<LinkResponse>(`/api/links/${id}`, payload);
}

export function deleteLink(id: number): Promise<void> {
  return del(`/api/links/${id}`);
}

export function getLinkAnalytics(id: number): Promise<LinkAnalyticsResponse> {
  return get<LinkAnalyticsResponse>(`/api/links/${id}/analytics`);
}

export function getLinkPreview(slug: string): Promise<LinkPreviewResponse> {
  return get<LinkPreviewResponse>(
    `/api/links/${encodeURIComponent(slug)}/preview`,
  );
}
