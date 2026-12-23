use axum::http::{header, HeaderMap, StatusCode};
use chrono::Utc;
use loco_rs::{model::query, prelude::*};
use serde::Deserialize;

use crate::{
    data::settings::AppSettings,
    dtos::{
        common::Page,
        links::{
            CreateLinkRequest, LinkAnalyticsResponse, LinkPreviewResponse, LinkResponse,
            UpdateLinkRequest,
        },
    },
    models::{
        clicks,
        links::{self, CreateLinkInput, LinkStatus, UpdateLinkInput},
        users,
    },
    realtime::{LinkDeletedEvent, RealtimeBus, RealtimeEvent},
};

const DEFAULT_PAGE: u64 = 1;
const DEFAULT_PAGE_SIZE: u64 = 20;
const MAX_PAGE_SIZE: u64 = 100;

#[derive(Debug, Deserialize)]
pub struct ListLinksQuery {
    #[serde(default = "default_page")]
    pub page: u64,
    #[serde(default = "default_page_size")]
    pub page_size: u64,
    #[serde(default)]
    pub search: Option<String>,
    #[serde(default)]
    pub status: Option<LinkStatus>,
}

const fn default_page() -> u64 {
    DEFAULT_PAGE
}

const fn default_page_size() -> u64 {
    DEFAULT_PAGE_SIZE
}

/// Create a short link in guest mode (no `Authorization` header) or authenticated mode (valid JWT).
///
/// # Errors
/// Returns `401` if an `Authorization` header is present but invalid/expired,
/// `400` for invalid URLs or guest attempts to set authenticated-only options,
/// and `409` if a custom slug is already taken or reserved.
#[debug_handler]
pub async fn create(
    auth: Option<auth::JWT>,
    headers: HeaderMap,
    State(ctx): State<AppContext>,
    Json(params): Json<CreateLinkRequest>,
) -> Result<Response> {
    let settings = AppSettings::from_context(&ctx)?;

    let user = match auth {
        Some(jwt) => match users::Model::find_by_pid(&ctx.db, &jwt.claims.pid).await {
            Ok(user) => Some(user),
            Err(ModelError::EntityNotFound) => return unauthorized("unauthorized"),
            Err(err) => return Err(err.into()),
        },
        None if headers.contains_key(header::AUTHORIZATION) => {
            return unauthorized("invalid or expired token");
        }
        None => None,
    };

    let link = if let Some(user) = user {
        links::Model::create_for_user(
            &ctx.db,
            user.id,
            CreateLinkInput {
                original_url: params.original_url,
                custom_slug: params.custom_slug,
                title: params.title,
                max_clicks: params.max_clicks,
                expires_at: params.expires_at,
            },
            &settings.base_url,
        )
        .await?
    } else {
        if params.has_authenticated_only_fields() {
            return bad_request(
                "Authentication is required for custom slugs, titles, expiration, or click limits.",
            );
        }
        let terms_version = super::require_terms(params.accepted_terms_version)?;
        links::Model::create_guest(
            &ctx.db,
            &params.original_url,
            &settings.base_url,
            terms_version,
        )
        .await?
    };

    let response = LinkResponse::from_model(&link, &settings.base_url, Utc::now());
    if let Some(owner_id) = link.user_id {
        RealtimeBus::publish_from_context(
            &ctx,
            owner_id,
            RealtimeEvent::LinkCreated(response.clone()),
        );
    }

    format::render().status(StatusCode::CREATED).json(response)
}

/// List paginated links owned by the authenticated user.
///
/// # Errors
/// Returns `401` if unauthenticated or database errors on query failure.
#[debug_handler]
pub async fn list(
    auth: auth::JWTWithUser<users::Model>,
    Query(params): Query<ListLinksQuery>,
    State(ctx): State<AppContext>,
) -> Result<Response> {
    let settings = AppSettings::from_context(&ctx)?;
    let now = Utc::now();
    let pagination = query::PaginationQuery {
        page: params.page.max(1),
        page_size: params.page_size.clamp(1, MAX_PAGE_SIZE),
    };

    let page_res = links::Model::list_for_user(
        &ctx.db,
        auth.user.id,
        params.search.as_deref(),
        params.status,
        &pagination,
        now,
    )
    .await?;

    let items = page_res
        .page
        .iter()
        .map(|link| LinkResponse::from_model(link, &settings.base_url, now))
        .collect();

    format::json(Page {
        items,
        page: page_res.meta.page,
        page_size: page_res.meta.page_size,
        total_pages: page_res.meta.total_pages,
        total_items: page_res.meta.total_items,
    })
}

