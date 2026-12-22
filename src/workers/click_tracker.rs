use std::fmt::Write as _;

use chrono::{DateTime, Utc};
use loco_rs::prelude::*;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use url::Url;

use crate::{
    data::settings::AppSettings,
    models::clicks::{self, NewClick},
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
    pub client_ip: Option<String>,
    pub user_agent: Option<String>,
    pub referer: Option<String>,
    pub clicked_at: DateTime<Utc>,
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
        if is_bot_user_agent(args.user_agent.as_deref()) {
            tracing::debug!(
                link_id = args.link_id,
                user_agent = args.user_agent.as_deref().unwrap_or(""),
                "skipping analytics for bot or preview crawler"
            );
            return Ok(());
        }

        let settings = AppSettings::from_context(&self.ctx)?;
        let ip_hash = hash_ip(args.client_ip.as_deref(), &settings.ip_salt);
        let user_agent = truncate_user_agent(args.user_agent.as_deref());
        let device_type = parse_device_type(user_agent.as_deref()).to_string();
        let browser = parse_browser(user_agent.as_deref()).to_string();
        let referer = normalize_referer(args.referer.as_deref());

        let updated_link = clicks::Model::record_click(
            &self.ctx.db,
            NewClick {
                link_id: args.link_id,
                ip_hash,
                user_agent,
                device_type,
                browser,
                referer,
                clicked_at: args.clicked_at,
            },
        )
        .await?;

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
pub fn hash_ip(ip: Option<&str>, salt: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(salt.as_bytes());
    hasher.update(b":");
    hasher.update(ip.unwrap_or("unknown").as_bytes());
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(digest.len() * 2);
    for byte in digest {
        let _ = write!(&mut hex, "{byte:02x}");
    }
    hex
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
        .and_then(|url| url.host_str().map(str::to_ascii_lowercase))
        .filter(|host| !host.is_empty())
        .unwrap_or_else(|| "Direct".to_string())
}
