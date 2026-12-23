use std::collections::{BTreeMap, HashMap};

use chrono::{DateTime, Utc};
use loco_rs::{hash, model::query, prelude::*};
use sea_orm::{ColumnTrait, Condition, ExprTrait, QueryFilter, QueryOrder, QueryTrait};
use serde::{Deserialize, Serialize};
use ts_rs::TS;
use url::Url;
use validator::ValidationError;

pub use super::_entities::links::{self, ActiveModel, Column, Entity, Model};
use super::blocked_slugs;
pub type Links = Entity;

pub const MAX_URL_LENGTH: usize = 2048;
pub const MIN_SLUG_LENGTH: usize = 3;
pub const MAX_SLUG_LENGTH: usize = 32;
pub const RANDOM_SLUG_LENGTH: usize = 6;

pub const RESERVED_SLUGS: &[&str] = &[
    "api",
    "auth",
    "login",
    "register",
    "dashboard",
    "links",
    "preview",
    "admin",
    "assets",
    "static",
    "health",
    "qr",
    "s",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export, export_to = "../frontend/src/bindings/")]
pub enum LinkStatus {
    Active,
    Paused,
    Expired,
    LimitReached,
}

#[derive(Debug, Clone)]
pub struct CreateLinkInput {
    pub original_url: String,
    pub custom_slug: Option<String>,
    pub title: Option<String>,
    pub max_clicks: Option<i64>,
    pub expires_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Default)]
pub struct UpdateLinkInput {
    pub original_url: Option<String>,
    pub title: Option<Option<String>>,
    pub is_active: Option<bool>,
    pub max_clicks: Option<Option<i64>>,
    pub expires_at: Option<Option<DateTime<Utc>>>,
}

#[derive(Debug, Validate)]
pub struct LinkValidator {
    #[validate(custom(function = "validate_slug_format"))]
    pub slug: String,
    #[validate(custom(function = "validate_original_url_format"))]
    pub original_url: String,
    #[validate(custom(function = "validate_optional_max_clicks"))]
    pub max_clicks: Option<i64>,
}

pub(super) fn validate_slug_format(slug: &str) -> std::result::Result<(), ValidationError> {
    if slug.len() < MIN_SLUG_LENGTH || slug.len() > MAX_SLUG_LENGTH {
        let mut err = ValidationError::new("slug_length");
        err.message = Some("Slug must be between 3 and 32 characters.".into());
        return Err(err);
    }
    if !slug
        .chars()
        .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_' || c == '-')
    {
        let mut err = ValidationError::new("slug_chars");
        err.message =
            Some("Slug may contain only letters, numbers, hyphens, and underscores.".into());
        return Err(err);
    }
    if is_reserved_slug(slug) {
        let mut err = ValidationError::new("slug_reserved");
        err.message = Some("This slug is reserved.".into());
        return Err(err);
    }
    Ok(())
}

fn validate_original_url_format(raw: &str) -> std::result::Result<(), ValidationError> {
    if raw.is_empty() || raw.len() > MAX_URL_LENGTH {
        let mut err = ValidationError::new("url_length");
        err.message = Some("URL must be between 1 and 2048 characters.".into());
        return Err(err);
    }
    let parsed = Url::parse(raw).map_err(|_| {
        let mut err = ValidationError::new("url_invalid");
        err.message = Some("Please provide a valid http:// or https:// URL.".into());
        err
    })?;
    if !matches!(parsed.scheme(), "http" | "https") || parsed.host_str().is_none() {
        let mut err = ValidationError::new("url_scheme");
        err.message = Some("Only http:// and https:// URLs are allowed.".into());
        return Err(err);
    }
    Ok(())
}

fn validate_optional_max_clicks(max_clicks: i64) -> std::result::Result<(), ValidationError> {
    if max_clicks <= 0 {
        let mut err = ValidationError::new("max_clicks_positive");
        err.message = Some("max_clicks must be greater than zero.".into());
        return Err(err);
    }
    Ok(())
}

#[must_use]
pub fn normalize_slug(raw: &str) -> String {
    raw.trim().to_ascii_lowercase()
}

#[must_use]
pub fn is_reserved_slug(normalized_slug: &str) -> bool {
    RESERVED_SLUGS.contains(&normalized_slug)
}

fn normalized_host(url: &Url) -> Option<String> {
    url.host_str()
        .map(|host| host.trim_end_matches('.').to_ascii_lowercase())
}

