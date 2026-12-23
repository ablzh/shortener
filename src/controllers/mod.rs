pub mod auth;

pub mod links;

pub mod realtime;

pub mod redirect;

pub const TERMS_VERSION: &str = "2026-12-23";

fn require_terms(version: Option<String>) -> loco_rs::Result<String> {
    match version {
        Some(v) if v == TERMS_VERSION => Ok(v),
        _ => loco_rs::prelude::bad_request("Please review and accept the current Terms of Use."),
    }
}
