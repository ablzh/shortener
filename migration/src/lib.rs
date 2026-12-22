#![allow(elided_lifetimes_in_paths)]
#![allow(clippy::wildcard_imports)]
pub use sea_orm_migration::prelude::*;
mod m20220101_000001_users;

mod m20261221_021931_links;
mod m20261221_022018_clicks;
pub struct Migrator;

#[async_trait::async_trait]
impl MigratorTrait for Migrator {
    fn migrations() -> Vec<Box<dyn MigrationTrait>> {
        vec![
            Box::new(m20220101_000001_users::Migration),
            Box::new(m20261221_021931_links::Migration),
            Box::new(m20261221_022018_clicks::Migration),
            // inject-above (do not remove this comment)
        ]
    }
}
