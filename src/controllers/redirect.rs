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

/// Redirect a short slug to its destination URL (`302 Found`), or `404` / `410 Gone`.
///
/// # Errors
/// Returns `404` when the slug does not exist, or database/response errors.
#[debug_handler]
pub async fn redirect_slug(
    Path(slug): Path<String>,
    remote_ip: RemoteIP,
    headers: HeaderMap,
    State(ctx): State<AppContext>,
) -> Result<Response> {
    let link = links::Model::find_by_slug(&ctx.db, &slug).await?;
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
        return format::render()
            .status(StatusCode::GONE)
            .header(header::CACHE_CONTROL, "no-store")
            .text("This short link is no longer active.");
    }

    let client_ip = match remote_ip {
        RemoteIP::Forwarded(ip) | RemoteIP::Socket(ip) => Some(ip.to_string()),
        RemoteIP::None => None,
    };
    let user_agent = headers
        .get(header::USER_AGENT)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    let referer = headers
        .get(header::REFERER)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);

    if let Err(err) = click_tracker::Worker::perform_later(
        &ctx,
        click_tracker::WorkerArgs {
            link_id: link.id,
            client_ip,
            user_agent,
            referer,
            clicked_at: now,
        },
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
