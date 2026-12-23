use axum::http::{HeaderName, HeaderValue};
use loco_rs::{app::AppContext, TestServer};
use regex::Regex;
use shortener::{models::users, views::auth::LoginResponse};

const USER_EMAIL: &str = "test@loco.com";
const USER_PASSWORD: &str = "123456";

pub struct LoggedInUser {
    pub user: users::Model,
    pub token: String,
}

/// Extract the 6-digit OTP code from the most recently delivered email message.
pub fn extract_latest_otp(ctx: &AppContext) -> String {
    let deliveries = ctx
        .mailer
        .as_ref()
        .expect("stub mailer should be configured in test.yaml")
        .deliveries();
    let message = deliveries
        .messages
        .last()
        .expect("at least one email should have been delivered");
    let re = Regex::new(r"Your Shortener verification code is (\d{6})").expect("valid otp regex");
    re.captures(message)
        .and_then(|caps| caps.get(1))
        .map(|m| m.as_str().to_string())
        .expect("verification email should contain a 6-digit OTP in the body")
}

pub async fn init_user_login(request: &TestServer, ctx: &AppContext) -> LoggedInUser {
    let register_payload = serde_json::json!({
        "accepted_terms_version": shortener::controllers::TERMS_VERSION,
        "name": "loco",
        "email": USER_EMAIL,
        "password": USER_PASSWORD
    });

    let reg = request
        .post("/api/auth/register")
        .json(&register_payload)
        .await;
    assert_eq!(reg.status_code(), 200);

    let otp_code = extract_latest_otp(ctx);
    let verify = request
        .post("/api/auth/verify")
        .json(&serde_json::json!({
            "email": USER_EMAIL,
            "code": otp_code
        }))
        .await;
    assert_eq!(verify.status_code(), 200);

    let login_response: LoginResponse = serde_json::from_str(&verify.text()).unwrap();

    LoggedInUser {
        user: users::Model::find_by_email(&ctx.db, USER_EMAIL)
            .await
            .unwrap(),
        token: login_response.token,
    }
}

pub fn auth_header(token: &str) -> (HeaderName, HeaderValue) {
    let auth_header_value = HeaderValue::from_str(&format!("Bearer {token}")).unwrap();

    (HeaderName::from_static("authorization"), auth_header_value)
}
