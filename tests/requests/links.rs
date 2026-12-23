use axum::http::{HeaderName, HeaderValue};
use chrono::{Duration, Utc};
use loco_rs::{app::AppContext, testing::prelude::*, TestServer};
use sea_orm::EntityTrait;
use serial_test::serial;
use shortener::{
    app::App,
    dtos::{
        common::Page,
        links::{LinkPreviewResponse, LinkResponse},
    },
    models::{
        _entities::clicks,
        links::{self, LinkStatus},
    },
    views::auth::LoginResponse,
};

use super::prepare_data;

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
async fn guest_link_creation_and_restrictions() {
    request::<App, _, _>(|request, ctx| async move {
        for payload in [
            serde_json::json!({"original_url": "https://example.com/docs"}),
            serde_json::json!({
                "original_url": "https://example.com/docs",
                "accepted_terms_version": "outdated"
            }),
        ] {
            let rejected = request.post("/api/links").json(&payload).await;
            assert_eq!(rejected.status_code(), 400);
        }
        assert!(links::Entity::find().all(&ctx.db).await.unwrap().is_empty());

        let res = request
            .post("/api/links")
            .json(&serde_json::json!({
                "accepted_terms_version": shortener::controllers::TERMS_VERSION,
                "original_url": "https://example.com/docs"
            }))
            .await;
        assert_eq!(res.status_code(), 201);
        let created: LinkResponse = serde_json::from_str(&res.text()).unwrap();
        assert_eq!(created.slug.len(), 6);
        assert_eq!(created.slug, created.slug.to_ascii_lowercase());
        assert_eq!(
            created.short_url,
            format!("http://localhost:5150/s/{}", created.slug)
        );
        assert_eq!(
            created.qr_url,
            format!("http://localhost:5150/qr/{}", created.slug)
        );
        assert_eq!(created.status, LinkStatus::Active);
        let saved = links::Model::find_by_slug(&ctx.db, &created.slug)
            .await
            .unwrap();
        assert_eq!(saved.terms_version.as_deref(), Some(shortener::controllers::TERMS_VERSION));

        // Guest cannot set custom_slug, title, max_clicks, or expires_at
        for payload in [
            serde_json::json!({ "original_url": "https://example.com", "custom_slug": "my-slug" }),
            serde_json::json!({ "original_url": "https://example.com", "title": "Docs" }),
            serde_json::json!({ "original_url": "https://example.com", "max_clicks": 5 }),
            serde_json::json!({ "original_url": "https://example.com", "expires_at": (Utc::now() + Duration::days(1)).to_rfc3339() }),
        ] {
            let rejected = request.post("/api/links").json(&payload).await;
            assert_eq!(rejected.status_code(), 400);
        }

        // Invalid/expired Bearer token returns 401 instead of silently downgrading to guest
        let bad_auth = request
            .post("/api/links")
            .add_header(
                HeaderName::from_static("authorization"),
                HeaderValue::from_static("Bearer invalid.jwt.token"),
            )
            .json(&serde_json::json!({
                "original_url": "https://example.com/should-not-downgrade"
            }))
            .await;
        assert_eq!(bad_auth.status_code(), 401);
    })
    .await;
}

#[tokio::test]
#[serial]
async fn authenticated_custom_slugs_conflicts_and_url_validation() {
    request::<App, _, _>(|request, ctx| async move {
        let user = prepare_data::init_user_login(&request, &ctx).await;
        let (auth_key, auth_val) = prepare_data::auth_header(&user.token);

        // Case-insensitive custom slug creation
        let expires = (Utc::now() + Duration::days(7)).to_rfc3339();
        let res = request
            .post("/api/links")
            .add_header(auth_key.clone(), auth_val.clone())
            .json(&serde_json::json!({
                "original_url": "https://rust-lang.org/",
                "custom_slug": "My_Rust-Link",
                "title": "Rust Homepage",
                "max_clicks": 100,
                "expires_at": expires
            }))
            .await;
        assert_eq!(res.status_code(), 201);
        let created: LinkResponse = serde_json::from_str(&res.text()).unwrap();
        assert_eq!(created.slug, "my_rust-link");
        assert_eq!(created.title.as_deref(), Some("Rust Homepage"));
        assert_eq!(created.max_clicks, Some(100));

        // Case-insensitive duplicate returns 409 Conflict
        let dup = request
            .post("/api/links")
            .add_header(auth_key.clone(), auth_val.clone())
            .json(&serde_json::json!({
                "original_url": "https://example.com/other",
                "custom_slug": "MY_RUST-LINK"
            }))
            .await;
        assert_eq!(dup.status_code(), 409);

        // Reserved slugs return 409 Conflict (case-insensitive)
        for reserved in ["api", "DASHBOARD", "qr", "s", "health", "preview"] {
            let res = request
                .post("/api/links")
                .add_header(auth_key.clone(), auth_val.clone())
                .json(&serde_json::json!({
                    "original_url": "https://example.com",
                    "custom_slug": reserved
                }))
                .await;
            assert_eq!(
                res.status_code(),
                409,
                "reserved slug '{reserved}' should return 409"
            );
        }

        // Disallowed URL schemes and self-loop URLs return 400
        for bad_url in [
            "javascript:alert(1)",
            "ftp://example.com/file",
            "not-a-url",
            "http://localhost:5150/s/my_rust-link",
            "https://LOCALHOST/dashboard",
        ] {
            let res = request
                .post("/api/links")
                .add_header(auth_key.clone(), auth_val.clone())
                .json(&serde_json::json!({ "original_url": bad_url }))
                .await;
            assert_eq!(
                res.status_code(),
                400,
                "bad URL '{bad_url}' should return 400"
            );
        }
    })
    .await;
}

