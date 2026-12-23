use chrono::Utc;
use loco_rs::{boot::run_task, task, testing::prelude::*};
use sea_orm::{ConnectionTrait, EntityTrait};
use serial_test::serial;
use shortener::{
    app::App,
    models::{clicks, link_visitors, links},
};

#[tokio::test]
#[serial]
async fn prune_clears_idle_links_at_utc_boundary_without_resetting_lifetime_counts() {
    let boot = boot_test::<App>().await.unwrap();
    let ctx = &boot.app_context;
    seed::<App>(ctx).await.unwrap();
    ctx.db
        .execute_unprepared(
            "INSERT INTO links(id, slug, original_url, user_id, clicks_count, max_clicks)
             VALUES (1, 'idle', 'https://example.org', 1, 3, 3);
         INSERT INTO clicks(link_id, day, metric, label, total)
             VALUES (1, date('now', '-30 days'), 'device', 'mobile', 2),
                    (1, date('now', '-29 days'), 'device', 'desktop', 1);
         INSERT INTO link_visitors(link_id, visitor_hash, last_seen)
             VALUES (1, 'old', date('now', '-30 days')),
                    (1, 'keep', date('now', '-29 days'));",
        )
        .await
        .unwrap();

    let now = Utc::now();
    let stats = clicks::Model::analytics_last_30_days(&ctx.db, 1, now)
        .await
        .unwrap();
    assert_eq!((stats.total_clicks, stats.unique_visitors), (1, 1));
    assert_eq!(stats.daily_clicks[0].clicks, 1);
    for _ in 0..2 {
        run_task::<App>(
            ctx,
            Some(&"analytics:prune".to_owned()),
            &task::Vars::default(),
        )
        .await
        .unwrap();
    }
    let buckets = clicks::Entity::find().all(&ctx.db).await.unwrap();
    assert_eq!(buckets.len(), 1);
    assert_eq!(buckets[0].label, "desktop");
    let visitors = link_visitors::Entity::find().all(&ctx.db).await.unwrap();
    assert_eq!(visitors.len(), 1);
    assert_eq!(visitors[0].visitor_hash, "keep");
    let link = links::Entity::find_by_id(1)
        .one(&ctx.db)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(link.clicks_count, 3);
    assert!(!link.is_available(now));
}
