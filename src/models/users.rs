use std::fmt::Write as _;

use async_trait::async_trait;
use chrono::{offset::Local, DateTime, Duration, Utc};
use loco_rs::{auth::jwt, hash, prelude::*};
use serde::{Deserialize, Serialize};
use serde_json::Map;
use sha2::{Digest, Sha256};
use uuid::Uuid;

pub use super::_entities::users::{self, ActiveModel, Entity, Model};

pub const MAGIC_LINK_LENGTH: i8 = 32;
pub const MAGIC_LINK_EXPIRATION_MIN: i8 = 5;
pub const RESET_TOKEN_EXPIRATION_MIN: i64 = 30;
pub const VERIFICATION_OTP_EXPIRATION_MIN: i64 = 15;
pub const VERIFICATION_OTP_MAX_ATTEMPTS: i64 = 5;
pub const VERIFICATION_OTP_RESEND_COOLDOWN_SEC: i64 = 60;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VerifyOtpOutcome {
    Verified,
    AlreadyVerified,
    InvalidCode { remaining_attempts: i64 },
    TooManyAttempts,
    Expired,
    NoActiveCode,
}

/// Generate a cryptographically unbiased 6-digit numeric OTP (`000000`..=`999999`).
#[must_use]
pub fn generate_verification_otp() -> String {
    const LIMIT: u32 = (u32::MAX / 1_000_000) * 1_000_000;
    loop {
        let bytes = Uuid::new_v4().into_bytes();
        let value = u32::from_be_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]);
        if value < LIMIT {
            return format!("{:06}", value % 1_000_000);
        }
    }
}

/// Compute a salted SHA-256 hex digest for an email verification OTP.
#[must_use]
pub fn hash_verification_otp(email: &str, code: &str, salt: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(b"otp:");
    hasher.update(salt.as_bytes());
    hasher.update(b":");
    hasher.update(email.trim().to_ascii_lowercase().as_bytes());
    hasher.update(b":");
    hasher.update(code.trim().as_bytes());
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(digest.len() * 2);
    for byte in digest {
        let _ = write!(&mut hex, "{byte:02x}");
    }
    hex
}

fn constant_time_eq(a: &str, b: &str) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.bytes()
        .zip(b.bytes())
        .fold(0u8, |acc, (x, y)| acc | (x ^ y))
        == 0
}

#[derive(Debug, Deserialize, Serialize)]
pub struct LoginParams {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct RegisterParams {
    pub email: String,
    pub password: String,
    pub name: String,
}

#[derive(Debug, Validate, Deserialize)]
pub struct Validator {
    #[validate(length(min = 2, message = "Name must be at least 2 characters long."))]
    pub name: String,
    #[validate(email(message = "invalid email"))]
    pub email: String,
}

impl Validatable for ActiveModel {
    fn validator(&self) -> Box<dyn Validate> {
        Box::new(Validator {
            name: self.name.as_ref().to_owned(),
            email: self.email.as_ref().to_owned(),
        })
    }
}

#[async_trait::async_trait]
impl ActiveModelBehavior for super::_entities::users::ActiveModel {
    async fn before_save<C>(self, _db: &C, insert: bool) -> Result<Self, DbErr>
    where
        C: ConnectionTrait,
    {
        self.validate()?;
        if insert {
            let mut this = self;
            this.pid = ActiveValue::Set(Uuid::new_v4());
            this.api_key = ActiveValue::Set(format!("lo-{}", Uuid::new_v4()));
            Ok(this)
        } else {
            Ok(self)
        }
    }
}

#[async_trait]
impl Authenticable for Model {
    async fn find_by_api_key(db: &DatabaseConnection, api_key: &str) -> ModelResult<Self> {
        Self::find_by_api_key(db, api_key).await
    }

    async fn find_by_claims_key(db: &DatabaseConnection, claims_key: &str) -> ModelResult<Self> {
        Self::find_by_pid(db, claims_key).await
    }
}

impl Model {
    /// finds a user by the provided email
    ///
    /// # Errors
    ///
    /// When could not find user by the given token or DB query error
    pub async fn find_by_email(db: &DatabaseConnection, email: &str) -> ModelResult<Self> {
        let user = users::Entity::find()
            .filter(
                model::query::condition()
                    .eq(users::Column::Email, email)
                    .build(),
            )
            .one(db)
            .await?;
        user.ok_or_else(|| ModelError::EntityNotFound)
    }

