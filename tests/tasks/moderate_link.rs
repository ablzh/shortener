use loco_rs::{boot::run_task, task, testing::prelude::*};
use serial_test::serial;
use shortener::{app::App, dtos::links::LinkResponse};

#[tokio::test]
#[serial]
async fn operator_blocks_and_restores_guest_link_on_all_public_routes() {
    request::<App, _, _>(|request, ctx| async move {
        let link = request
            .post("/api/links")
            .json(&serde_json::json!({
                "accepted_terms_version": shortener::controllers::TERMS_VERSION,
                "original_url": "https://example.com/private"
            }))
            .await
            .json::<LinkResponse>();
        for (action, expected) in [("block", [404, 404, 404]), ("unblock", [302, 200, 200])] {
            let vars = task::Vars::from_cli_args(vec![
                ("action".into(), action.to_string()),
                ("slug".into(), link.slug.to_uppercase()),
            ]);
            run_task::<App>(&ctx, Some(&"link:moderate".to_owned()), &vars)
                .await
                .unwrap();
            let paths = [
                format!("/s/{}", link.slug),
                format!("/qr/{}", link.slug),
                format!("/api/links/{}/preview", link.slug),
            ];
            for (path, status) in paths.iter().zip(expected) {
                let response = request.get(path).await;
                assert_eq!(response.status_code(), status);
                if action == "block" {
                    assert!(!response.text().contains("example.com"));
                    assert!(response.headers().get("location").is_none());
                }
            }
        }
    })
    .await;
}
