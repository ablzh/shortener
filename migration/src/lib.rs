#![allow(elided_lifetimes_in_paths)]
#![allow(clippy::wildcard_imports)]
pub use sea_orm_migration::prelude::*;
mod m20220101_000001_users;

mod m20261221_021931_links;
mod m20261221_022018_clicks;
mod m20261222_014034_add_email_verification_attempts_to_users;
mod m20261223_004336_delete_owned_links_with_account;
mod m20261223_004501_blocked_slugs;
mod m20261223_005321_aggregate_click_analytics;
mod m20261223_023104_record_terms_acceptance;
pub struct Migrator;

#[async_trait::async_trait]
impl MigratorTrait for Migrator {
    fn migrations() -> Vec<Box<dyn MigrationTrait>> {
        vec![
            Box::new(m20220101_000001_users::Migration),
            Box::new(m20261221_021931_links::Migration),
            Box::new(m20261221_022018_clicks::Migration),
            Box::new(m20261222_014034_add_email_verification_attempts_to_users::Migration),
            Box::new(m20261223_004336_delete_owned_links_with_account::Migration),
            Box::new(m20261223_004501_blocked_slugs::Migration),
            Box::new(m20261223_005321_aggregate_click_analytics::Migration),
            Box::new(m20261223_023104_record_terms_acceptance::Migration),
            // inject-above (do not remove this comment)
        ]
    }
}
