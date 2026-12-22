use loco_rs::schema::*;
use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, m: &SchemaManager) -> Result<(), DbErr> {
        create_table(
            m,
            "links",
            &[
                ("id", ColType::PkAuto),
                ("slug", ColType::StringUniq),
                ("original_url", ColType::Text),
                ("title", ColType::StringNull),
                ("clicks_count", ColType::BigIntegerWithDefault(0)),
                ("max_clicks", ColType::BigIntegerNull),
                ("expires_at", ColType::TimestampWithTimeZoneNull),
                ("is_active", ColType::BooleanWithDefault(true)),
            ],
            &[("user?", "")],
        )
        .await?;

        m.create_index(
            Index::create()
                .if_not_exists()
                .name("idx-links-user_id")
                .table(Alias::new("links"))
                .col(Alias::new("user_id"))
                .to_owned(),
        )
        .await
    }

    async fn down(&self, m: &SchemaManager) -> Result<(), DbErr> {
        drop_table(m, "links").await
    }
}
