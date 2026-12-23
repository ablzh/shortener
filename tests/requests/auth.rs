use chrono::{Duration, Utc};
use insta::{assert_debug_snapshot, with_settings};
use loco_rs::testing::prelude::*;
use sea_orm::{ActiveModelTrait, ActiveValue, IntoActiveModel};
use serial_test::serial;
use shortener::{app::App, models::users, views::auth::LoginResponse};

use super::prepare_data;

macro_rules! configure_insta {
    ($($expr:expr),*) => {
        let mut settings = insta::Settings::clone_current();
        settings.set_prepend_module_to_snapshot(false);
        settings.set_snapshot_suffix("auth_request");
        let _guard = settings.bind_to_scope();
    };
}

#[tokio::test]
#[serial]
async fn registration_requires_current_terms_before_creating_an_account() {
    request::<App, _, _>(|request, ctx| async move {
        let email = "unchecked@example.com";
        let missing = serde_json::json!({
            "name": "Guest",
            "email": email,
            "password": "password123",
        });
        let mut outdated = missing.clone();
        outdated["accepted_terms_version"] = "outdated".into();
        for payload in [missing, outdated] {
            let response = request.post("/api/auth/register").json(&payload).await;
            assert_eq!(response.status_code(), 400);
        }
        assert!(users::Model::find_by_email(&ctx.db, email).await.is_err());
        assert_eq!(ctx.mailer.unwrap().deliveries().count, 0);
    })
    .await;
}

#[tokio::test]
#[serial]
async fn can_register_and_sends_hashed_otp() {
    configure_insta!();

    request::<App, _, _>(|request, ctx| async move {
        let email = "test@loco.com";
        let payload = serde_json::json!({
            "accepted_terms_version": shortener::controllers::TERMS_VERSION,
            "name": "Private Recipient",
            "email": email,
            "password": "12341234"
        });

        let response = request.post("/api/auth/register").json(&payload).await;
        assert_eq!(response.status_code(), 200);

        let saved_user = users::Model::find_by_email(&ctx.db, email)
            .await
            .expect("registration should have persisted a user");
        assert_eq!(
            saved_user.terms_version.as_deref(),
            Some(shortener::controllers::TERMS_VERSION)
        );
        assert!(saved_user.terms_accepted_at.is_some());

        let otp = prepare_data::extract_latest_otp(&ctx);
        assert_eq!(otp.len(), 6);
        assert!(otp.bytes().all(|b| b.is_ascii_digit()));

        let stored_hash = saved_user
            .email_verification_token
            .as_deref()
            .expect("registration should store hashed OTP");
        assert_eq!(stored_hash.len(), 64);
        assert_ne!(stored_hash, otp, "OTP must be stored hashed, never plain");
        assert!(saved_user.email_verified_at.is_none());

        let deliveries = ctx.mailer.unwrap().deliveries();
        assert_eq!(deliveries.count, 1);
        assert!(deliveries.messages[0].contains("noreply@bot.ablzh.dev"));
        let message = &deliveries.messages[0];
        assert!(message.contains("Subject: Confirm your Shortener account"));
        assert!(!message.contains("Private Recipient"));
        assert!(!message.contains("<img"));
    })
    .await;
}

#[tokio::test]
#[serial]
async fn cannot_login_before_email_otp_verification() {
    request::<App, _, _>(|request, _ctx| async move {
        let email = "unverified@loco.com";
        let password = "password123";

        let reg = request
            .post("/api/auth/register")
            .json(&serde_json::json!({
                "accepted_terms_version": shortener::controllers::TERMS_VERSION,
                "name": "unverified",
                "email": email,
                "password": password
            }))
            .await;
        assert_eq!(reg.status_code(), 200);

        // Wrong password still returns 401 (no account status leak)
        let wrong_pass = request
            .post("/api/auth/login")
            .json(&serde_json::json!({
                "email": email,
                "password": "wrong-password"
            }))
            .await;
        assert_eq!(wrong_pass.status_code(), 401);

        // Correct password on unverified account is blocked with 403 email_not_verified
        let blocked = request
            .post("/api/auth/login")
            .json(&serde_json::json!({
                "email": email,
                "password": password
            }))
            .await;
        assert_eq!(blocked.status_code(), 403);
        let body: serde_json::Value = serde_json::from_str(&blocked.text()).unwrap();
        assert_eq!(body["error"], "email_not_verified");
    })
    .await;
}

