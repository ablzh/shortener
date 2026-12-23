use axum::http::{header, HeaderValue};
use loco_rs::{app::AppContext, testing::prelude::*, TestServer};
use serial_test::serial;
use shortener::{
    app::App,
    dtos::links::LinkResponse,
    models::links::LinkStatus,
    realtime::{RealtimeBus, RealtimeEvent},
    views::auth::LoginResponse,
};

use super::prepare_data;

const CHROME_DESKTOP_UA: &str =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

async fn register_and_login(
    request: &TestServer,
    ctx: &AppContext,
    email: &str,
    password: &str,
    name: &str,
) -> String {
    let reg = request
        .post("/api/auth/register")
        .json(&serde_json::json!({
            "accepted_terms_version": shortener::controllers::TERMS_VERSION,
            "name": name,
            "email": email,
            "password": password,
        }))
        .await;
    assert_eq!(reg.status_code(), 200);

    let otp = prepare_data::extract_latest_otp(ctx);
    let verify = request
        .post("/api/auth/verify")
        .json(&serde_json::json!({
            "email": email,
            "code": otp,
        }))
        .await;
    assert_eq!(verify.status_code(), 200);
    let body: LoginResponse = serde_json::from_str(&verify.text()).unwrap();
    body.token
}

#[tokio::test]
#[serial]
async fn sse_endpoint_requires_valid_bearer_jwt() {
    request::<App, _, _>(|request, _ctx| async move {
        let unauth = request.get("/api/realtime/events").await;
        assert_eq!(unauth.status_code(), 401);

        let invalid = request
            .get("/api/realtime/events")
            .add_header(
                header::AUTHORIZATION,
                HeaderValue::from_static("Bearer invalid.jwt.token"),
            )
            .await;
        assert_eq!(invalid.status_code(), 401);
    })
    .await;
}

#[tokio::test]
#[serial]
async fn sse_endpoint_streams_headers_and_user_scoped_events() {
    request::<App, _, _>(|request, ctx| async move {
        let user = prepare_data::init_user_login(&request, &ctx).await;
        let (auth_key, auth_val) = prepare_data::auth_header(&user.token);

        let bus = RealtimeBus::from_context(&ctx).expect("realtime bus installed in after_context");
        let bus_for_shutdown = bus.clone();
        // Shut down the stream shortly after headers + initial comment flush so the test finishes.
        tokio::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
            bus_for_shutdown.shutdown();
        });

        let res = request
            .get("/api/realtime/events")
            .add_header(auth_key, auth_val)
            .await;

        assert_eq!(res.status_code(), 200);
        let content_type = res
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        assert!(
            content_type.starts_with("text/event-stream"),
            "unexpected content-type: {content_type}"
        );
        assert_eq!(
            res.headers()
                .get(header::CACHE_CONTROL)
                .and_then(|v| v.to_str().ok()),
            Some("no-cache, no-transform")
        );
        assert_eq!(
            res.headers()
                .get("x-accel-buffering")
                .and_then(|v| v.to_str().ok()),
            Some("no")
        );
        assert!(res.text().contains(": connected"));
    })
    .await;
}

