use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, m: &SchemaManager) -> Result<(), DbErr> {
        // Run before SQLite applies SET NULL. Rebuilding links to change the
        // foreign key would also require rebuilding its dependent click table.
        m.get_connection()
            .execute_unprepared(
                "CREATE TRIGGER delete_owned_links BEFORE DELETE ON users
                 BEGIN
                   DELETE FROM links WHERE user_id = OLD.id;
                 END",
            )
            .await?;
        Ok(())
    }

    async fn down(&self, m: &SchemaManager) -> Result<(), DbErr> {
        m.get_connection()
            .execute_unprepared("DROP TRIGGER delete_owned_links")
            .await?;
        Ok(())
    }
}