fn validation_error(field: &'static str, code: &'static str, message: &'static str) -> ModelError {
    let mut errors = BTreeMap::new();
    errors.insert(
        field.to_string(),
        vec![validation::ValidationError {
            code: code.to_string(),
            message: Some(message.to_string()),
            params: HashMap::new(),
        }],
    );
    ModelError::Validation(validation::ModelValidationErrors { errors })
}

/// Validate target URL format and block self-loops against the configured `base_url`.
///
/// # Errors
/// Returns `ModelError::Validation` if the URL is invalid, exceeds 2048 chars,
/// uses a disallowed scheme, or points to the app's own `base_url` host.
pub fn validate_target_url(raw_url: &str, base_url: &str) -> ModelResult<String> {
    let trimmed = raw_url.trim();
    if trimmed.is_empty() || trimmed.len() > MAX_URL_LENGTH {
        return Err(validation_error(
            "original_url",
            "url_length",
            "URL must be between 1 and 2048 characters.",
        ));
    }
    let parsed = Url::parse(trimmed).map_err(|_| {
        validation_error(
            "original_url",
            "url_invalid",
            "Please provide a valid http:// or https:// URL.",
        )
    })?;
    if !matches!(parsed.scheme(), "http" | "https") || parsed.host_str().is_none() {
        return Err(validation_error(
            "original_url",
            "url_scheme",
            "Only http:// and https:// URLs are allowed.",
        ));
    }
    if let Ok(base_parsed) = Url::parse(base_url) {
        if let (Some(target_host), Some(base_host)) =
            (normalized_host(&parsed), normalized_host(&base_parsed))
        {
            if target_host == base_host {
                return Err(validation_error(
                    "original_url",
                    "self_loop",
                    "Destination URL cannot point to this shortener's own host.",
                ));
            }
        }
    }
    Ok(trimmed.to_string())
}

fn normalize_optional_title(title: Option<String>) -> Option<String> {
    title.and_then(|value| {
        let trimmed = value.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.chars().take(200).collect())
        }
    })
}

impl Validatable for ActiveModel {
    fn validator(&self) -> Box<dyn Validate> {
        let slug = self.slug.try_as_ref().cloned().unwrap_or_default();
        let original_url = self.original_url.try_as_ref().cloned().unwrap_or_default();
        let max_clicks = self.max_clicks.try_as_ref().copied().flatten();
        Box::new(LinkValidator {
            slug,
            original_url,
            max_clicks,
        })
    }
}

#[async_trait::async_trait]
impl ActiveModelBehavior for ActiveModel {
    async fn before_save<C>(mut self, _db: &C, insert: bool) -> std::result::Result<Self, DbErr>
    where
        C: ConnectionTrait,
    {
        if let ActiveValue::Set(slug) | ActiveValue::Unchanged(slug) = &mut self.slug {
            *slug = normalize_slug(slug);
        }
        self.validate()?;
        if !insert && self.updated_at.is_unchanged() {
            self.updated_at = ActiveValue::Set(Utc::now().fixed_offset());
        }
        Ok(self)
    }
}

// Read the block list in the same query as the link. An operator can block a
// code from another process without trusting the owner's is_active flag.
fn unblocked() -> sea_orm::sea_query::Expr {
    Column::Slug.not_in_subquery(
        blocked_slugs::Entity::find()
            .select_only()
            .column(blocked_slugs::Column::Slug)
            .into_query(),
    )
}

impl Model {
    /// Compute the effective status of a link at the given UTC instant.
    #[must_use]
    pub fn status(&self, now: DateTime<Utc>) -> LinkStatus {
        if !self.is_active {
            return LinkStatus::Paused;
        }
        if self
            .expires_at
            .is_some_and(|exp| exp.with_timezone(&Utc) <= now)
        {
            return LinkStatus::Expired;
        }
        if self
            .max_clicks
            .is_some_and(|limit| self.clicks_count >= limit)
        {
            return LinkStatus::LimitReached;
        }
        LinkStatus::Active
    }

    #[must_use]
    pub fn is_available(&self, now: DateTime<Utc>) -> bool {
        self.status(now) == LinkStatus::Active
    }

    /// Find a link by slug (case-insensitive).
    ///
    /// # Errors
    /// Returns `ModelError::EntityNotFound` if no link matches.
    pub async fn find_by_slug(db: &DatabaseConnection, slug: &str) -> ModelResult<Self> {
        let normalized = normalize_slug(slug);
        Entity::find()
            .filter(Column::Slug.eq(normalized))
            .filter(unblocked())
            .one(db)
            .await?
            .ok_or_else(|| ModelError::EntityNotFound)
    }