    /// finds a user by the provided verification token
    ///
    /// # Errors
    ///
    /// When could not find user by the given token or DB query error
    pub async fn find_by_verification_token(
        db: &DatabaseConnection,
        token: &str,
    ) -> ModelResult<Self> {
        let user = users::Entity::find()
            .filter(
                model::query::condition()
                    .eq(users::Column::EmailVerificationToken, token)
                    .build(),
            )
            .one(db)
            .await?;
        user.ok_or_else(|| ModelError::EntityNotFound)
    }

    /// finds a user by the magic token and verify and token expiration
    ///
    /// # Errors
    ///
    /// When could not find user by the given token or DB query error ot token expired
    pub async fn find_by_magic_token(db: &DatabaseConnection, token: &str) -> ModelResult<Self> {
        let user = users::Entity::find()
            .filter(
                query::condition()
                    .eq(users::Column::MagicLinkToken, token)
                    .build(),
            )
            .one(db)
            .await?;

        let user = user.ok_or_else(|| ModelError::EntityNotFound)?;
        if let Some(expired_at) = user.magic_link_expiration {
            if expired_at >= Local::now() {
                Ok(user)
            } else {
                tracing::debug!(
                    user_pid = user.pid.to_string(),
                    token_expiration = expired_at.to_string(),
                    "magic token expired for the user."
                );
                Err(ModelError::msg("magic token expired"))
            }
        } else {
            tracing::error!(
                user_pid = user.pid.to_string(),
                "magic link expiration time not exists"
            );
            Err(ModelError::msg("expiration token not exists"))
        }
    }

    /// finds a user by the provided reset token
    ///
    /// # Errors
    ///
    /// When could not find user by the given token or DB query error
    pub async fn find_by_reset_token(db: &DatabaseConnection, token: &str) -> ModelResult<Self> {
        let user = users::Entity::find()
            .filter(
                model::query::condition()
                    .eq(users::Column::ResetToken, token)
                    .build(),
            )
            .one(db)
            .await?;

        let user = user.ok_or_else(|| ModelError::EntityNotFound)?;
        if let Some(sent_at) = user.reset_sent_at {
            if sent_at + Duration::minutes(RESET_TOKEN_EXPIRATION_MIN) >= Local::now() {
                Ok(user)
            } else {
                tracing::debug!(
                    user_pid = user.pid.to_string(),
                    "reset token expired for the user."
                );
                Err(ModelError::msg("reset token expired"))
            }
        } else {
            tracing::error!(
                user_pid = user.pid.to_string(),
                "reset token sent time does not exist"
            );
            Err(ModelError::msg("reset token sent time not exists"))
        }
    }

    /// finds a user by the provided pid
    ///
    /// # Errors
    ///
    /// When could not find user  or DB query error
    pub async fn find_by_pid(db: &DatabaseConnection, pid: &str) -> ModelResult<Self> {
        let parse_uuid = Uuid::parse_str(pid).map_err(|e| ModelError::Any(e.into()))?;
        let user = users::Entity::find()
            .filter(
                model::query::condition()
                    .eq(users::Column::Pid, parse_uuid)
                    .build(),
            )
            .one(db)
            .await?;
        user.ok_or_else(|| ModelError::EntityNotFound)
    }

    /// finds a user by the provided api key
    ///
    /// # Errors
    ///
    /// When could not find user by the given token or DB query error
    pub async fn find_by_api_key(db: &DatabaseConnection, api_key: &str) -> ModelResult<Self> {
        let user = users::Entity::find()
            .filter(
                model::query::condition()
                    .eq(users::Column::ApiKey, api_key)
                    .build(),
            )
            .one(db)
            .await?;
        user.ok_or_else(|| ModelError::EntityNotFound)
    }

    /// Verifies whether the provided plain password matches the hashed password
    ///
    /// # Errors
    ///
    /// when could not verify password
    #[must_use]
    pub fn verify_password(&self, password: &str) -> bool {
        hash::verify_password(password, &self.password)
    }

    /// Asynchronously creates a user with a password and saves it to the
    /// database.
    ///
    /// # Errors
    ///
    /// When could not save the user into the DB
    pub async fn create_with_password(
        db: &DatabaseConnection,
        params: &RegisterParams,
    ) -> ModelResult<Self> {
        let txn = db.begin().await?;

        if users::Entity::find()
            .filter(
                model::query::condition()
                    .eq(users::Column::Email, &params.email)
                    .build(),
            )
            .one(&txn)
            .await?
            .is_some()
        {
            return Err(ModelError::EntityAlreadyExists {});
        }

        let password_hash =
            hash::hash_password(&params.password).map_err(|e| ModelError::Any(e.into()))?;
        let user = users::ActiveModel {
            email: ActiveValue::set(params.email.clone()),
            password: ActiveValue::set(password_hash),
            name: ActiveValue::set(params.name.clone()),
            email_verification_attempts: ActiveValue::set(0),
            ..Default::default()
        }
        .insert(&txn)
        .await?;

        txn.commit().await?;

        Ok(user)
    }