#[tokio::test]
#[serial]
async fn owner_crud_slug_immutability_and_isolation() {
    request::<App, _, _>(|request, ctx| async move {
        let user_a = prepare_data::init_user_login(&request, &ctx).await;
        let (a_key, a_val) = prepare_data::auth_header(&user_a.token);

        let token_b = register_and_login(
            &request,
            &ctx,
            "user_b@example.com",
            "password123",
            "User B",
        )
        .await;
        let (b_key, b_val) = prepare_data::auth_header(&token_b);

        // User A creates a link
        let create_res = request
            .post("/api/links")
            .add_header(a_key.clone(), a_val.clone())
            .json(&serde_json::json!({
                "original_url": "https://example.com/v1",
                "custom_slug": "immutable-slug",
                "title": "Initial Title"
            }))
            .await;
        assert_eq!(create_res.status_code(), 201);
        let link: LinkResponse = serde_json::from_str(&create_res.text()).unwrap();

        // User A updates destination, clears title, and tries to mutate slug (must be ignored)
        let patch_res = request
            .patch(&format!("/api/links/{}", link.id))
            .add_header(a_key.clone(), a_val.clone())
            .json(&serde_json::json!({
                "slug": "hacked-slug",
                "original_url": "https://example.com/v2",
                "title": null,
                "is_active": false
            }))
            .await;
        assert_eq!(patch_res.status_code(), 200);
        let updated: LinkResponse = serde_json::from_str(&patch_res.text()).unwrap();
        assert_eq!(updated.slug, "immutable-slug");
        assert_eq!(updated.original_url, "https://example.com/v2");
        assert_eq!(updated.title, None);
        assert!(!updated.is_active);
        assert_eq!(updated.status, LinkStatus::Paused);

        // User B cannot see, view, edit, analyze, or delete User A's link
        let b_list = request
            .get("/api/links")
            .add_header(b_key.clone(), b_val.clone())
            .await;
        assert_eq!(b_list.status_code(), 200);
        let b_page: Page<LinkResponse> = serde_json::from_str(&b_list.text()).unwrap();
        assert_eq!(b_page.total_items, 0);

        assert_eq!(
            request
                .get(&format!("/api/links/{}", link.id))
                .add_header(b_key.clone(), b_val.clone())
                .await
                .status_code(),
            404
        );
        assert_eq!(
            request
                .patch(&format!("/api/links/{}", link.id))
                .add_header(b_key.clone(), b_val.clone())
                .json(&serde_json::json!({ "is_active": true }))
                .await
                .status_code(),
            404
        );
        assert_eq!(
            request
                .get(&format!("/api/links/{}/analytics", link.id))
                .add_header(b_key.clone(), b_val.clone())
                .await
                .status_code(),
            404
        );
        assert_eq!(
            request
                .delete(&format!("/api/links/{}", link.id))
                .add_header(b_key, b_val)
                .await
                .status_code(),
            404
        );

        // User A can list and delete own link
        let a_list = request
            .get("/api/links?search=immutable")
            .add_header(a_key.clone(), a_val.clone())
            .await;
        assert_eq!(a_list.status_code(), 200);
        let a_page: Page<LinkResponse> = serde_json::from_str(&a_list.text()).unwrap();
        assert_eq!(a_page.total_items, 1);

        let del = request
            .delete(&format!("/api/links/{}", link.id))
            .add_header(a_key, a_val)
            .await;
        assert_eq!(del.status_code(), 204);
    })
    .await;
}

