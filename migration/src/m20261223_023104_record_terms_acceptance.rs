use loco_rs::schema::*;
use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, m: &SchemaManager) -> Result<(), DbErr> {
        add_column(m, "users", "terms_version", ColType::StringNull).await?;
        add_column(
            m,
            "users",
            "terms_accepted_at",
            ColType::TimestampWithTimeZoneNull,
        )
        .await?;
        // The guest accepts the terms when the link is created.
        add_column(m, "links", "terms_version", ColType::StringNull).await?;
        Ok(())
    }

    async fn down(&self, m: &SchemaManager) -> Result<(), DbErr> {
        remove_column(m, "links", "terms_version").await?;
        remove_column(m, "users", "terms_version").await?;
        remove_column(m, "users", "terms_accepted_at").await?;
        Ok(())
    }
}
