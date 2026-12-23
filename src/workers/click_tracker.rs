use chrono::{NaiveDate, Utc};
use loco_rs::prelude::*;
use serde::{Deserialize, Serialize};
use url::Url;

use crate::{
    data::settings::AppSettings,
    models::{
        clicks::{self, Visit},
        link_visitors, links,
    },
    realtime::{LinkClickedEvent, RealtimeBus, RealtimeEvent},
};

const MAX_USER_AGENT_CHARS: usize = 512;

const BOT_PATTERNS: &[&str] = &[
    "telegrambot",
    "slackbot",
    "slack-imgproxy",
    "discordbot",
    "whatsapp",
    "twitterbot",
    "facebookexternalhit",
    "facebot",
    "meta-externalagent",
    "linkedinbot",
    "googlebot",
    "adsbot-google",
    "mediapartners-google",
    "bingbot",
    "bingpreview",
    "duckduckbot",
    "yandexbot",
    "baiduspider",
    "applebot",
    "curl/",
    "wget/",
    "httpie",
    "python-requests",
    "python-urllib",
    "go-http-client",
    "okhttp",
    "headlesschrome",
    "phantomjs",
    "playwright",
    "puppeteer",
    "lighthouse",
    "selenium",
    "crawler",
    "spider",
    "bot/",
    "bot;",
    "bot)",
];

pub struct Worker {
    pub ctx: AppContext,
}

#[derive(Deserialize, Debug, Serialize)]
pub struct WorkerArgs {
    pub link_id: i64,
    pub visit: Option<Visit>,
}

/// Discard raw request data before passing the job to the background worker.
///
/// # Errors
/// Returns an error if application settings cannot be loaded or the background
/// job cannot be enqueued.
pub async fn track(
    ctx: &AppContext,
    link: &links::Model,
    client_ip: Option<&str>,
    user_agent: Option<&str>,
    referer: Option<&str>,
    day: NaiveDate,
) -> Result<()> {
    if is_bot_user_agent(user_agent) {
        return Ok(());
    }
    let link_id = link.id;
    let visit = if link.user_id.is_some() {
        let settings = AppSettings::from_context(ctx)?;
        let ua = truncate_user_agent(user_agent);
        Some(Visit {
            day,
            visitor_hash: client_ip
                .map(|ip| link_visitors::Model::visitor_hash(link_id, ip, &settings.ip_salt)),
            device_type: parse_device_type(ua.as_deref()).into(),
            browser: parse_browser(ua.as_deref()).into(),
            referer: normalize_referer(referer),
        })
    } else {
        None
    };
    Worker::perform_later(ctx, WorkerArgs { link_id, visit }).await?;
    Ok(())
}

#[async_trait]
impl BackgroundWorker<WorkerArgs> for Worker {
    fn build(ctx: &AppContext) -> Self {
        Self { ctx: ctx.clone() }
    }

    fn class_name() -> String {
        "ClickTracker".to_string()
    }

    fn tags() -> Vec<String> {
        vec!["analytics".to_string()]
    }

    async fn perform(&self, args: WorkerArgs) -> Result<()> {
        let updated_link =
            clicks::Model::record_click(&self.ctx.db, args.link_id, args.visit).await?;

        if let Some(link) = updated_link {
            if let Some(user_id) = link.user_id {
                let status = link.status(Utc::now());
                RealtimeBus::publish_from_context(
                    &self.ctx,
                    user_id,
                    RealtimeEvent::LinkClicked(LinkClickedEvent {
                        link_id: link.id,
                        clicks: link.clicks_count,
                        status,
                    }),
                );
            }
        }

        Ok(())
    }
}

#[must_use]
pub fn is_bot_user_agent(user_agent: Option<&str>) -> bool {
    let Some(raw) = user_agent.map(str::trim).filter(|s| !s.is_empty()) else {
        return false;
    };
    let lower = raw.to_ascii_lowercase();
    if lower == "curl" || lower == "wget" || lower.ends_with("bot") {
        return true;
    }
    BOT_PATTERNS.iter().any(|pattern| lower.contains(pattern))
}

#[must_use]
pub fn truncate_user_agent(user_agent: Option<&str>) -> Option<String> {
    user_agent
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.chars().take(MAX_USER_AGENT_CHARS).collect())
}

#[must_use]
pub fn parse_device_type(user_agent: Option<&str>) -> &'static str {
    let Some(ua) = user_agent else {
        return "other";
    };
    let lower = ua.to_ascii_lowercase();
    if lower.contains("ipad")
        || lower.contains("tablet")
        || lower.contains("playbook")
        || lower.contains("silk")
        || (lower.contains("android") && !lower.contains("mobile"))
    {
        return "tablet";
    }
    if lower.contains("mobile")
        || lower.contains("iphone")
        || lower.contains("ipod")
        || lower.contains("android")
        || lower.contains("blackberry")
        || lower.contains("opera mini")
        || lower.contains("iemobile")
        || lower.contains("windows phone")
    {
        return "mobile";
    }
    if lower.contains("windows")
        || lower.contains("macintosh")
        || lower.contains("mac os x")
        || lower.contains("linux")
        || lower.contains("x11")
        || lower.contains("cros")
    {
        return "desktop";
    }
    "other"
}

#[must_use]
pub fn parse_browser(user_agent: Option<&str>) -> &'static str {
    let Some(ua) = user_agent else {
        return "Other";
    };
    let lower = ua.to_ascii_lowercase();
    if lower.contains("edg/")
        || lower.contains("edge/")
        || lower.contains("edga/")
        || lower.contains("edgios/")
    {
        return "Edge";
    }
    if lower.contains("opr/") || lower.contains("opera") {
        return "Opera";
    }
    if lower.contains("firefox/") || lower.contains("fxios/") {
        return "Firefox";
    }
    if lower.contains("samsungbrowser/") {
        return "Samsung Internet";
    }
    if lower.contains("chrome/") || lower.contains("crios/") || lower.contains("chromium/") {
        return "Chrome";
    }
    if lower.contains("safari/") {
        return "Safari";
    }
    "Other"
}

#[must_use]
pub fn normalize_referer(referer: Option<&str>) -> String {
    let Some(raw) = referer.map(str::trim).filter(|s| !s.is_empty()) else {
        return "Direct".to_string();
    };
    Url::parse(raw)
        .ok()
        .filter(|url| matches!(url.scheme(), "http" | "https"))
        .and_then(|url| url.domain().map(str::to_ascii_lowercase))
        .filter(|host| host.len() <= 253)
        .unwrap_or_else(|| "Direct".to_string())
}
