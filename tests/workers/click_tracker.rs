use loco_rs::{bgworker::BackgroundWorker, testing::prelude::*};
use sea_orm::{ColumnTrait, EntityTrait, QueryFilter};
use serial_test::serial;
use shortener::{
    app::App,
    models::{_entities::clicks, link_visitors, links},
    workers::click_tracker::{
        is_bot_user_agent, normalize_referer, parse_browser, parse_device_type, Worker, WorkerArgs,
    },
};

#[test]
fn parses_user_agents_bots_referers_and_salted_ip_hash() {
    assert!(is_bot_user_agent(Some("TelegramBot (like TwitterBot)")));
    assert!(is_bot_user_agent(Some("curl/8.4.0")));
    assert!(is_bot_user_agent(Some("HeadlessChrome/120.0")));
    assert!(!is_bot_user_agent(Some(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"
    )));
    assert!(!is_bot_user_agent(None));

    assert_eq!(
        parse_device_type(Some("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)")),
        "tablet"
    );
    assert_eq!(
        parse_device_type(Some(
            "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"
        )),
        "mobile"
    );
    assert_eq!(
        parse_device_type(Some("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")),
        "desktop"
    );
    assert_eq!(
        parse_browser(Some("Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36 Edg/131.0")),
        "Edge"
    );
    assert_eq!(
        parse_browser(Some("Mozilla/5.0 Gecko/20100101 Firefox/133.0")),
        "Firefox"
    );

    assert_eq!(
        normalize_referer(Some("https://GitHub.com/loco-rs/loco")),
        "github.com"
    );
    assert_eq!(normalize_referer(None), "Direct");
    assert_eq!(normalize_referer(Some("not-a-url")), "Direct");

    for raw in [
        "ftp://example.com",
        "https://127.0.0.1/",
        "https://[2001:db8::1]:8080",
    ] {
        assert_eq!(normalize_referer(Some(raw)), "Direct");
    }
    assert_eq!(
        normalize_referer(Some("https://name:pass@example.com:8443/p?q=secret#frag")),
        "example.com"
    );

    let h1 = link_visitors::Model::visitor_hash(1, "203.0.113.1", "salt-a");
    let h2 = link_visitors::Model::visitor_hash(1, "203.0.113.1", "salt-b");
    let h3 = link_visitors::Model::visitor_hash(2, "203.0.113.1", "salt-a");
    assert_ne!(h1, h3);
    assert_eq!(h1.len(), 64);
    assert_ne!(h1, h2);
    assert!(!h1.contains("203.0.113.1"));
}

#[tokio::test]
#[serial]
async fn guest_jobs_only_increment_the_lifetime_count() {
    let boot = boot_test::<App>().await.unwrap();
    let link = links::Model::create_guest(
        &boot.app_context.db,
        "https://example.com/worker-test",
        "http://localhost:5150",
        shortener::controllers::TERMS_VERSION.into(),
    )
    .await
    .unwrap();

    Worker::perform_later(
        &boot.app_context,
        WorkerArgs {
            link_id: link.id,
            visit: None,
        },
    )
    .await
    .unwrap();

    let rows = clicks::Entity::find()
        .filter(clicks::Column::LinkId.eq(link.id))
        .all(&boot.app_context.db)
        .await
        .unwrap();
    assert!(rows.is_empty());
    assert!(link_visitors::Entity::find()
        .all(&boot.app_context.db)
        .await
        .unwrap()
        .is_empty());

    let refreshed = links::Model::find_by_slug(&boot.app_context.db, &link.slug)
        .await
        .unwrap();
    assert_eq!(refreshed.clicks_count, 1);
}