#[tokio::test]
#[serial]
async fn can_verify_otp_and_login() {
    request::<App, _, _>(|request, ctx| async move {
        let email = "verify@loco.com";
        let password = "password123";

        let reg = request
            .post("/api/auth/register")
            .json(&serde_json::json!({
                "accepted_terms_version": shortener::controllers::TERMS_VERSION,
                "name": "loco",
                "email": email,
                "password": password
            }))
            .await;
        assert_eq!(reg.status_code(), 200);

        let otp = prepare_data::extract_latest_otp(&ctx);
        let verify_res = request
            .post("/api/auth/verify")
            .json(&serde_json::json!({
                "email": "VERIFY@LOCO.COM",
                "code": otp
            }))
            .await;
        assert_eq!(verify_res.status_code(), 200);
        let verified_login: LoginResponse = serde_json::from_str(&verify_res.text()).unwrap();
        assert!(!verified_login.token.is_empty());
        assert!(verified_login.is_verified);

        let user = users::Model::find_by_email(&ctx.db, email).await.unwrap();
        assert!(user.email_verified_at.is_some());
        assert!(user.email_verification_token.is_none());

        // Subsequent normal login succeeds
        let login_res = request
            .post("/api/auth/login")
            .json(&serde_json::json!({
                "email": email,
                "password": password
            }))
            .await;
        assert_eq!(login_res.status_code(), 200);

        // Invalid password still returns 401
        let bad_login = request
            .post("/api/auth/login")
            .json(&serde_json::json!({
                "email": email,
                "password": "invalid-password"
            }))
            .await;
        assert_eq!(bad_login.status_code(), 401);
    })
    .await;
}

#[tokio::test]
#[serial]
async fn otp_enforces_max_attempts_and_expiry() {
    request::<App, _, _>(|request, ctx| async move {
        let email = "attempts@loco.com";
        request
            .post("/api/auth/register")
            .json(&serde_json::json!({
                "accepted_terms_version": shortener::controllers::TERMS_VERSION,
                "name": "loco",
                "email": email,
                "password": "password123"
            }))
            .await;

        let real_otp = prepare_data::extract_latest_otp(&ctx);
        let wrong_otp = if real_otp == "000000" {
            "111111"
        } else {
            "000000"
        };

        // Non-6-digit code rejected immediately without burning attempts
        let malformed = request
            .post("/api/auth/verify")
            .json(&serde_json::json!({ "email": email, "code": "123" }))
            .await;
        assert_eq!(malformed.status_code(), 400);

        // 4 failed attempts return 400 invalid_code
        for _ in 0..4 {
            let res = request
                .post("/api/auth/verify")
                .json(&serde_json::json!({ "email": email, "code": wrong_otp }))
                .await;
            assert_eq!(res.status_code(), 400);
            let body: serde_json::Value = serde_json::from_str(&res.text()).unwrap();
            assert_eq!(body["error"], "invalid_code");
        }

        // 5th failed attempt locks out the code with 429 too_many_attempts
        let fifth = request
            .post("/api/auth/verify")
            .json(&serde_json::json!({ "email": email, "code": wrong_otp }))
            .await;
        assert_eq!(fifth.status_code(), 429);
        let fifth_body: serde_json::Value = serde_json::from_str(&fifth.text()).unwrap();
        assert_eq!(fifth_body["error"], "too_many_attempts");

        // Even the real OTP no longer works after lockout
        let after_lockout = request
            .post("/api/auth/verify")
            .json(&serde_json::json!({ "email": email, "code": real_otp }))
            .await;
        assert_eq!(after_lockout.status_code(), 400);

        // Test expiry: re-register unverified email, backdate sent_at past 15 min TTL
        let rereg = request
            .post("/api/auth/register")
            .json(&serde_json::json!({
                "accepted_terms_version": shortener::controllers::TERMS_VERSION,
                "name": "loco",
                "email": email,
                "password": "newpassword123"
            }))
            .await;
        assert_eq!(rereg.status_code(), 200);
        let fresh_otp = prepare_data::extract_latest_otp(&ctx);

        let user = users::Model::find_by_email(&ctx.db, email).await.unwrap();
        let mut active = user.into_active_model();
        active.email_verification_sent_at =
            ActiveValue::Set(Some((Utc::now() - Duration::minutes(16)).fixed_offset()));
        active.update(&ctx.db).await.unwrap();

        let expired = request
            .post("/api/auth/verify")
            .json(&serde_json::json!({ "email": email, "code": fresh_otp }))
            .await;
        assert_eq!(expired.status_code(), 400);
        let expired_body: serde_json::Value = serde_json::from_str(&expired.text()).unwrap();
        assert_eq!(expired_body["error"], "code_expired");
    })
    .await;
}

