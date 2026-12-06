use laravel::model::{Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

/// A signature in the guestbook.
#[model]
pub struct Entry {
    pub id: i64,
    pub name: String,
    pub message: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[factory(Entry)]
pub struct EntryFactory;

impl EntryFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Entry> {
        create!(Entry {
            name: fake.name(),
            message: fake.sentence(),
        })
    }
}
