use loco_rs::prelude::*;
use sea_orm::SelectExt;

pub use super::_entities::blocked_slugs::{ActiveModel, Column, Entity, Model};
use super::links;

impl ActiveModelBehavior for ActiveModel {}

impl Model {
    /// Reserve the code independently of the link, including after deletion.
    ///
    /// # Errors
    /// Returns an error on an invalid code or database failure.
    pub async fn set_blocked(db: &DatabaseConnection, raw: &str, blocked: bool) -> ModelResult<()> {
        let slug = links::normalize_slug(raw);
        links::validate_slug_format(&slug).map_err(|_| ModelError::msg("Invalid short code"))?;
        if blocked {
            Entity::insert(ActiveModel {
                slug: Set(slug),
                ..Default::default()
            })
            .on_conflict_do_nothing_on([Column::Slug])
            .exec(db)
            .await?;
        } else {
            Entity::delete_many()
                .filter(Column::Slug.eq(slug))
                .exec(db)
                .await?;
        }
        Ok(())
    }

    pub(super) async fn contains<C: ConnectionTrait>(db: &C, slug: &str) -> ModelResult<bool> {
        Ok(Entity::find()
            .filter(Column::Slug.eq(slug))
            .exists(db)
            .await?)
    }
}
