use chrono::{DateTime, Utc};
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use ts_rs::TS;

use crate::models::{
    clicks::{
        BreakdownItem as ModelBreakdownItem, DailyClickPoint as ModelDailyClickPoint, LinkAnalytics,
    },
    links::{self, LinkStatus},
};

/// Distinguishes omitted fields from explicit `null` in JSON `PATCH` requests.
#[derive(Debug, Clone, Default)]
pub enum PatchField<T> {
    #[default]
    Missing,
    Null,
    Value(T),
}

impl<T> PatchField<T> {
    #[allow(clippy::option_option)]
    #[must_use]
    pub fn into_option(self) -> Option<Option<T>> {
        match self {
            Self::Missing => None,
            Self::Null => Some(None),
            Self::Value(v) => Some(Some(v)),
        }
    }
}

impl<'de, T: Deserialize<'de>> Deserialize<'de> for PatchField<T> {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        Ok(match Option::<T>::deserialize(deserializer)? {
            Some(v) => Self::Value(v),
            None => Self::Null,
        })
    }
}

impl<T: Serialize> Serialize for PatchField<T> {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        match self {
            Self::Missing | Self::Null => serializer.serialize_none(),
            Self::Value(v) => serializer.serialize_some(v),
        }
    }
}

#[derive(Debug, Clone, Deserialize, Serialize, TS)]
#[ts(export, export_to = "../frontend/src/bindings/")]
pub struct CreateLinkRequest {
    pub original_url: String,
    #[ts(optional)]
    pub accepted_terms_version: Option<String>,
    #[serde(default)]
    #[ts(optional = nullable)]
    pub custom_slug: Option<String>,
    #[serde(default)]
    #[ts(optional = nullable)]
    pub title: Option<String>,
    #[serde(default)]
    #[ts(optional = nullable, type = "number | null")]
    pub max_clicks: Option<i64>,
    #[serde(default)]
    #[ts(optional = nullable)]
    pub expires_at: Option<DateTime<Utc>>,
}

impl CreateLinkRequest {
    #[must_use]
    pub const fn has_authenticated_only_fields(&self) -> bool {
        self.custom_slug.is_some()
            || self.title.is_some()
            || self.max_clicks.is_some()
            || self.expires_at.is_some()
    }
}

#[derive(Debug, Clone, Default, Deserialize, Serialize, TS)]
#[ts(export, export_to = "../frontend/src/bindings/")]
pub struct UpdateLinkRequest {
    #[serde(default)]
    #[ts(optional)]
    pub original_url: Option<String>,
    #[serde(default)]
    #[ts(optional, type = "string | null")]
    pub title: PatchField<String>,
    #[serde(default)]
    #[ts(optional)]
    pub is_active: Option<bool>,
    #[serde(default)]
    #[ts(optional, type = "number | null")]
    pub max_clicks: PatchField<i64>,
    #[serde(default)]
    #[ts(optional, type = "string | null")]
    pub expires_at: PatchField<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../frontend/src/bindings/")]
pub struct LinkResponse {
    #[ts(type = "number")]
    pub id: i64,
    pub slug: String,
    pub short_url: String,
    pub qr_url: String,
    pub original_url: String,
    pub title: Option<String>,
    #[ts(type = "number")]
    pub clicks_count: i64,
    #[ts(type = "number | null")]
    pub max_clicks: Option<i64>,
    pub expires_at: Option<DateTime<Utc>>,
    pub is_active: bool,
    pub status: LinkStatus,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl LinkResponse {
    #[must_use]
    pub fn from_model(link: &links::Model, base_url: &str, now: DateTime<Utc>) -> Self {
        let base = base_url.trim_end_matches('/');
        Self {
            id: link.id,
            slug: link.slug.clone(),
            short_url: format!("{base}/s/{}", link.slug),
            qr_url: format!("{base}/qr/{}", link.slug),
            original_url: link.original_url.clone(),
            title: link.title.clone(),
            clicks_count: link.clicks_count,
            max_clicks: link.max_clicks,
            expires_at: link.expires_at.map(|dt| dt.with_timezone(&Utc)),
            is_active: link.is_active,
            status: link.status(now),
            created_at: link.created_at.with_timezone(&Utc),
            updated_at: link.updated_at.with_timezone(&Utc),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../frontend/src/bindings/")]
pub struct LinkPreviewResponse {
    pub slug: String,
    pub original_url: String,
    pub title: Option<String>,
    pub status: LinkStatus,
    pub is_active: bool,
    pub is_available: bool,
}

impl LinkPreviewResponse {
    #[must_use]
    pub fn from_model(link: &links::Model, now: DateTime<Utc>) -> Self {
        let status = link.status(now);
        Self {
            slug: link.slug.clone(),
            original_url: link.original_url.clone(),
            title: link.title.clone(),
            status,
            is_active: link.is_active,
            is_available: status == LinkStatus::Active,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../frontend/src/bindings/")]
pub struct DailyClickPoint {
    pub date: String,
    #[ts(type = "number")]
    pub clicks: i64,
}

impl From<ModelDailyClickPoint> for DailyClickPoint {
    fn from(value: ModelDailyClickPoint) -> Self {
        Self {
            date: value.date,
            clicks: value.clicks,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../frontend/src/bindings/")]
pub struct BreakdownItem {
    pub label: String,
    #[ts(type = "number")]
    pub clicks: i64,
}

impl From<ModelBreakdownItem> for BreakdownItem {
    fn from(value: ModelBreakdownItem) -> Self {
        Self {
            label: value.label,
            clicks: value.clicks,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../frontend/src/bindings/")]
pub struct LinkAnalyticsResponse {
    pub link: LinkResponse,
    #[ts(type = "number")]
    pub total_clicks: i64,
    #[ts(type = "number")]
    pub unique_visitors: i64,
    pub daily_clicks: Vec<DailyClickPoint>,
    pub top_referers: Vec<BreakdownItem>,
    pub devices: Vec<BreakdownItem>,
    pub browsers: Vec<BreakdownItem>,
}

impl LinkAnalyticsResponse {
    #[must_use]
    pub fn from_parts(
        link: &links::Model,
        analytics: LinkAnalytics,
        base_url: &str,
        now: DateTime<Utc>,
    ) -> Self {
        Self {
            link: LinkResponse::from_model(link, base_url, now),
            total_clicks: analytics.total_clicks,
            unique_visitors: analytics.unique_visitors,
            daily_clicks: analytics.daily_clicks.into_iter().map(Into::into).collect(),
            top_referers: analytics.top_referers.into_iter().map(Into::into).collect(),
            devices: analytics.devices.into_iter().map(Into::into).collect(),
            browsers: analytics.browsers.into_iter().map(Into::into).collect(),
        }
    }
}
