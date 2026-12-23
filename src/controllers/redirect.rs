use axum::{
    body::Body,
    http::{header, HeaderMap, StatusCode},
};
use chrono::Utc;
use loco_rs::{controller::middleware::remote_ip::RemoteIP, prelude::*};
use qrcode::{render::svg, QrCode};

use crate::{
    data::settings::AppSettings,
    dtos::links::LinkResponse,
    models::links::{self, LinkStatus},
    realtime::{RealtimeBus, RealtimeEvent},
    workers::click_tracker,
};

const UNAVAILABLE_PAGE_HTML: &str = include_str!("../views/link_unavailable.html");

fn render_unavailable_page(
    status: StatusCode,
    title: &str,
    badge: &str,
    heading: &str,
    description: &str,
) -> Result<Response> {
    let html = UNAVAILABLE_PAGE_HTML
        .replace("{{TITLE}}", title)
        .replace("{{BADGE}}", badge)
        .replace("{{HEADING}}", heading)
        .replace("{{DESCRIPTION}}", description);

    format::render()
        .status(status)
        .header(header::CACHE_CONTROL, "no-store")
        .html(&html)
}

/// Redirect a short slug to its destination URL (`302 Found`), or `404` / `410 Gone`.
///
/// # Errors
/// Returns database or response rendering errors.
#[debug_handler]
pub async fn redirect_slug(
    Path(slug): Path<String>,
    remote_ip: RemoteIP,
    headers: HeaderMap,
    State(ctx): State<AppContext>,
) -> Result<Response> {
    let link = match links::Model::find_by_slug(&ctx.db, &slug).await {
        Ok(link) => link,
        Err(ModelError::EntityNotFound) => {
            return render_unavailable_page(
                StatusCode::NOT_FOUND,
                "Link not found — Shortener",
                "404 · Not Found",
                "This link has wandered off",
                "There may have been a link here once, but it's gone now — most likely it was deleted. Nothing left to redirect to, so please enjoy this shocked cat instead.",
            );
        }
        Err(err) => return Err(err.into()),
    };
    let now = Utc::now();

    if !link.is_available(now) {
        if link.status(now) == LinkStatus::Expired {
            if let Some(user_id) = link.user_id {
                if let Ok(settings) = AppSettings::from_context(&ctx) {
                    RealtimeBus::publish_from_context(
                        &ctx,
                        user_id,
                        RealtimeEvent::LinkUpdated(LinkResponse::from_model(
                            &link,
                            &settings.base_url,
                            now,
                        )),
                    );
                }
            }
        }
        return render_unavailable_page(
            StatusCode::GONE,
            "Link no longer active — Shortener",
            "410 · Link Gone",
            "This link is no longer active",
            "This short link used to point somewhere, but it has been paused, expired, or reached its click limit. Here's a shocked cat for your trouble.",
        );
    }

    let client_ip = match remote_ip {
        RemoteIP::Forwarded(ip) | RemoteIP::Socket(ip) => Some(ip.to_string()),
        RemoteIP::None => None,
    };
    let user_agent = headers
        .get(header::USER_AGENT)
        .and_then(|v| v.to_str().ok());
    let referer = headers.get(header::REFERER).and_then(|v| v.to_str().ok());

    if let Err(err) = click_tracker::track(
        &ctx,
        &link,
        client_ip.as_deref(),
        user_agent,
        referer,
        now.date_naive(),
    )
    .await
    {
        tracing::error!(
            link_id = link.id,
            error = %err,
            "failed to enqueue click tracker job"
        );
    }

    format::render()
        .status(StatusCode::FOUND)
        .header(header::LOCATION, &link.original_url)
        .header(header::REFERRER_POLICY, "no-referrer")
        .header(header::CACHE_CONTROL, "no-store")
        .empty()
}

/// Generate a dynamic SVG QR code encoding `{base_url}/s/{slug}`, or `404` / `410 Gone`.
///
/// # Errors
/// Returns `404` if missing, or an error if settings/QR encoding fail.
#[debug_handler]
pub async fn qr_svg(Path(slug): Path<String>, State(ctx): State<AppContext>) -> Result<Response> {
    let link = links::Model::find_by_slug(&ctx.db, &slug).await?;

    if !link.is_available(Utc::now()) {
        return format::render()
            .status(StatusCode::GONE)
            .header(header::CACHE_CONTROL, "no-store")
            .text("This short link is no longer active.");
    }

    let settings = AppSettings::from_context(&ctx)?;
    let short_url = format!("{}/s/{}", settings.base_url, link.slug);
    let code = QrCode::new(short_url.as_bytes()).or_err("failed to encode QR code")?;
    let svg_markup = code
        .render::<svg::Color<'_>>()
        .min_dimensions(240, 240)
        .dark_color(svg::Color("#0f172a"))
        .light_color(svg::Color("#ffffff"))
        .build();

    Ok(format::render()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "image/svg+xml; charset=utf-8")
        .header("x-content-type-options", "nosniff")
        .header(header::CACHE_CONTROL, "no-store")
        .response()
        .body(Body::from(svg_markup))?)
}

pub fn routes() -> Routes {
    Routes::new()
        .add("/s/{slug}", get(redirect_slug))
        .add("/qr/{slug}", get(qr_svg))
}
