use laravel::inertia::{self, Page, props};
use laravel::model::create;
use laravel::prelude::*;

use crate::models::Entry;

#[laravel::input(fills = Entry)]
#[validate(anyone)]
pub struct NewEntry {
    #[validate(required, max_length(60))]
    pub name: String,
    #[validate(required, max_length(500))]
    pub message: String,
}

pub async fn index() -> laravel::Result<Page> {
    let entries = Entry::query().order_by(Entry::id.desc()).limit(50).get().await?;

    Ok(inertia::render("Guestbook", props! { entries }))
}

pub async fn store(Valid(input): Valid<NewEntry>) -> laravel::Result<Redirect> {
    create!(Entry { ..input }).await?;

    Ok(redirect!(index))
}
