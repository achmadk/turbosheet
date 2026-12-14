use dashmap::DashMap;
use lazy_static::lazy_static;
use napi::bindgen_prelude::*;
use napi_derive::napi;
use std::collections::HashMap;
use std::sync::atomic::{AtomicU32, Ordering};
use tokio::sync::oneshot;

#[napi(object)]
#[derive(Clone)]
pub struct RouteRequest {
    pub url: String,
    pub method: String,
    pub headers: HashMap<String, String>,
    pub post_data: Option<Vec<u8>>,
}

#[napi(object)]
#[derive(Clone)]
pub struct RouteFulfillOptions {
    pub status: Option<u16>,
    pub headers: Option<HashMap<String, String>>,
    pub body: Option<Either<String, Vec<u8>>>,
}

#[napi(object)]
#[derive(Clone)]
pub struct RouteContinueOptions {
    /// Override target URL (URL rewrite).
    pub url: Option<String>,
    pub method: Option<String>,
    pub headers: Option<HashMap<String, String>>,
    pub post_data: Option<Vec<u8>>,
}

pub enum RouteAction {
    Fulfill(RouteFulfillOptions),
    Continue(RouteContinueOptions),
    Abort,
}

pub struct PendingRoute {
    pub request: RouteRequest,
    pub tx: Option<oneshot::Sender<RouteAction>>,
}

lazy_static! {
    static ref PENDING_ROUTES: DashMap<u32, PendingRoute> = DashMap::new();
}

static NEXT_ROUTE_ID: AtomicU32 = AtomicU32::new(1);

/// A napi class cannot cross a threadsafe function boundary, so interception
/// hands the worker a numeric id and the page exposes actions for that id.
pub fn register_route(request: RouteRequest, tx: oneshot::Sender<RouteAction>) -> u32 {
    let id = NEXT_ROUTE_ID.fetch_add(1, Ordering::Relaxed);
    PENDING_ROUTES.insert(
        id,
        PendingRoute {
            request,
            tx: Some(tx),
        },
    );
    id
}

pub fn remove_route(id: u32) {
    PENDING_ROUTES.remove(&id);
}

pub fn route_request(id: u32) -> Result<RouteRequest> {
    PENDING_ROUTES
        .get(&id)
        .map(|entry| entry.request.clone())
        .ok_or_else(|| Error::from_reason("Route not found"))
}

fn send_action(id: u32, action: RouteAction) -> Result<()> {
    {
        let Some(mut entry) = PENDING_ROUTES.get_mut(&id) else {
            return Err(Error::from_reason("Route already handled"));
        };
        let Some(tx) = entry.tx.take() else {
            return Err(Error::from_reason("Route already handled"));
        };
        let _ = tx.send(action);
    }
    PENDING_ROUTES.remove(&id);
    Ok(())
}

pub fn fulfill_route(id: u32, options: RouteFulfillOptions) -> Result<()> {
    send_action(id, RouteAction::Fulfill(options))
}

pub fn continue_route(id: u32, options: Option<RouteContinueOptions>) -> Result<()> {
    send_action(
        id,
        RouteAction::Continue(options.unwrap_or(RouteContinueOptions {
            url: None,
            method: None,
            headers: None,
            post_data: None,
        })),
    )
}

pub fn abort_route(id: u32) -> Result<()> {
    send_action(id, RouteAction::Abort)
}