    /// Find a link by ID ensuring it belongs to `user_id`.
    ///
    /// # Errors
    /// Returns `ModelError::EntityNotFound` when missing or owned by another user.
    pub async fn find_owned_by_id(
        db: &DatabaseConnection,
        id: i64,
        user_id: i64,
    ) -> ModelResult<Self> {
        Entity::find()
            .filter(Column::Id.eq(id))
            .filter(Column::UserId.eq(user_id))
            .filter(unblocked())
            .one(db)
            .await?
            .ok_or_else(|| ModelError::EntityNotFound)
    }

    /// Paginated list of links belonging to `user_id`, with optional search and status filters.
    ///
    /// # Errors
    /// Returns a database error if the query fails.
    pub async fn list_for_user(
        db: &DatabaseConnection,
        user_id: i64,
        search: Option<&str>,
        status_filter: Option<LinkStatus>,
        pagination: &query::PaginationQuery,
        now: DateTime<Utc>,
    ) -> Result<query::PageResponse<Self>> {
        let mut cond = Condition::all()
            .add(Column::UserId.eq(user_id))
            .add(unblocked());

        if let Some(term) = search.map(str::trim).filter(|s| !s.is_empty()) {
            let pattern = format!("%{}%", term.to_ascii_lowercase());
            cond = cond.add(
                Condition::any()
                    .add(Column::Slug.like(&pattern))
                    .add(Column::OriginalUrl.like(&pattern))
                    .add(Column::Title.like(&pattern)),
            );
        }

        let now_fixed = now.fixed_offset();
        if let Some(status) = status_filter {
            match status {
                LinkStatus::Paused => {
                    cond = cond.add(Column::IsActive.eq(false));
                }
                LinkStatus::Expired => {
                    cond = cond
                        .add(Column::IsActive.eq(true))
                        .add(Column::ExpiresAt.lte(now_fixed));
                }
                LinkStatus::LimitReached => {
                    cond = cond
                        .add(Column::IsActive.eq(true))
                        .add(
                            Condition::any()
                                .add(Column::ExpiresAt.is_null())
                                .add(Column::ExpiresAt.gt(now_fixed)),
                        )
                        .add(Column::MaxClicks.is_not_null())
                        .add(
                            sea_orm::sea_query::Expr::col(Column::ClicksCount)
                                .gte(sea_orm::sea_query::Expr::col(Column::MaxClicks)),
                        );
                }
                LinkStatus::Active => {
                    cond = cond
                        .add(Column::IsActive.eq(true))
                        .add(
                            Condition::any()
                                .add(Column::ExpiresAt.is_null())
                                .add(Column::ExpiresAt.gt(now_fixed)),
                        )
                        .add(
                            Condition::any().add(Column::MaxClicks.is_null()).add(
                                sea_orm::sea_query::Expr::col(Column::ClicksCount)
                                    .lt(sea_orm::sea_query::Expr::col(Column::MaxClicks)),
                            ),
                        );
                }
            }
        }

        let select = Entity::find().order_by_desc(Column::CreatedAt);
        query::paginate(db, select, Some(cond), pagination).await
    }

    /// Create an anonymous guest link with a random 6-character lowercase slug.
    ///
    /// # Errors
    /// Returns `ModelError::Validation` on invalid URL/self-loop or database errors.
    pub async fn create_guest(
        db: &DatabaseConnection,
        original_url: &str,
        base_url: &str,
        terms_version: String,
    ) -> ModelResult<Self> {
        let clean_url = validate_target_url(original_url, base_url)?;
        let txn = db.begin().await?;
        let slug = generate_unique_slug(&txn).await?;

        let now = Utc::now().fixed_offset();
        let link = ActiveModel {
            user_id: ActiveValue::Set(None),
            terms_version: ActiveValue::Set(Some(terms_version)),
            slug: ActiveValue::Set(slug),
            original_url: ActiveValue::Set(clean_url),
            title: ActiveValue::Set(None),
            clicks_count: ActiveValue::Set(0),
            max_clicks: ActiveValue::Set(None),
            expires_at: ActiveValue::Set(None),
            is_active: ActiveValue::Set(true),
            created_at: ActiveValue::Set(now),
            updated_at: ActiveValue::Set(now),
            ..Default::default()
        }
        .insert(&txn)
        .await?;

        txn.commit().await?;
        Ok(link)
    }

