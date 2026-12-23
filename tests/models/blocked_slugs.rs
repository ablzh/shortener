use loco_rs::testing::prelude::*;
use serial_test::serial;
use shortener::{
    app::App,
    models::{blocked_slugs, links},
};

#[tokio::test]
#[serial]
async fn moderation_is_idempotent_and_does_not_change_the_destination() {
    let boot = boot_test::<App>().await.unwrap();
    let db = &boot.app_context.db;
    let link = links::Model::create_guest(
        db,
        "https://example.com",
        "http://localhost",
        shortener::controllers::TERMS_VERSION.into(),
    )
    .await
    .unwrap();
    let code = link.slug.to_uppercase();
    assert!(blocked_slugs::Model::set_blocked(db, "invalid/url", true)
        .await
        .is_err());
    for blocked in [true, true, false, false] {
        blocked_slugs::Model::set_blocked(db, &code, blocked)
            .await
            .unwrap();
        assert_eq!(
            links::Model::find_by_slug(db, &link.slug).await.is_err(),
            blocked
        );
    }
    assert_eq!(
        links::Model::find_by_slug(db, &link.slug).await.unwrap(),
        link
    );
}