/// Fetch a single link owned by the authenticated user.
///
/// # Errors
/// Returns `404` if missing or owned by another user.
#[debug_handler]
pub async fn show(
    auth: auth::JWTWithUser<users::Model>,
    Path(id): Path<i64>,
    State(ctx): State<AppContext>,
) -> Result<Response> {
    let settings = AppSettings::from_context(&ctx)?;
    let link = links::Model::find_owned_by_id(&ctx.db, id, auth.user.id).await?;
    format::json(LinkResponse::from_model(
        &link,
        &settings.base_url,
        Utc::now(),
    ))
}

/// Update mutable attributes of an owned link (`slug` remains immutable).
///
/// # Errors
/// Returns `404` if missing/not owned, or `400` on validation errors.
#[debug_handler]
pub async fn update(
    auth: auth::JWTWithUser<users::Model>,
    Path(id): Path<i64>,
    State(ctx): State<AppContext>,
    Json(params): Json<UpdateLinkRequest>,
) -> Result<Response> {
    let settings = AppSettings::from_context(&ctx)?;
    let link = links::Model::find_owned_by_id(&ctx.db, id, auth.user.id).await?;
    let updated = link
        .into_active_model()
        .apply_update(
            &ctx.db,
            UpdateLinkInput {
                original_url: params.original_url,
                title: params.title.into_option(),
                is_active: params.is_active,
                max_clicks: params.max_clicks.into_option(),
                expires_at: params.expires_at.into_option(),
            },
            &settings.base_url,
        )
        .await?;

    let response = LinkResponse::from_model(&updated, &settings.base_url, Utc::now());
    RealtimeBus::publish_from_context(
        &ctx,
        auth.user.id,
        RealtimeEvent::LinkUpdated(response.clone()),
    );

    format::json(response)
}

/// Delete an owned link and cascade-delete its click records.
///
/// # Errors
/// Returns `404` if missing or owned by another user.
#[debug_handler]
pub async fn remove(
    auth: auth::JWTWithUser<users::Model>,
    Path(id): Path<i64>,
    State(ctx): State<AppContext>,
) -> Result<Response> {
    links::Model::delete_owned(&ctx.db, id, auth.user.id).await?;
    RealtimeBus::publish_from_context(
        &ctx,
        auth.user.id,
        RealtimeEvent::LinkDeleted(LinkDeletedEvent { link_id: id }),
    );
    format::render().status(StatusCode::NO_CONTENT).empty()
}

/// Return last-30-days analytics for an owned link.
///
/// # Errors
/// Returns `404` if missing or owned by another user.
#[debug_handler]
pub async fn analytics(
    auth: auth::JWTWithUser<users::Model>,
    Path(id): Path<i64>,
    State(ctx): State<AppContext>,
) -> Result<Response> {
    let settings = AppSettings::from_context(&ctx)?;
    let now = Utc::now();
    let link = links::Model::find_owned_by_id(&ctx.db, id, auth.user.id).await?;
    let metrics = clicks::Model::analytics_last_30_days(&ctx.db, link.id, now).await?;

    format::json(LinkAnalyticsResponse::from_parts(
        &link,
        metrics,
        &settings.base_url,
        now,
    ))
}

/// Public preview of an available link without recording a click.
///
/// # Errors
/// Returns `404` if the slug does not exist.
#[debug_handler]
pub async fn preview(Path(slug): Path<String>, State(ctx): State<AppContext>) -> Result<Response> {
    let link = links::Model::find_by_slug(&ctx.db, &slug).await?;
    let now = Utc::now();
    let response = format::render().header(header::CACHE_CONTROL, "no-store");
    if !link.is_available(now) {
        return response.status(StatusCode::GONE).empty();
    }
    response.json(LinkPreviewResponse::from_model(&link, now))
}

pub fn routes() -> Routes {
    // Axum 0.8 (matchit) requires sibling dynamic segments to share one param name (`{id}`).
    Routes::new()
        .prefix("/api/links")
        .add("/", get(list).post(create))
        .add("/{id}", get(show).patch(update).delete(remove))
        .add("/{id}/analytics", get(analytics))
        .add("/{id}/preview", get(preview))
}
