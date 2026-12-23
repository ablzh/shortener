use axum::http::{header, HeaderName, HeaderValue};
use chrono::{Duration, Utc};
use loco_rs::testing::prelude::*;
use sea_orm::{ColumnTrait, EntityTrait, QueryFilter};
use serial_test::serial;
use shortener::{
    app::App,
    dtos::links::{LinkAnalyticsResponse, LinkResponse},
    models::_entities::{clicks, link_visitors, links},
};

use super::prepare_data;

const CHROME_DESKTOP_UA: &str =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const SAFARI_IPHONE_UA: &str =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

#[tokio::test]
#[serial]
async fn redirect_302_tracks_clicks_and_analytics_with_salted_ip_hash() {
    request::<App, _, _>(|request, ctx| async move {
        let user = prepare_data::init_user_login(&request, &ctx).await;
        let (auth_key, auth_val) = prepare_data::auth_header(&user.token);

        let create_res = request
            .post("/api/links")
            .add_header(auth_key.clone(), auth_val.clone())
            .json(&serde_json::json!({
                "original_url": "https://example.com/launch",
                "custom_slug": "launch-2026"
            }))
            .await;
        assert_eq!(create_res.status_code(), 201);
        let link: LinkResponse = serde_json::from_str(&create_res.text()).unwrap();

        // Click 1: Desktop Chrome from 203.0.113.10 via HN (mixed-case slug works)
        let r1 = request
            .get("/s/LAUNCH-2026")
            .add_header(
                header::USER_AGENT,
                HeaderValue::from_static(CHROME_DESKTOP_UA),
            )
            .add_header(
                header::REFERER,
                HeaderValue::from_static("https://news.ycombinator.com/item?id=42"),
            )
            .add_header(
                HeaderName::from_static("x-forwarded-for"),
                HeaderValue::from_static("203.0.113.10"),
            )
            .await;
        assert_eq!(r1.status_code(), 302);
        assert_eq!(r1.headers()[header::REFERRER_POLICY], "no-referrer");
        assert_eq!(
            r1.headers()
                .get(header::LOCATION)
                .and_then(|v| v.to_str().ok()),
            Some("https://example.com/launch")
        );
        assert_eq!(
            r1.headers()
                .get(header::CACHE_CONTROL)
                .and_then(|v| v.to_str().ok()),
            Some("no-store")
        );

        // Click 2: Same visitor IP (unique visitors stays 1)
        let r2 = request
            .get("/s/launch-2026")
            .add_header(
                header::USER_AGENT,
                HeaderValue::from_static(CHROME_DESKTOP_UA),
            )
            .add_header(
                header::REFERER,
                HeaderValue::from_static("https://news.ycombinator.com/"),
            )
            .add_header(
                HeaderName::from_static("x-forwarded-for"),
                HeaderValue::from_static("203.0.113.10"),
            )
            .await;
        assert_eq!(r2.status_code(), 302);

        // Click 3: Second visitor on mobile Safari, Direct referer
        let r3 = request
            .get("/s/launch-2026")
            .add_header(
                header::USER_AGENT,
                HeaderValue::from_static(SAFARI_IPHONE_UA),
            )
            .add_header(
                HeaderName::from_static("x-forwarded-for"),
                HeaderValue::from_static("198.51.100.42"),
            )
            .await;
        assert_eq!(r3.status_code(), 302);

        // The three breakdowns are independent of the visitor table.
        let stored_clicks = clicks::Entity::find()
            .filter(clicks::Column::LinkId.eq(link.id))
            .all(&ctx.db)
            .await
            .unwrap();
        assert_eq!(stored_clicks.len(), 6);
        assert!(stored_clicks
            .iter()
            .all(|row| !row.label.contains("item") && !row.label.contains("Mozilla")));
        let visitors = link_visitors::Entity::find().all(&ctx.db).await.unwrap();
        assert_eq!(visitors.len(), 2);
        for visitor in visitors {
            assert_eq!(visitor.link_id, link.id);
            assert_eq!(visitor.visitor_hash.len(), 64);
            assert!(!visitor.visitor_hash.contains('.'));
        }

        // Verify analytics endpoint
        let analytics_res = request
            .get(&format!("/api/links/{}/analytics", link.id))
            .add_header(auth_key.clone(), auth_val.clone())
            .await;
        assert_eq!(analytics_res.status_code(), 200);
        let analytics: LinkAnalyticsResponse = serde_json::from_str(&analytics_res.text()).unwrap();
        assert_eq!(analytics.total_clicks, 3);
        assert_eq!(analytics.unique_visitors, 2);
        assert_eq!(analytics.link.clicks_count, 3);
        assert_eq!(analytics.daily_clicks.len(), 30);
        assert_eq!(analytics.daily_clicks.last().map(|p| p.clicks), Some(3));
        assert_eq!(analytics.top_referers[0].label, "news.ycombinator.com");
        assert_eq!(analytics.top_referers[0].clicks, 2);
        assert_eq!(analytics.top_referers[1].label, "Direct");
        assert_eq!(analytics.top_referers[1].clicks, 1);
        assert_eq!(analytics.devices[0].label, "desktop");
        assert_eq!(analytics.devices[0].clicks, 2);
        assert_eq!(analytics.browsers[0].label, "Chrome");
        assert_eq!(analytics.browsers[0].clicks, 2);

        // Deleting the link cascades to clicks
        let del = request
            .delete(&format!("/api/links/{}", link.id))
            .add_header(auth_key, auth_val)
            .await;
        assert_eq!(del.status_code(), 204);
        let after_delete = request.get("/s/launch-2026").await;
        assert_eq!(after_delete.status_code(), 404);
        assert_eq!(after_delete.headers()[header::CACHE_CONTROL], "no-store");
        let after_delete_body = after_delete.text();
        assert!(after_delete_body.contains("This link has wandered off"));
        assert!(after_delete_body.contains("/shocked-cat.webp"));
        assert!(!after_delete_body.contains("launch-2026"));
        let remaining = clicks::Entity::find()
            .filter(clicks::Column::LinkId.eq(link.id))
            .all(&ctx.db)
            .await
            .unwrap();
        assert!(remaining.is_empty());
        assert!(link_visitors::Entity::find()
            .all(&ctx.db)
            .await
            .unwrap()
            .is_empty());
    })
    .await;
}