#[tokio::test]
#[serial]
async fn a_blocked_code_cannot_be_reactivated_or_reclaimed() {
    request::<App, _, _>(|request, ctx| async move {
        let user = prepare_data::init_user_login(&request, &ctx).await;
        let (key, val) = prepare_data::auth_header(&user.token);
        let payload = serde_json::json!({
            "original_url": "https://example.com",
            "custom_slug": "blocked-code",
        });
        let link = request
            .post("/api/links")
            .add_header(key.clone(), val.clone())
            .json(&payload)
            .await
            .json::<LinkResponse>();
        shortener::models::blocked_slugs::Model::set_blocked(&ctx.db, "BLOCKED-code", true)
            .await
            .unwrap();
        let path = format!("/api/links/{}", link.id);
        let patch = request
            .patch(&path)
            .add_header(key.clone(), val.clone())
            .json(&serde_json::json!({"is_active": true}))
            .await;
        assert_eq!(patch.status_code(), 404);
        let delete = request
            .delete(&path)
            .add_header(key.clone(), val.clone())
            .await;
        assert_eq!(delete.status_code(), 204);
        let recreate = request
            .post("/api/links")
            .add_header(key, val)
            .json(&payload)
            .await;
        assert_eq!(recreate.status_code(), 409);
    })
    .await;
}

#[tokio::test]
#[serial]
async fn deleting_an_account_removes_only_its_links_and_analytics() {
    request::<App, _, _>(|request, ctx| async move {
        let owner = prepare_data::init_user_login(&request, &ctx).await;
        let other =
            register_and_login(&request, &ctx, "other@example.com", "password123", "Other").await;
        for (slug, token) in [("remove-me", &owner.token), ("keep-me", &other)] {
            let (key, val) = prepare_data::auth_header(token);
            let response = request
                .post("/api/links")
                .add_header(key, val)
                .json(&serde_json::json!({
                    "original_url": "https://example.com",
                    "custom_slug": slug
                }))
                .await;
            assert_eq!(response.status_code(), 201);
        }
        let guest = request
            .post("/api/links")
            .json(&serde_json::json!({
                "accepted_terms_version": shortener::controllers::TERMS_VERSION,
                "original_url": "https://example.com/guest"
            }))
            .await
            .json::<LinkResponse>();
        assert_eq!(request.get("/s/remove-me").await.status_code(), 302);
        assert!(!clicks::Entity::find()
            .all(&ctx.db)
            .await
            .unwrap()
            .is_empty());

        let vars = loco_rs::task::Vars::from_cli_args(vec![
            ("pid".into(), owner.user.pid.to_string()),
            ("force".into(), "true".into()),
        ]);
        loco_rs::boot::run_task::<App>(&ctx, Some(&"user:delete".to_owned()), &vars)
            .await
            .unwrap();

        for path in [
            "/s/remove-me",
            "/qr/remove-me",
            "/api/links/remove-me/preview",
        ] {
            assert_eq!(request.get(path).await.status_code(), 404);
        }
        assert!(clicks::Entity::find()
            .all(&ctx.db)
            .await
            .unwrap()
            .is_empty());
        assert_eq!(request.get("/s/keep-me").await.status_code(), 302);
        assert_eq!(
            request
                .get(&format!("/s/{}", guest.slug))
                .await
                .status_code(),
            302
        );
    })
    .await;
}

#[tokio::test]
#[serial]
async fn safe_preview_does_not_increment_clicks() {
    request::<App, _, _>(|request, ctx| async move {
        let create_res = request
            .post("/api/links")
            .json(&serde_json::json!({
                "accepted_terms_version": shortener::controllers::TERMS_VERSION,
                "original_url": "https://example.com/safe-target"
            }))
            .await;
        assert_eq!(create_res.status_code(), 201);
        let created: LinkResponse = serde_json::from_str(&create_res.text()).unwrap();

        let preview_res = request
            .get(&format!(
                "/api/links/{}/preview",
                created.slug.to_ascii_uppercase()
            ))
            .await;
        assert_eq!(preview_res.status_code(), 200);
        assert_eq!(preview_res.headers()["cache-control"], "no-store");
        let preview: LinkPreviewResponse = serde_json::from_str(&preview_res.text()).unwrap();
        assert_eq!(preview.original_url, "https://example.com/safe-target");
        assert!(preview.is_available);
        assert_eq!(preview.status, LinkStatus::Active);

        let recorded_clicks = clicks::Entity::find().all(&ctx.db).await.unwrap();
        assert!(recorded_clicks.is_empty());

        let missing = request.get("/api/links/nonexistent-slug/preview").await;
        assert_eq!(missing.status_code(), 404);
    })
    .await;
}