#[tokio::test]
#[serial]
async fn reregistering_unverified_email_refreshes_credentials_and_otp() {
    request::<App, _, _>(|request, ctx| async move {
        let email = "retry@loco.com";
        assert_eq!(
            request
                .post("/api/auth/register")
                .json(&serde_json::json!({
                    "accepted_terms_version": shortener::controllers::TERMS_VERSION,
                    "name": "First",
                    "email": email,
                    "password": "first-password"
                }))
                .await
                .status_code(),
            200
        );

        assert_eq!(
            request
                .post("/api/auth/register")
                .json(&serde_json::json!({
                    "accepted_terms_version": shortener::controllers::TERMS_VERSION,
                    "name": "Second",
                    "email": email,
                    "password": "second-password"
                }))
                .await
                .status_code(),
            200
        );

        let otp = prepare_data::extract_latest_otp(&ctx);
        let verify = request
            .post("/api/auth/verify")
            .json(&serde_json::json!({ "email": email, "code": otp }))
            .await;
        assert_eq!(verify.status_code(), 200);

        let login = request
            .post("/api/auth/login")
            .json(&serde_json::json!({
                "email": email,
                "password": "second-password"
            }))
            .await;
        assert_eq!(login.status_code(), 200);
    })
    .await;
}

#[tokio::test]
#[serial]
async fn login_with_un_existing_email() {
    request::<App, _, _>(|request, _ctx| async move {
        let login_response = request
            .post("/api/auth/login")
            .json(&serde_json::json!({
                "email": "un_existing@loco.rs",
                "password":  "123456"
            }))
            .await;

        assert_eq!(
            login_response.status_code(),
            401,
            "Login request should return 401"
        );
        login_response.assert_json(&serde_json::json!({
            "error": "unauthorized",
            "description": "You do not have permission to access this resource"
        }));
    })
    .await;
}

#[tokio::test]
#[serial]
async fn can_reset_password() {
    request::<App, _, _>(|request, ctx| async move {
        let login_data = prepare_data::init_user_login(&request, &ctx).await;

        let forgot_payload = serde_json::json!({
            "email": login_data.user.email,
        });
        let forget_response = request.post("/api/auth/forgot").json(&forgot_payload).await;
        assert_eq!(forget_response.status_code(), 200);

        let user = users::Model::find_by_email(&ctx.db, &login_data.user.email)
            .await
            .expect("Failed to find user by email");
        let reset_token = user.reset_token.clone().expect("reset token should be set");
        assert!(user.reset_sent_at.is_some());

        let deliveries = ctx.mailer.as_ref().unwrap().deliveries();
        assert_eq!(deliveries.count, 2);
        let decoded_body = deliveries.messages[1]
            .replace("=\r\n", "")
            .replace("=\n", "")
            .replace("=3D", "=");
        assert!(
            decoded_body.contains(&format!(
                "http://localhost:5150/reset-password#{reset_token}"
            )),
            "reset email should contain frontend reset-password URL without duplicate port"
        );
        assert!(!decoded_body.contains("?token="));
        assert!(!decoded_body.contains("href="));
        assert!(!decoded_body.contains("<img"));

        // Short password rejected
        let weak_reset = request
            .post("/api/auth/reset")
            .json(&serde_json::json!({
                "token": reset_token,
                "password": "123",
            }))
            .await;
        assert_eq!(weak_reset.status_code(), 400);

        let new_password = "new-password-123";
        let reset_response = request
            .post("/api/auth/reset")
            .json(&serde_json::json!({
                "token": reset_token,
                "password": new_password,
            }))
            .await;
        assert_eq!(reset_response.status_code(), 200);

        let user = users::Model::find_by_email(&ctx.db, &user.email)
            .await
            .unwrap();
        assert!(user.reset_token.is_none());
        assert!(user.reset_sent_at.is_none());

        // Reusing an already consumed reset token returns 400
        let replay = request
            .post("/api/auth/reset")
            .json(&serde_json::json!({
                "token": reset_token,
                "password": "another-password-123",
            }))
            .await;
        assert_eq!(replay.status_code(), 400);

        let login_response = request
            .post("/api/auth/login")
            .json(&serde_json::json!({
                "email": user.email,
                "password": new_password
            }))
            .await;
        assert_eq!(login_response.status_code(), 200);
    })
    .await;
}