#[tokio::test]
#[serial]
async fn bot_user_agents_redirect_without_counting_clicks() {
    request::<App, _, _>(|request, ctx| async move {
        let create_res = request
            .post("/api/links")
            .json(&serde_json::json!({
                "accepted_terms_version": shortener::controllers::TERMS_VERSION,
                "original_url": "https://example.com/bot-test"
            }))
            .await;
        assert_eq!(create_res.status_code(), 201);
        let link: LinkResponse = serde_json::from_str(&create_res.text()).unwrap();

        for bot_ua in [
            "TelegramBot (like TwitterBot)",
            "Slackbot-LinkExpanding 1.0",
            "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
            "WhatsApp/2.23.20.0",
            "Twitterbot/1.0",
            "facebookexternalhit/1.1",
            "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
            "Mozilla/5.0 (compatible; bingbot/2.0)",
            "curl/8.7.1",
            "Wget/1.21.4",
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/120.0.0.0",
        ] {
            let res = request
                .get(&format!("/s/{}", link.slug))
                .add_header(header::USER_AGENT, HeaderValue::from_str(bot_ua).unwrap())
                .await;
            assert_eq!(
                res.status_code(),
                302,
                "bot '{bot_ua}' should still be redirected"
            );
        }

        let stored_clicks = clicks::Entity::find()
            .filter(clicks::Column::LinkId.eq(link.id))
            .all(&ctx.db)
            .await
            .unwrap();
        assert!(stored_clicks.is_empty());
        let refreshed = links::Entity::find_by_id(link.id)
            .one(&ctx.db)
            .await
            .unwrap()
            .unwrap();
        assert_eq!(refreshed.clicks_count, 0);
    })
    .await;
}

