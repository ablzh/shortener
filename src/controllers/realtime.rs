use std::{convert::Infallible, time::Duration};

use axum::{
    http::{header, HeaderName, HeaderValue},
    response::sse::{Event, KeepAlive, Sse},
};
use loco_rs::prelude::*;

use crate::{models::users, realtime::RealtimeBus};

const KEEP_ALIVE_SECONDS: u64 = 15;

/// Authenticated Server-Sent Events stream for real-time link updates scoped to the caller.
///
/// # Errors
/// Returns `401` if the Bearer JWT is missing/invalid, or an internal error if the event bus
/// was not initialized in `AppContext`.
#[debug_handler]
pub async fn events(
    auth: auth::JWTWithUser<users::Model>,
    State(ctx): State<AppContext>,
) -> Result<Response> {
    let bus = RealtimeBus::from_context(&ctx).or_err("realtime event bus is not initialized")?;
    let mut subscription = bus.subscribe_for_user(auth.user.id);

    let stream = async_stream::stream! {
        // Flush response headers immediately so clients transition to connected without waiting
        // for the first domain event or keep-alive tick.
        yield Ok::<Event, Infallible>(Event::default().comment("connected"));

        while let Some(event) = subscription.next_event().await {
            match event.to_sse_event() {
                Ok(sse_event) => yield Ok(sse_event),
                Err(err) => {
                    tracing::error!(
                        user_id = auth.user.id,
                        event = event.event_name(),
                        error = %err,
                        "failed to serialize realtime SSE event"
                    );
                }
            }
        }
    };

    let mut response = Sse::new(stream)
        .keep_alive(
            KeepAlive::new()
                .interval(Duration::from_secs(KEEP_ALIVE_SECONDS))
                .text("keep-alive"),
        )
        .into_response();

    let headers = response.headers_mut();
    headers.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("no-cache, no-transform"),
    );
    headers.insert(
        HeaderName::from_static("x-accel-buffering"),
        HeaderValue::from_static("no"),
    );

    Ok(response)
}

pub fn routes() -> Routes {
    Routes::new()
        .prefix("/api/realtime")
        .add("/events", get(events))
}
