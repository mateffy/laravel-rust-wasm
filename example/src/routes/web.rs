use laravel::http::middleware::PreventRequestForgery;
use laravel::prelude::*;

use crate::http::handlers::{entries, welcome};

pub fn routes(route: &mut Router) {
    route.get("/", welcome::show);
    route.get("/guestbook", entries::index);
    route.post("/guestbook", entries::store);

    route
        .fallback(async || laravel::abort(404))
        .without_middleware::<PreventRequestForgery>();
}
