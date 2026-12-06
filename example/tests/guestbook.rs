use laravel::testing::prelude::*;

#[laravel::test]
async fn signing_the_guestbook_adds_an_entry(app: Application) {
    app.post("/guestbook")
        .form([("name", "Ada"), ("message", "Hello from a test")])
        .await
        .assert_redirect_to("/guestbook");

    app.get("/guestbook")
        .await
        .assert_inertia()
        .component("Guestbook")
        .equals("entries.0.name", "Ada")
        .equals("entries.0.message", "Hello from a test");
}

#[laravel::test]
async fn an_entry_needs_a_name_and_a_message(app: Application) {
    app.post("/guestbook")
        .form([("name", ""), ("message", "")])
        .await
        .assert_invalid(&["name", "message"]);

    app.assert_database_count("entries", 0).await;
}
