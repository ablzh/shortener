// auth mailer
#![allow(non_upper_case_globals)]

use loco_rs::prelude::*;
use serde_json::json;

use crate::{data::settings::AppSettings, models::users};

static welcome: Dir<'_> = include_dir!("src/mailers/auth/welcome");
static forgot: Dir<'_> = include_dir!("src/mailers/auth/forgot");
static magic_link: Dir<'_> = include_dir!("src/mailers/auth/magic_link");

#[allow(clippy::module_name_repetitions)]
pub struct AuthMailer {}
impl Mailer for AuthMailer {}
impl AuthMailer {
    /// Send the 6-digit email verification OTP code to a newly registered user.
    ///
    /// # Errors
    /// Returns an error if settings fail to load or email delivery fails.
    pub async fn send_welcome(ctx: &AppContext, user: &users::Model, otp_code: &str) -> Result<()> {
        let settings = AppSettings::from_context(ctx)?;
        Self::mail_template(
            ctx,
            &welcome,
            mailer::Args {
                from: Some(settings.mail_from),
                to: user.email.clone(),
                locals: json!({
                  "name": user.name,
                  "otpCode": otp_code,
                  "expiresMinutes": users::VERIFICATION_OTP_EXPIRATION_MIN,
                  "host": settings.base_url
                }),
                ..Default::default()
            },
        )
        .await?;

        Ok(())
    }

    /// Send the password reset email containing the reset link.
    ///
    /// # Errors
    /// Returns an error if settings fail to load or email delivery fails.
    pub async fn forgot_password(ctx: &AppContext, user: &users::Model) -> Result<()> {
        let settings = AppSettings::from_context(ctx)?;
        Self::mail_template(
            ctx,
            &forgot,
            mailer::Args {
                from: Some(settings.mail_from),
                to: user.email.clone(),
                locals: json!({
                  "name": user.name,
                  "resetToken": user.reset_token,
                  "expiresMinutes": users::RESET_TOKEN_EXPIRATION_MIN,
                  "host": settings.base_url
                }),
                ..Default::default()
            },
        )
        .await?;

        Ok(())
    }

    /// Send a magic link authentication email to the user.
    ///
    /// # Errors
    /// Returns an error if the magic link token is missing or email delivery fails.
    pub async fn send_magic_link(ctx: &AppContext, user: &users::Model) -> Result<()> {
        let settings = AppSettings::from_context(ctx)?;
        Self::mail_template(
            ctx,
            &magic_link,
            mailer::Args {
                from: Some(settings.mail_from),
                to: user.email.clone(),
                locals: json!({
                  "name": user.name,
                  "token": user.magic_link_token.clone().ok_or_else(|| Error::string(
                            "the user model not contains magic link token",
                    ))?,
                  "host": settings.base_url
                }),
                ..Default::default()
            },
        )
        .await?;

        Ok(())
    }
}