#[tokio::test]
#[serial]
async fn can_get_current_user() {
    configure_insta!();

    request::<App, _, _>(|request, ctx| async move {
        let user = prepare_data::init_user_login(&request, &ctx).await;

        let (auth_key, auth_value) = prepare_data::auth_header(&user.token);
        let response = request
            .get("/api/auth/current")
            .add_header(auth_key, auth_value)
            .await;

        assert_eq!(response.status_code(), 200);

        with_settings!({
            filters => cleanup_user_model()
        }, {
            assert_debug_snapshot!((response.status_code(), response.text()));
        });
    })
    .await;
}

#[tokio::test]
#[serial]
async fn can_auth_with_magic_link() {
    configure_insta!();
    request::<App, _, _>(|request, ctx| async move {
        seed::<App>(&ctx).await.unwrap();

        let payload = serde_json::json!({
            "email": "user1@example.com",
        });
        let response = request.post("/api/auth/magic-link").json(&payload).await;
        assert_eq!(response.status_code(), 200);

        let deliveries = ctx.mailer.unwrap().deliveries();
        assert_eq!(deliveries.count, 1);

        let user = users::Model::find_by_email(&ctx.db, "user1@example.com")
            .await
            .expect("User should be found");

        let magic_link_token = user
            .magic_link_token
            .expect("Magic link token should be generated");
        let body = deliveries.messages[0].replace("=\r\n", "");
        assert!(body.contains(&format!("/api/auth/magic-link/{magic_link_token}")));
        assert!(!body.contains("href="));
        assert!(!body.contains("<img"));
        let magic_link_response = request
            .get(&format!("/api/auth/magic-link/{magic_link_token}"))
            .await;
        assert_eq!(magic_link_response.status_code(), 200);

        with_settings!({
            filters => cleanup_user_model()
        }, {
            assert_debug_snapshot!(magic_link_response.text());
        });
    })
    .await;
}

#[tokio::test]
#[serial]
async fn can_reject_invalid_email() {
    request::<App, _, _>(|request, _ctx| async move {
        let invalid_email = "user1@temp-mail.com";
        let payload = serde_json::json!({
            "email": invalid_email,
        });
        let response = request.post("/api/auth/magic-link").json(&payload).await;
        assert_eq!(response.status_code(), 400);
    })
    .await;
}

#[tokio::test]
#[serial]
async fn can_reject_invalid_magic_link_token() {
    request::<App, _, _>(|request, ctx| async move {
        seed::<App>(&ctx).await.unwrap();

        let magic_link_response = request.get("/api/auth/magic-link/invalid-token").await;
        assert_eq!(magic_link_response.status_code(), 401);
    })
    .await;
}

#[tokio::test]
#[serial]
async fn resend_verification_enforces_cooldown_and_skips_verified() {
    request::<App, _, _>(|request, ctx| async move {
        let email = "resend@loco.com";
        let reg = request
            .post("/api/auth/register")
            .json(&serde_json::json!({
                "accepted_terms_version": shortener::controllers::TERMS_VERSION,
                "name": "loco",
                "email": email,
                "password": "password123"
            }))
            .await;
        assert_eq!(reg.status_code(), 200);

        // Immediate resend is blocked by 60s cooldown
        let too_soon = request
            .post("/api/auth/resend-verification-mail")
            .json(&serde_json::json!({ "email": email }))
            .await;
        assert_eq!(too_soon.status_code(), 429);
        let body: serde_json::Value = serde_json::from_str(&too_soon.text()).unwrap();
        assert_eq!(body["error"], "resend_cooldown");

        // After cooldown elapses, resend sends a new OTP
        let user = users::Model::find_by_email(&ctx.db, email).await.unwrap();
        let mut active = user.into_active_model();
        active.email_verification_sent_at =
            ActiveValue::Set(Some((Utc::now() - Duration::seconds(65)).fixed_offset()));
        active.update(&ctx.db).await.unwrap();

        let resend_ok = request
            .post("/api/auth/resend-verification-mail")
            .json(&serde_json::json!({ "email": email }))
            .await;
        assert_eq!(resend_ok.status_code(), 200);
        assert_eq!(ctx.mailer.as_ref().unwrap().deliveries().count, 2);

        // Verify with the newly sent OTP
        let new_otp = prepare_data::extract_latest_otp(&ctx);
        let verify = request
            .post("/api/auth/verify")
            .json(&serde_json::json!({ "email": email, "code": new_otp }))
            .await;
        assert_eq!(verify.status_code(), 200);

        // Resend on already verified user returns 200 without sending another email
        let after_verified = request
            .post("/api/auth/resend-verification-mail")
            .json(&serde_json::json!({ "email": email }))
            .await;
        assert_eq!(after_verified.status_code(), 200);
        assert_eq!(ctx.mailer.as_ref().unwrap().deliveries().count, 2);
    })
    .await;
}
