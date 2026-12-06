use laravel::db::seeder;
use laravel::model::create;

use crate::models::{Entry, User};

#[seeder(default, without_events)]
pub async fn database() -> laravel::Result<()> {
    // User::factory().count(10).create().await?;

    create!(User::factory() {
        name: "Test User",
        email: "test@example.com",
    })
    .await?;

    create!(Entry {
        name: "laravel-rust-wasm",
        message: "This guestbook runs directly in your browser. Sign it: the entry goes into a SQLite database in your browser.",
    })
    .await?;

    Ok(())
}
