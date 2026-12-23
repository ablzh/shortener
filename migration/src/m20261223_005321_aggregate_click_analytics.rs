use sea_orm_migration::{
    prelude::*,
    sea_orm::{DbBackend, Statement, TransactionTrait},
};
use sha2::{Digest, Sha256};

#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, m: &SchemaManager) -> Result<(), DbErr> {
        let txn = m.get_connection().begin().await?;
        // Keep the visible UTC window, without preserving the event log or joining
        // the three breakdowns to each other or to any individual visitor.
        txn.execute_unprepared(
            "ALTER TABLE clicks RENAME TO legacy_clicks;
             CREATE TABLE clicks (
                 link_id INTEGER NOT NULL REFERENCES links(id) ON DELETE CASCADE,
                 day TEXT NOT NULL,
                 metric TEXT NOT NULL CHECK(metric IN ('device', 'browser', 'referer')),
                 label TEXT NOT NULL,
                 total INTEGER NOT NULL,
                 PRIMARY KEY (link_id, day, metric, label)
             );
             CREATE INDEX clicks_by_day ON clicks(day);
             CREATE TABLE link_visitors (
                 link_id INTEGER NOT NULL REFERENCES links(id) ON DELETE CASCADE,
                 visitor_hash TEXT NOT NULL,
                 last_seen TEXT NOT NULL,
                 PRIMARY KEY (link_id, visitor_hash)
             );
             CREATE INDEX visitors_by_day ON link_visitors(last_seen);

             CREATE TEMP VIEW recent_visits AS
             SELECT c.link_id, date(c.clicked_at) AS day, c.device_type, c.browser, c.ip_hash,
                    CASE WHEN c.referer LIKE '%:%' OR c.referer NOT GLOB '*[^0-9.]*'
                         THEN 'Direct' ELSE c.referer END AS source
             FROM legacy_clicks c JOIN links l ON l.id = c.link_id
             WHERE l.user_id IS NOT NULL
               AND date(c.clicked_at) BETWEEN date('now', '-29 days') AND date('now');

             INSERT INTO clicks SELECT link_id, day, 'device', device_type, COUNT(*)
                 FROM recent_visits GROUP BY link_id, day, device_type;
             INSERT INTO clicks SELECT link_id, day, 'browser', browser, COUNT(*)
                 FROM recent_visits GROUP BY link_id, day, browser;
             INSERT INTO clicks SELECT link_id, day, 'referer', source, COUNT(*)
                 FROM recent_visits GROUP BY link_id, day, source;",
        )
        .await?;

        // Convert the old salted hashes one link at a time. A returning visitor
        // must still count only once across the upgrade.
        let links = txn
            .query_all_raw(Statement::from_string(
                DbBackend::Sqlite,
                "SELECT DISTINCT link_id FROM recent_visits",
            ))
            .await?;
        for link in links {
            let id: i64 = link.try_get("", "link_id")?;
            let visitors = txn
                .query_all_raw(Statement::from_sql_and_values(
                    DbBackend::Sqlite,
                    "SELECT ip_hash, MAX(day) AS last_seen FROM recent_visits
                 WHERE link_id = ? GROUP BY ip_hash",
                    [id.into()],
                ))
                .await?;
            for visitor in visitors {
                let previous: String = visitor.try_get("", "ip_hash")?;
                let last_seen: String = visitor.try_get("", "last_seen")?;
                let scoped = format!("{:x}", Sha256::digest(format!("{id}:{previous}")));
                txn.execute_raw(Statement::from_sql_and_values(
                    DbBackend::Sqlite,
                    "INSERT INTO link_visitors(link_id, visitor_hash, last_seen) VALUES (?, ?, ?)",
                    [id.into(), scoped.into(), last_seen.into()],
                ))
                .await?;
            }
        }

        txn.execute_unprepared("DROP VIEW recent_visits; DROP TABLE legacy_clicks;")
            .await?;
        txn.commit().await
    }

    async fn down(&self, _m: &SchemaManager) -> Result<(), DbErr> {
        Err(DbErr::Migration(
            "Individual click events cannot be recovered from aggregates. Restore a pre-upgrade backup.".into()
        ))
    }
}