#[tokio::test]
#[serial]
async fn mutations_and_clicks_emit_strictly_user_scoped_events() {
    request::<App, _, _>(|request, ctx| async move {
        let user_a = prepare_data::init_user_login(&request, &ctx).await;
        let (a_key, a_val) = prepare_data::auth_header(&user_a.token);

        let token_b = register_and_login(
            &request,
            &ctx,
            "sse_user_b@example.com",
            "password123",
            "User B",
        )
        .await;
        let (b_key, b_val) = prepare_data::auth_header(&token_b);

        let bus = RealtimeBus::from_context(&ctx).expect("realtime bus initialized");
        let mut sub_a = bus.subscribe_for_user(user_a.user.id);

        // User B creates, updates, clicks, and deletes a link — User A must NOT see any of it.
        let b_create = request
            .post("/api/links")
            .add_header(b_key.clone(), b_val.clone())
            .json(&serde_json::json!({
                "original_url": "https://example.com/user-b",
                "custom_slug": "user-b-slug"
            }))
            .await;
        assert_eq!(b_create.status_code(), 201);
        let b_link: LinkResponse = serde_json::from_str(&b_create.text()).unwrap();

        let _ = request
            .get("/s/user-b-slug")
            .add_header(
                header::USER_AGENT,
                HeaderValue::from_static(CHROME_DESKTOP_UA),
            )
            .await;
        let _ = request
            .patch(&format!("/api/links/{}", b_link.id))
            .add_header(b_key.clone(), b_val.clone())
            .json(&serde_json::json!({ "is_active": false }))
            .await;
        let _ = request
            .delete(&format!("/api/links/{}", b_link.id))
            .add_header(b_key, b_val)
            .await;

        // User A creates a link with max_clicks = 2
        let a_create = request
            .post("/api/links")
            .add_header(a_key.clone(), a_val.clone())
            .json(&serde_json::json!({
                "original_url": "https://example.com/user-a",
                "custom_slug": "user-a-live",
                "max_clicks": 2
            }))
            .await;
        assert_eq!(a_create.status_code(), 201);
        let a_link: LinkResponse = serde_json::from_str(&a_create.text()).unwrap();

        // First event received by User A must be User A's own link.created (nothing from User B!)
        let ev1 = sub_a.next_event().await.expect("link.created");
        match ev1 {
            RealtimeEvent::LinkCreated(link) => {
                assert_eq!(link.id, a_link.id);
                assert_eq!(link.slug, "user-a-live");
            }
            other => panic!("expected link.created for user A, got {other:?}"),
        }

        // Click 1 -> link.clicked with authoritative clicks = 1, status = Active
        let r1 = request
            .get("/s/user-a-live")
            .add_header(
                header::USER_AGENT,
                HeaderValue::from_static(CHROME_DESKTOP_UA),
            )
            .await;
        assert_eq!(r1.status_code(), 302);
        let ev2 = sub_a.next_event().await.expect("link.clicked #1");
        match ev2 {
            RealtimeEvent::LinkClicked(clicked) => {
                assert_eq!(clicked.link_id, a_link.id);
                assert_eq!(clicked.clicks, 1);
                assert_eq!(clicked.status, LinkStatus::Active);
            }
            other => panic!("expected link.clicked #1, got {other:?}"),
        }

        // Click 2 -> hits max_clicks = 2 -> link.clicked with clicks = 2, status = LimitReached
        let r2 = request
            .get("/s/user-a-live")
            .add_header(
                header::USER_AGENT,
                HeaderValue::from_static(CHROME_DESKTOP_UA),
            )
            .await;
        assert_eq!(r2.status_code(), 302);
        let ev3 = sub_a.next_event().await.expect("link.clicked #2");
        match ev3 {
            RealtimeEvent::LinkClicked(clicked) => {
                assert_eq!(clicked.link_id, a_link.id);
                assert_eq!(clicked.clicks, 2);
                assert_eq!(clicked.status, LinkStatus::LimitReached);
            }
            other => panic!("expected link.clicked #2, got {other:?}"),
        }

        // Pause link -> link.updated with status = Paused
        let patch = request
            .patch(&format!("/api/links/{}", a_link.id))
            .add_header(a_key.clone(), a_val.clone())
            .json(&serde_json::json!({ "is_active": false }))
            .await;
        assert_eq!(patch.status_code(), 200);
        let ev4 = sub_a.next_event().await.expect("link.updated");
        match ev4 {
            RealtimeEvent::LinkUpdated(updated) => {
                assert_eq!(updated.id, a_link.id);
                assert!(!updated.is_active);
                assert_eq!(updated.status, LinkStatus::Paused);
            }
            other => panic!("expected link.updated, got {other:?}"),
        }

        // Delete link -> link.deleted
        let del = request
            .delete(&format!("/api/links/{}", a_link.id))
            .add_header(a_key, a_val)
            .await;
        assert_eq!(del.status_code(), 204);
        let ev5 = sub_a.next_event().await.expect("link.deleted");
        match ev5 {
            RealtimeEvent::LinkDeleted(deleted) => {
                assert_eq!(deleted.link_id, a_link.id);
            }
            other => panic!("expected link.deleted, got {other:?}"),
        }
    })
    .await;
}