    /// Creates a JWT
    ///
    /// # Errors
    ///
    /// when could not convert user claims to jwt token
    pub fn generate_jwt(&self, secret: &str, expiration: u64) -> ModelResult<String> {
        jwt::JWT::new(secret)
            .generate_token(expiration, self.pid.to_string(), Map::new())
            .map_err(ModelError::from)
    }

    /// Seconds remaining before another verification OTP can be sent, or `None` if allowed now.
    #[must_use]
    pub fn verification_resend_retry_after(&self, now: DateTime<Utc>) -> Option<i64> {
        let sent_at = self.email_verification_sent_at?.with_timezone(&Utc);
        let elapsed = (now - sent_at).num_seconds();
        if elapsed < VERIFICATION_OTP_RESEND_COOLDOWN_SEC {
            Some((VERIFICATION_OTP_RESEND_COOLDOWN_SEC - elapsed).max(1))
        } else {
            None
        }
    }

    /// Verify a 6-digit email OTP with TTL and brute-force attempt enforcement.
    ///
    /// # Errors
    /// Returns a database error if updating the user row fails.
    pub async fn verify_otp(
        self,
        db: &DatabaseConnection,
        code: &str,
        salt: &str,
        now: DateTime<Utc>,
    ) -> ModelResult<(Self, VerifyOtpOutcome)> {
        if self.email_verified_at.is_some() {
            return Ok((self, VerifyOtpOutcome::AlreadyVerified));
        }

        let (Some(expected_hash), Some(sent_at)) = (
            self.email_verification_token.clone(),
            self.email_verification_sent_at,
        ) else {
            return Ok((self, VerifyOtpOutcome::NoActiveCode));
        };

        let expires_at =
            sent_at.with_timezone(&Utc) + Duration::minutes(VERIFICATION_OTP_EXPIRATION_MIN);
        if now > expires_at {
            let mut active = self.into_active_model();
            active.email_verification_token = ActiveValue::Set(None);
            active.email_verification_attempts = ActiveValue::Set(0);
            let updated = active.update(db).await?;
            return Ok((updated, VerifyOtpOutcome::Expired));
        }

        if self.email_verification_attempts >= VERIFICATION_OTP_MAX_ATTEMPTS {
            let mut active = self.into_active_model();
            active.email_verification_token = ActiveValue::Set(None);
            let updated = active.update(db).await?;
            return Ok((updated, VerifyOtpOutcome::TooManyAttempts));
        }

        let candidate_hash = hash_verification_otp(&self.email, code, salt);
        if constant_time_eq(&expected_hash, &candidate_hash) {
            let verified = self.into_active_model().verified(db).await?;
            return Ok((verified, VerifyOtpOutcome::Verified));
        }

        let next_attempts = self.email_verification_attempts + 1;
        let mut active = self.into_active_model();
        active.email_verification_attempts = ActiveValue::Set(next_attempts);
        if next_attempts >= VERIFICATION_OTP_MAX_ATTEMPTS {
            active.email_verification_token = ActiveValue::Set(None);
            let updated = active.update(db).await?;
            return Ok((updated, VerifyOtpOutcome::TooManyAttempts));
        }

        let updated = active.update(db).await?;
        Ok((
            updated,
            VerifyOtpOutcome::InvalidCode {
                remaining_attempts: VERIFICATION_OTP_MAX_ATTEMPTS - next_attempts,
            },
        ))
    }
}

impl ActiveModel {
    /// Sets the email verification information for the user and
    /// updates it in the database.
    ///
    /// This method is used to record the timestamp when the email verification
    /// was sent and generate a unique verification token for the user.
    ///
    /// # Errors
    ///
    /// when has DB query error
    pub async fn set_email_verification_sent(
        mut self,
        db: &DatabaseConnection,
    ) -> ModelResult<Model> {
        self.email_verification_sent_at = ActiveValue::set(Some(Local::now().into()));
        self.email_verification_token = ActiveValue::Set(Some(Uuid::new_v4().to_string()));
        self.email_verification_attempts = ActiveValue::Set(0);
        self.update(db).await.map_err(ModelError::from)
    }