    /// Create an authenticated user's link, optionally with custom slug and constraints.
    ///
    /// # Errors
    /// Returns `ModelError::EntityAlreadyExists` (`409 Conflict`) if a custom slug is
    /// already taken or reserved, or `ModelError::Validation` (`400 Bad Request`) for invalid inputs.
    pub async fn create_for_user(
        db: &DatabaseConnection,
        user_id: i64,
        input: CreateLinkInput,
        base_url: &str,
    ) -> ModelResult<Self> {
        let clean_url = validate_target_url(&input.original_url, base_url)?;
        let txn = db.begin().await?;

        let slug = if let Some(raw_custom) = input
            .custom_slug
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            let normalized = normalize_slug(raw_custom);
            if is_reserved_slug(&normalized) {
                return Err(ModelError::EntityAlreadyExists);
            }
            if validate_slug_format(&normalized).is_err() {
                return Err(validation_error(
                    "custom_slug",
                    "invalid_slug",
                    "Custom slug must be 3-32 characters of letters, numbers, hyphens, or underscores.",
                ));
            }
            if blocked_slugs::Model::contains(&txn, &normalized).await?
                || Entity::find()
                    .filter(Column::Slug.eq(&normalized))
                    .one(&txn)
                    .await?
                    .is_some()
            {
                return Err(ModelError::EntityAlreadyExists);
            }
            normalized
        } else {
            generate_unique_slug(&txn).await?
        };

        let now = Utc::now().fixed_offset();
        let link = ActiveModel {
            user_id: ActiveValue::Set(Some(user_id)),
            slug: ActiveValue::Set(slug),
            original_url: ActiveValue::Set(clean_url),
            title: ActiveValue::Set(normalize_optional_title(input.title)),
            clicks_count: ActiveValue::Set(0),
            max_clicks: ActiveValue::Set(input.max_clicks),
            expires_at: ActiveValue::Set(input.expires_at.map(|dt| dt.fixed_offset())),
            is_active: ActiveValue::Set(true),
            created_at: ActiveValue::Set(now),
            updated_at: ActiveValue::Set(now),
            ..Default::default()
        }
        .insert(&txn)
        .await?;

        txn.commit().await?;
        Ok(link)
    }

    /// Delete a link owned by `user_id` (cascades to `clicks`).
    ///
    /// # Errors
    /// Returns `ModelError::EntityNotFound` if missing or not owned by `user_id`.
    pub async fn delete_owned(db: &DatabaseConnection, id: i64, user_id: i64) -> ModelResult<()> {
        // Owners may still erase a blocked link. Its code remains reserved.
        let deleted = Entity::delete_many()
            .filter(Column::Id.eq(id))
            .filter(Column::UserId.eq(user_id))
            .exec(db)
            .await?;
        if deleted.rows_affected == 0 {
            return Err(ModelError::EntityNotFound);
        }
        Ok(())
    }
}

impl ActiveModel {
    /// Apply mutable updates to a link. `slug` is intentionally immutable and never modified.
    ///
    /// # Errors
    /// Returns `ModelError::Validation` on invalid URL, self-loop, or non-positive `max_clicks`.
    pub async fn apply_update(
        mut self,
        db: &DatabaseConnection,
        input: UpdateLinkInput,
        base_url: &str,
    ) -> ModelResult<Model> {
        if let Some(original_url) = input.original_url {
            let clean_url = validate_target_url(&original_url, base_url)?;
            self.original_url = ActiveValue::Set(clean_url);
        }
        if let Some(title) = input.title {
            self.title = ActiveValue::Set(normalize_optional_title(title));
        }
        if let Some(is_active) = input.is_active {
            self.is_active = ActiveValue::Set(is_active);
        }
        if let Some(max_clicks) = input.max_clicks {
            self.max_clicks = ActiveValue::Set(max_clicks);
        }
        if let Some(expires_at) = input.expires_at {
            self.expires_at = ActiveValue::Set(expires_at.map(|dt| dt.fixed_offset()));
        }
        self.updated_at = ActiveValue::Set(Utc::now().fixed_offset());
        self.update(db).await.map_err(ModelError::from)
    }
}

async fn generate_unique_slug<C: ConnectionTrait>(db: &C) -> ModelResult<String> {
    for _ in 0..10 {
        let candidate = hash::random_string(RANDOM_SLUG_LENGTH).to_ascii_lowercase();
        if is_reserved_slug(&candidate) || blocked_slugs::Model::contains(db, &candidate).await? {
            continue;
        }
        if Entity::find()
            .filter(Column::Slug.eq(&candidate))
            .one(db)
            .await?
            .is_none()
        {
            return Ok(candidate);
        }
    }
    Err(ModelError::msg("failed to generate unique slug"))
}
