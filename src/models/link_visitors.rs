use sea_orm::{entity::prelude::*, sea_query::OnConflict, ActiveValue::Set};
use sha2::{Digest, Sha256};

pub use super::_entities::link_visitors::{ActiveModel, Column, Entity, Model};

impl ActiveModelBehavior for ActiveModel {}

impl Model {
    /// Scope the salted IP digest to one link. The intermediate value is
    /// compatible with the legacy analytics migration and never persisted.
    #[must_use]
    pub fn visitor_hash(link_id: i64, ip: &str, salt: &str) -> String {
        let previous = Sha256::digest(format!("{salt}:{ip}"));
        format!("{:x}", Sha256::digest(format!("{link_id}:{previous:x}")))
    }

    pub(super) async fn record(
        db: &impl ConnectionTrait,
        link_id: i64,
        visitor_hash: String,
        day: String,
    ) -> Result<(), DbErr> {
        // Jobs may finish out of order, including across midnight.
        Entity::insert(ActiveModel {
            link_id: Set(link_id),
            visitor_hash: Set(visitor_hash),
            last_seen: Set(day),
        })
        .on_conflict(
            OnConflict::columns([Column::LinkId, Column::VisitorHash])
                .value(
                    Column::LastSeen,
                    Expr::cust("MAX(last_seen, excluded.last_seen)"),
                )
                .to_owned(),
        )
        .exec_without_returning(db)
        .await?;
        Ok(())
    }
}
