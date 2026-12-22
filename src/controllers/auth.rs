use std::sync::OnceLock;

use axum::http::StatusCode;
use chrono::Utc;
use loco_rs::{controller::ErrorDetail, environment::Environment, prelude::*};
use regex::Regex;
use serde::{Deserialize, Serialize};

use crate::{
    data::settings::AppSettings,
    mailers::auth::AuthMailer,
    models::{
        _entities::users,
        users::{LoginParams, RegisterParams, VerifyOtpOutcome},
    },
    views::auth::{CurrentResponse, LoginResponse},
};

pub static EMAIL_DOMAIN_RE: OnceLock<Regex> = OnceLock::new();

fn get_allow_email_domain_re() -> &'static Regex {
    EMAIL_DOMAIN_RE.get_or_init(|| {
        Regex::new(r"@example\.com$|@gmail\.com$").expect("Failed to compile regex")
    })
}

fn normalize_email(raw: &str) -> String {
    raw.trim().to_ascii_lowercase()
}

#[derive(Debug, Deserialize, Serialize)]
pub struct VerifyOtpParams {
    pub email: String,
    pub code: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct ForgotParams {
    pub email: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct ResetParams {
    pub token: String,
    pub password: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct MagicLinkParams {
    pub email: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct ResendVerificationParams {
    pub email: String,
}

/// Register creates an unverified user (or refreshes an unverified pending registration)
/// and sends a 6-digit OTP verification code via email.
#[debug_handler]
async fn register(
    State(ctx): State<AppContext>,
    Json(params): Json<RegisterParams>,
) -> Result<Response> {
    let settings = AppSettings::from_context(&ctx)?;
    let normalized = RegisterParams {
        email: normalize_email(&params.email),
        password: params.password,
        name: params.name.trim().to_string(),
    };

    let user = match users::Model::find_by_email(&ctx.db, &normalized.email).await {
        Ok(existing) => {
            if existing.email_verified_at.is_some() {
                tracing::info!(
                    user_email = &normalized.email,
                    "skipping registration for already verified email"
                );
                return format::json(());
            }
            existing
                .into_active_model()
                .refresh_unverified_registration(&ctx.db, &normalized)
                .await?
        }
        Err(ModelError::EntityNotFound) => {
            users::Model::create_with_password(&ctx.db, &normalized).await?
        }
        Err(err) => return Err(err.into()),
    };

    let (user, otp_code) = user
        .into_active_model()
        .issue_verification_otp(&ctx.db, &settings.ip_salt)
        .await?;

    if ctx.environment != Environment::Production {
        tracing::info!(
            email = %user.email,
            otp_code = %otp_code,
            "issued email verification OTP (non-production)"
        );
    }

    AuthMailer::send_welcome(&ctx, &user, &otp_code).await?;

    format::json(())
}

/// Verify a user's registration with their 6-digit email OTP code and immediately sign them in.
#[debug_handler]
async fn verify_otp(
    State(ctx): State<AppContext>,
    Json(params): Json<VerifyOtpParams>,
) -> Result<Response> {
    let settings = AppSettings::from_context(&ctx)?;
    let email = normalize_email(&params.email);
    let code = params.code.trim();

    if code.len() != 6 || !code.bytes().all(|b| b.is_ascii_digit()) {
        return Err(Error::CustomError(
            StatusCode::BAD_REQUEST,
            ErrorDetail::new(
                "invalid_code",
                "Please enter the 6-digit verification code.",
            ),
        ));
    }

    let Ok(user) = users::Model::find_by_email(&ctx.db, &email).await else {
        return Err(Error::CustomError(
            StatusCode::BAD_REQUEST,
            ErrorDetail::new("invalid_code", "Invalid verification code."),
        ));
    };

    let (user, outcome) = user
        .verify_otp(&ctx.db, code, &settings.ip_salt, Utc::now())
        .await?;

    match outcome {
        VerifyOtpOutcome::Verified => {
            let jwt_secret = ctx.config.get_jwt_config()?;
            let token = user
                .generate_jwt(&jwt_secret.secret, jwt_secret.expiration)
                .or_else(|_| unauthorized("unauthorized!"))?;
            tracing::info!(pid = user.pid.to_string(), "user verified via OTP");
            format::json(LoginResponse::new(&user, &token))
        }
        VerifyOtpOutcome::AlreadyVerified => Err(Error::CustomError(
            StatusCode::BAD_REQUEST,
            ErrorDetail::new(
                "already_verified",
                "This email is already verified. Please log in.",
            ),
        )),
        VerifyOtpOutcome::InvalidCode { remaining_attempts } => Err(Error::CustomError(
            StatusCode::BAD_REQUEST,
            ErrorDetail::new(
                "invalid_code",
                format!("Invalid verification code. {remaining_attempts} attempt(s) remaining."),
            ),
        )),
        VerifyOtpOutcome::TooManyAttempts => Err(Error::CustomError(
            StatusCode::TOO_MANY_REQUESTS,
            ErrorDetail::new(
                "too_many_attempts",
                "Too many invalid attempts. Please request a new verification code.",
            ),
        )),
        VerifyOtpOutcome::Expired => Err(Error::CustomError(
            StatusCode::BAD_REQUEST,
            ErrorDetail::new(
                "code_expired",
                "Verification code has expired. Please request a new code.",
            ),
        )),
        VerifyOtpOutcome::NoActiveCode => Err(Error::CustomError(
            StatusCode::BAD_REQUEST,
            ErrorDetail::new(
                "no_active_code",
                "No active verification code. Please request a new code.",
            ),
        )),
    }
}

/// Generate a password reset token and email a reset link.
/// Always responds `200` to avoid exposing registered email addresses.
#[debug_handler]
async fn forgot(
    State(ctx): State<AppContext>,
    Json(params): Json<ForgotParams>,
) -> Result<Response> {
    let email = normalize_email(&params.email);
    let Ok(user) = users::Model::find_by_email(&ctx.db, &email).await else {
        return format::json(());
    };

    let user = user
        .into_active_model()
        .set_forgot_password_sent(&ctx.db)
        .await?;

    AuthMailer::forgot_password(&ctx, &user).await?;

    format::json(())
}

/// Reset user password using the emailed token.
#[debug_handler]
async fn reset(State(ctx): State<AppContext>, Json(params): Json<ResetParams>) -> Result<Response> {
    if params.password.len() < 6 {
        return Err(Error::CustomError(
            StatusCode::BAD_REQUEST,
            ErrorDetail::new(
                "invalid_password",
                "Password must be at least 6 characters long.",
            ),
        ));
    }

    let Ok(user) = users::Model::find_by_reset_token(&ctx.db, params.token.trim()).await else {
        return Err(Error::CustomError(
            StatusCode::BAD_REQUEST,
            ErrorDetail::new(
                "invalid_reset_token",
                "Password reset link is invalid or has expired.",
            ),
        ));
    };

    user.into_active_model()
        .reset_password(&ctx.db, &params.password)
        .await?;

    format::json(())
}

/// Authenticate a verified user and issue a JWT.
#[debug_handler]
async fn login(State(ctx): State<AppContext>, Json(params): Json<LoginParams>) -> Result<Response> {
    let email = normalize_email(&params.email);
    let Ok(user) = users::Model::find_by_email(&ctx.db, &email).await else {
        tracing::debug!(email = email, "login attempt with non-existent email");
        return unauthorized("Invalid credentials!");
    };

    let valid = user.verify_password(&params.password);
    if !valid {
        return unauthorized("unauthorized!");
    }

    if user.email_verified_at.is_none() {
        return Err(Error::CustomError(
            StatusCode::FORBIDDEN,
            ErrorDetail::new(
                "email_not_verified",
                "Please verify your email address with the 6-digit code before logging in.",
            ),
        ));
    }

    let jwt_secret = ctx.config.get_jwt_config()?;
    let token = user
        .generate_jwt(&jwt_secret.secret, jwt_secret.expiration)
        .or_else(|_| unauthorized("unauthorized!"))?;

    format::json(LoginResponse::new(&user, &token))
}

#[debug_handler]
async fn current(auth: auth::JWT, State(ctx): State<AppContext>) -> Result<Response> {
    let user = users::Model::find_by_pid(&ctx.db, &auth.claims.pid).await?;
    format::json(CurrentResponse::new(&user))
}

async fn magic_link(
    State(ctx): State<AppContext>,
    Json(params): Json<MagicLinkParams>,
) -> Result<Response> {
    let email_regex = get_allow_email_domain_re();
    if !email_regex.is_match(&params.email) {
        tracing::debug!(
            email = params.email,
            "The provided email is invalid or does not match the allowed domains"
        );
        return bad_request("invalid request");
    }

    let Ok(user) = users::Model::find_by_email(&ctx.db, &normalize_email(&params.email)).await
    else {
        tracing::debug!(email = params.email, "user not found by email");
        return format::empty_json();
    };

    let user = user.into_active_model().create_magic_link(&ctx.db).await?;
    AuthMailer::send_magic_link(&ctx, &user).await?;

    format::empty_json()
}

async fn magic_link_verify(
    Path(token): Path<String>,
    State(ctx): State<AppContext>,
) -> Result<Response> {
    let Ok(user) = users::Model::find_by_magic_token(&ctx.db, &token).await else {
        return unauthorized("unauthorized!");
    };

    let user = user.into_active_model().clear_magic_link(&ctx.db).await?;
    let jwt_secret = ctx.config.get_jwt_config()?;
    let token = user
        .generate_jwt(&jwt_secret.secret, jwt_secret.expiration)
        .or_else(|_| unauthorized("unauthorized!"))?;

    format::json(LoginResponse::new(&user, &token))
}

/// Resend a fresh 6-digit verification OTP for an unverified email (rate-limited with a 60s cooldown).
#[debug_handler]
async fn resend_verification_email(
    State(ctx): State<AppContext>,
    Json(params): Json<ResendVerificationParams>,
) -> Result<Response> {
    let settings = AppSettings::from_context(&ctx)?;
    let email = normalize_email(&params.email);

    let Ok(user) = users::Model::find_by_email(&ctx.db, &email).await else {
        tracing::info!(email = email, "User not found for resend verification");
        return format::json(());
    };

    if user.email_verified_at.is_some() {
        tracing::info!(
            pid = user.pid.to_string(),
            "User already verified, skipping resend"
        );
        return format::json(());
    }

    if let Some(retry_after) = user.verification_resend_retry_after(Utc::now()) {
        return Err(Error::CustomError(
            StatusCode::TOO_MANY_REQUESTS,
            ErrorDetail::new(
                "resend_cooldown",
                format!("Please wait {retry_after}s before requesting another code."),
            ),
        ));
    }

    let (user, otp_code) = user
        .into_active_model()
        .issue_verification_otp(&ctx.db, &settings.ip_salt)
        .await?;

    if ctx.environment != Environment::Production {
        tracing::info!(
            email = %user.email,
            otp_code = %otp_code,
            "re-issued email verification OTP (non-production)"
        );
    }

    AuthMailer::send_welcome(&ctx, &user, &otp_code).await?;
    tracing::info!(pid = user.pid.to_string(), "Verification OTP re-sent");

    format::json(())
}

pub fn routes() -> Routes {
    Routes::new()
        .prefix("/api/auth")
        .add("/register", post(register))
        .add("/verify", post(verify_otp))
        .add("/login", post(login))
        .add("/forgot", post(forgot))
        .add("/reset", post(reset))
        .add("/current", get(current))
        .add("/magic-link", post(magic_link))
        .add("/magic-link/{token}", get(magic_link_verify))
        .add("/resend-verification-mail", post(resend_verification_email))
}
