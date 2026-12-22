use loco_rs::schema::*;
use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, m: &SchemaManager) -> Result<(), DbErr> {
        create_table(
            m,
            "clicks",
            &[
                ("id", ColType::PkAuto),
                ("ip_hash", ColType::String),
                ("user_agent", ColType::StringNull),
                ("device_type", ColType::String),
                ("browser", ColType::String),
                ("referer", ColType::String),
                ("clicked_at", ColType::TimestampWithTimeZone),
            ],
            &[("link", "")],
        )
        .await?;

        m.create_index(
            Index::create()
                .if_not_exists()
                .name("idx-clicks-link_id-clicked_at")
                .table(Alias::new("clicks"))
                .col(Alias::new("link_id"))
                .col(Alias::new("clicked_at"))
                .to_owned(),
        )
        .await
    }

    async fn down(&self, m: &SchemaManager) -> Result<(), DbErr> {
        drop_table(m, "clicks").await
    }
}