    /// Generate a fresh 6-digit OTP, persist its salted SHA-256 hash, reset attempt count,
    /// and return `(updated_user, plain_otp_code)` so the mailer can send the code.
    ///
    /// # Errors
    /// Returns an error if updating the user fails.
    pub async fn issue_verification_otp(
        mut self,
        db: &DatabaseConnection,
        salt: &str,
    ) -> ModelResult<(Model, String)> {
        let email = self
            .email
            .try_as_ref()
            .cloned()
            .ok_or_else(|| ModelError::msg("user email is not set"))?;
        let otp_code = generate_verification_otp();
        let otp_hash = hash_verification_otp(&email, &otp_code, salt);

        self.email_verification_sent_at = ActiveValue::Set(Some(Utc::now().fixed_offset()));
        self.email_verification_token = ActiveValue::Set(Some(otp_hash));
        self.email_verification_attempts = ActiveValue::Set(0);
        let updated = self.update(db).await.map_err(ModelError::from)?;
        Ok((updated, otp_code))
    }

    /// Update an unverified account's name and password when the user retries registration.
    ///
    /// # Errors
    /// Returns an error if password hashing or database update fails.
    pub async fn refresh_unverified_registration(
        mut self,
        db: &DatabaseConnection,
        params: &RegisterParams,
    ) -> ModelResult<Model> {
        let password_hash =
            hash::hash_password(&params.password).map_err(|e| ModelError::Any(e.into()))?;
        self.name = ActiveValue::Set(params.name.clone());
        self.password = ActiveValue::Set(password_hash);
        self.update(db).await.map_err(ModelError::from)
    }

    /// Sets the information for a reset password request,
    /// generates a unique reset password token, and updates it in the
    /// database.
    ///
    /// This method records the timestamp when the reset password token is sent
    /// and generates a unique token for the user.
    ///
    /// # Arguments
    ///
    /// # Errors
    ///
    /// when has DB query error
    pub async fn set_forgot_password_sent(mut self, db: &DatabaseConnection) -> ModelResult<Model> {
        self.reset_sent_at = ActiveValue::set(Some(Local::now().into()));
        self.reset_token = ActiveValue::Set(Some(Uuid::new_v4().to_string()));
        self.update(db).await.map_err(ModelError::from)
    }

    /// Records the verification time when a user verifies their
    /// email and updates it in the database.
    ///
    /// This method sets the timestamp when the user successfully verifies their
    /// email.
    ///
    /// # Errors
    ///
    /// when has DB query error
    pub async fn verified(mut self, db: &DatabaseConnection) -> ModelResult<Model> {
        self.email_verified_at = ActiveValue::set(Some(Utc::now().fixed_offset()));
        // Invalidate the verification token so it cannot be replayed after use.
        self.email_verification_token = ActiveValue::Set(None);
        self.email_verification_attempts = ActiveValue::Set(0);
        self.update(db).await.map_err(ModelError::from)
    }

    /// Resets the current user password with a new password and
    /// updates it in the database.
    ///
    /// This method hashes the provided password and sets it as the new password
    /// for the user.
    ///
    /// # Errors
    ///
    /// when has DB query error or could not hashed the given password
    pub async fn reset_password(
        mut self,
        db: &DatabaseConnection,
        password: &str,
    ) -> ModelResult<Model> {
        self.password =
            ActiveValue::set(hash::hash_password(password).map_err(|e| ModelError::Any(e.into()))?);
        self.reset_token = ActiveValue::Set(None);
        self.reset_sent_at = ActiveValue::Set(None);
        self.update(db).await.map_err(ModelError::from)
    }

    /// Creates a magic link token for passwordless authentication.
    ///
    /// Generates a random token with a specified length and sets an expiration time
    /// for the magic link. This method is used to initiate the magic link authentication flow.
    ///
    /// # Errors
    /// - Returns an error if database update fails
    pub async fn create_magic_link(mut self, db: &DatabaseConnection) -> ModelResult<Model> {
        let random_str = hash::random_string(MAGIC_LINK_LENGTH as usize);
        let expired = Local::now() + Duration::minutes(MAGIC_LINK_EXPIRATION_MIN.into());

        self.magic_link_token = ActiveValue::set(Some(random_str));
        self.magic_link_expiration = ActiveValue::set(Some(expired.into()));
        self.update(db).await.map_err(ModelError::from)
    }

    /// Verifies and invalidates the magic link after successful authentication.
    ///
    /// Clears the magic link token and expiration time after the user has
    /// successfully authenticated using the magic link.
    ///
    /// # Errors
    /// - Returns an error if database update fails
    pub async fn clear_magic_link(mut self, db: &DatabaseConnection) -> ModelResult<Model> {
        self.magic_link_token = ActiveValue::set(None);
        self.magic_link_expiration = ActiveValue::set(None);
        self.update(db).await.map_err(ModelError::from)
    }
}
