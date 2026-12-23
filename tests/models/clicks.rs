use chrono::{Duration, Utc};
use migration::{Migrator, MigratorTrait};
use sea_orm::{ConnectionTrait, Database, DbBackend, EntityTrait, Statement};
use sha2::{Digest, Sha256};
use shortener::models::{
    clicks::{self, Visit},
    link_visitors, links,
};

#[tokio::test]
async fn upgrade_preserves_active_metrics_and_deduplicates_returning_visitors() {
    let db = Database::connect("sqlite::memory:").await.unwrap();
    let before = Migrator::migrations()
        .iter()
        .position(|m| m.name().ends_with("_aggregate_click_analytics"))
        .unwrap();
    Migrator::up(&db, Some(u32::try_from(before).unwrap()))
        .await
        .unwrap();

    db.execute_unprepared(
        "INSERT INTO users(id, pid, name, email, password, api_key)
             VALUES (1, 'old', 'Example', 'user@example.com', 'unused', 'unused');
         INSERT INTO links(id, slug, original_url, user_id, clicks_count)
             VALUES (1, 'owned', 'https://example.com', 1, 3),
                    (2, 'guest', 'https://example.com', NULL, 1);",
    )
    .await
    .unwrap();
    let previous = format!("{:x}", Sha256::digest("salt:203.0.113.1"));
    db.execute_raw(Statement::from_sql_and_values(
        DbBackend::Sqlite,
        "INSERT INTO clicks(link_id, clicked_at, ip_hash, user_agent, device_type, browser, referer)
         VALUES (1, datetime('now', '-30 days'), 'old', 'discard', 'mobile', 'Firefox', 'old.test'),
                (1, datetime('now', '-29 days'), ?, 'discard', 'desktop', 'Chrome', 'example.org'),
                (1, datetime('now', '-1 day'), ?, 'discard', 'desktop', 'Chrome', '192.0.2.1'),
                (2, datetime('now'), 'guest', 'discard', 'desktop', 'Chrome', 'guest.test')",
        [previous.clone().into(), previous.into()]
    )).await.unwrap();
    Migrator::up(&db, Some(1)).await.unwrap();

    let now = Utc::now();
    let stats = clicks::Model::analytics_last_30_days(&db, 1, now)
        .await
        .unwrap();
    assert_eq!((stats.total_clicks, stats.unique_visitors), (2, 1));
    assert_eq!(stats.daily_clicks[0].clicks, 1);
    assert_eq!(stats.browsers[0].clicks, 2);
    assert_eq!(stats.devices[0].clicks, 2);
    assert_eq!(stats.top_referers[0].label, "Direct");
    assert_eq!(stats.top_referers[1].label, "example.org");
    assert_eq!(clicks::Entity::find().all(&db).await.unwrap().len(), 6);
    assert_eq!(
        links::Entity::find_by_id(2)
            .one(&db)
            .await
            .unwrap()
            .unwrap()
            .clicks_count,
        1
    );

    let visit = |age| Visit {
        day: (now - Duration::days(age)).date_naive(),
        visitor_hash: Some(link_visitors::Model::visitor_hash(1, "203.0.113.1", "salt")),
        device_type: "mobile".into(),
        browser: "Safari".into(),
        referer: "Direct".into(),
    };
    for age in [0, 5, 30] {
        clicks::Model::record_click(&db, 1, Some(visit(age)))
            .await
            .unwrap();
    }
    let visitors = link_visitors::Entity::find().all(&db).await.unwrap();
    assert_eq!(visitors.len(), 1);
    assert_eq!(visitors[0].last_seen, now.date_naive().to_string());
    let stats = clicks::Model::analytics_last_30_days(&db, 1, now)
        .await
        .unwrap();
    assert_eq!((stats.total_clicks, stats.unique_visitors), (4, 1));
    assert_eq!(
        links::Entity::find_by_id(1)
            .one(&db)
            .await
            .unwrap()
            .unwrap()
            .clicks_count,
        6
    );

    db.execute_unprepared("DELETE FROM users WHERE id = 1")
        .await
        .unwrap();
    let late = clicks::Model::record_click(&db, 1, Some(visit(0)))
        .await
        .unwrap();
    assert!(late.is_none());
    assert!(link_visitors::Entity::find()
        .all(&db)
        .await
        .unwrap()
        .is_empty());
    assert!(clicks::Entity::find().all(&db).await.unwrap().is_empty());
}