#[tokio::test]
#[serial]
async fn unavailable_links_hide_their_destination_on_all_public_routes() {
    request::<App, _, _>(|request, ctx| async move {
        let user = prepare_data::init_user_login(&request, &ctx).await;
        let (auth_key, auth_val) = prepare_data::auth_header(&user.token);

        // 1. Expired link -> 410 on /s and /qr
        let expired_res = request
            .post("/api/links")
            .add_header(auth_key.clone(), auth_val.clone())
            .json(&serde_json::json!({
                "original_url": "https://example.com/expired",
                "custom_slug": "expired-link",
                "expires_at": (Utc::now() - Duration::minutes(5)).to_rfc3339()
            }))
            .await;
        assert_eq!(expired_res.status_code(), 201);
        assert_eq!(request.get("/s/expired-link").await.status_code(), 410);
        assert_eq!(request.get("/qr/expired-link").await.status_code(), 410);

        // 2. max_clicks = 1 -> first click 302, second click & subsequent QR 410
        let limited_res = request
            .post("/api/links")
            .add_header(auth_key.clone(), auth_val.clone())
            .json(&serde_json::json!({
                "original_url": "https://example.com/once",
                "custom_slug": "one-shot",
                "max_clicks": 1
            }))
            .await;
        assert_eq!(limited_res.status_code(), 201);
        assert_eq!(request.get("/qr/one-shot").await.status_code(), 200);
        assert_eq!(
            request
                .get("/s/one-shot")
                .add_header(
                    header::USER_AGENT,
                    HeaderValue::from_static(CHROME_DESKTOP_UA)
                )
                .await
                .status_code(),
            302
        );
        assert_eq!(request.get("/s/one-shot").await.status_code(), 410);
        assert_eq!(request.get("/qr/one-shot").await.status_code(), 410);

        // 3. Paused link -> 410 on /s and /qr
        let paused_res = request
            .post("/api/links")
            .add_header(auth_key.clone(), auth_val.clone())
            .json(&serde_json::json!({
                "original_url": "https://example.com/paused?secret=private",
                "title": "Secret title",
                "custom_slug": "paused-link"
            }))
            .await;
        assert_eq!(paused_res.status_code(), 201);
        let paused: LinkResponse = serde_json::from_str(&paused_res.text()).unwrap();
        let patch = request
            .patch(&format!("/api/links/{}", paused.id))
            .add_header(auth_key, auth_val)
            .json(&serde_json::json!({ "is_active": false }))
            .await;
        assert_eq!(patch.status_code(), 200);
        let paused_redirect = request.get("/s/paused-link").await;
        assert_eq!(paused_redirect.status_code(), 410);
        assert_eq!(paused_redirect.headers()[header::CACHE_CONTROL], "no-store");
        assert!(paused_redirect
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .is_some_and(|ct| ct.starts_with("text/html")));
        let paused_body = paused_redirect.text();
        assert!(paused_body.contains("This link is no longer active"));
        assert!(paused_body.contains("/shocked-cat.webp"));
        assert!(!paused_body.contains("secret=private"));
        assert!(!paused_body.contains("Secret title"));
        assert_eq!(request.get("/qr/paused-link").await.status_code(), 410);

        for slug in ["expired-link", "one-shot", "PAUSED-LINK"] {
            let preview = request.get(&format!("/api/links/{slug}/preview")).await;
            assert_eq!(preview.status_code(), 410);
            assert_eq!(preview.headers()[header::CACHE_CONTROL], "no-store");
            assert!(preview.text().is_empty());
        }
    })
    .await;
}

#[tokio::test]
#[serial]
async fn qr_svg_and_missing_slug_404_not_spa_html() {
    request::<App, _, _>(|request, _ctx| async move {
        let create_res = request
            .post("/api/links")
            .json(&serde_json::json!({
                "accepted_terms_version": shortener::controllers::TERMS_VERSION,
                "original_url": "https://example.com/qr-target"
            }))
            .await;
        assert_eq!(create_res.status_code(), 201);
        let link: LinkResponse = serde_json::from_str(&create_res.text()).unwrap();

        let qr_res = request.get(&format!("/qr/{}", link.slug)).await;
        assert_eq!(qr_res.status_code(), 200);
        let content_type = qr_res
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        assert!(
            content_type.starts_with("image/svg+xml"),
            "unexpected content-type: {content_type}"
        );
        assert_eq!(
            qr_res
                .headers()
                .get("x-content-type-options")
                .and_then(|v| v.to_str().ok()),
            Some("nosniff")
        );
        assert_eq!(
            qr_res
                .headers()
                .get(header::CACHE_CONTROL)
                .and_then(|v| v.to_str().ok()),
            Some("no-store")
        );
        let body = qr_res.text();
        assert!(body.contains("<svg"));
        assert!(body.contains("</svg>"));

        // Missing slugs return the custom HTML 404 page (never SPA index.html)
        let missing_redirect = request.get("/s/does-not-exist").await;
        assert_eq!(missing_redirect.status_code(), 404);
        assert_eq!(
            missing_redirect.headers()[header::CACHE_CONTROL],
            "no-store"
        );
        assert!(missing_redirect
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .is_some_and(|ct| ct.starts_with("text/html")));
        let missing_body = missing_redirect.text();
        assert!(missing_body.contains("This link has wandered off"));
        assert!(missing_body.contains("/shocked-cat.webp"));
        assert!(missing_body.contains("/shocked-cat-static.webp"));
        assert!(!missing_body.contains("<div id=\"root\">"));
        assert!(!missing_body.contains("does-not-exist"));

        // Static cat assets are served cleanly from frontend/dist
        assert_eq!(request.get("/shocked-cat.webp").await.status_code(), 200);
        assert_eq!(
            request.get("/shocked-cat-static.webp").await.status_code(),
            200
        );

        let missing_qr = request.get("/qr/does-not-exist").await;
        assert_eq!(missing_qr.status_code(), 404);
        assert!(!missing_qr
            .text()
            .to_ascii_lowercase()
            .contains("<!doctype html>"));
    })
    .await;
}
