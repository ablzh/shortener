use loco_rs::prelude::*;
use serde::Deserialize;

#[derive(Debug, Clone, Deserialize)]
pub struct AppSettings {
    pub base_url: String,
    pub ip_salt: String,
    pub mail_from: String,
}

impl AppSettings {
    /// Load and normalize application settings from Loco's `settings:` YAML block.
    ///
    /// # Errors
    /// Returns an error if the `settings:` block is missing required fields or malformed.
    pub fn from_context(ctx: &AppContext) -> Result<Self> {
        let mut settings = ctx.config.settings::<Self>()?;
        settings.base_url = settings.base_url.trim_end_matches('/').to_string();
        settings.mail_from = settings.mail_from.trim().to_string();
        Ok(settings)
    }
}
