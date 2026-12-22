use std::sync::Arc;

use axum::response::sse::Event;
use loco_rs::app::AppContext;
use serde::{Deserialize, Serialize};
use tokio::sync::{broadcast, watch};
use ts_rs::TS;

use crate::{dtos::links::LinkResponse, models::links::LinkStatus};

/// Default per-subscriber broadcast buffer size before emitting a `resync` event.
pub const DEFAULT_CHANNEL_CAPACITY: usize = 256;

/// Payload for `link.clicked` events carrying the authoritative DB click count and status.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, TS)]
#[ts(export, export_to = "../frontend/src/bindings/")]
pub struct LinkClickedEvent {
    #[ts(type = "number")]
    pub link_id: i64,
    #[ts(type = "number")]
    pub clicks: i64,
    pub status: LinkStatus,
}

/// Payload for `link.deleted` events.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, TS)]
#[ts(export, export_to = "../frontend/src/bindings/")]
pub struct LinkDeletedEvent {
    #[ts(type = "number")]
    pub link_id: i64,
}

/// Payload for `resync` events emitted when a subscriber lags behind the broadcast buffer.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, TS)]
#[ts(export, export_to = "../frontend/src/bindings/")]
pub struct ResyncEvent {
    pub reason: String,
}

/// Domain events delivered to a link owner's SSE stream.
#[derive(Debug, Clone)]
pub enum RealtimeEvent {
    LinkCreated(LinkResponse),
    LinkUpdated(LinkResponse),
    LinkDeleted(LinkDeletedEvent),
    LinkClicked(LinkClickedEvent),
    Resync(ResyncEvent),
}

impl RealtimeEvent {
    #[must_use]
    pub const fn event_name(&self) -> &'static str {
        match self {
            Self::LinkCreated(_) => "link.created",
            Self::LinkUpdated(_) => "link.updated",
            Self::LinkDeleted(_) => "link.deleted",
            Self::LinkClicked(_) => "link.clicked",
            Self::Resync(_) => "resync",
        }
    }

    /// Encode this event as an Axum SSE [`Event`].
    ///
    /// # Errors
    /// Returns an [`axum::Error`] if JSON serialization fails.
    pub fn to_sse_event(&self) -> Result<Event, axum::Error> {
        let builder = Event::default().event(self.event_name());
        match self {
            Self::LinkCreated(link) | Self::LinkUpdated(link) => builder.json_data(link),
            Self::LinkDeleted(payload) => builder.json_data(payload),
            Self::LinkClicked(payload) => builder.json_data(payload),
            Self::Resync(payload) => builder.json_data(payload),
        }
    }
}

#[derive(Debug, Clone)]
struct UserEventEnvelope {
    user_id: i64,
    event: RealtimeEvent,
}

struct RealtimeBusInner {
    tx: broadcast::Sender<UserEventEnvelope>,
    shutdown: watch::Sender<bool>,
}

/// Thin in-memory pub/sub event bus backed by [`tokio::sync::broadcast`].
///
/// Stored in Loco's [`loco_rs::app::SharedStore`] so HTTP handlers and
/// in-process background workers share one instance. Replace the internals
/// with Postgres `LISTEN/NOTIFY` or Redis pub/sub later without changing callers.
#[derive(Clone)]
pub struct RealtimeBus {
    inner: Arc<RealtimeBusInner>,
}

impl Default for RealtimeBus {
    fn default() -> Self {
        Self::new(DEFAULT_CHANNEL_CAPACITY)
    }
}

impl RealtimeBus {
    /// Create a bus whose broadcast channel retains up to `capacity` events per subscriber.
    #[must_use]
    pub fn new(capacity: usize) -> Self {
        let (tx, _) = broadcast::channel(capacity.max(1));
        let (shutdown, _) = watch::channel(false);
        Self {
            inner: Arc::new(RealtimeBusInner { tx, shutdown }),
        }
    }

    /// Fetch the shared [`RealtimeBus`] from Loco's [`AppContext`].
    #[must_use]
    pub fn from_context(ctx: &AppContext) -> Option<Self> {
        ctx.shared_store.get::<Self>()
    }

    /// Publish an event scoped strictly to `user_id`.
    ///
    /// Non-blocking and infallible: returns the number of active subscribers
    /// (or `0` when nobody is currently connected).
    pub fn publish(&self, user_id: i64, event: RealtimeEvent) -> usize {
        self.inner
            .tx
            .send(UserEventEnvelope { user_id, event })
            .unwrap_or(0)
    }

    /// Convenience helper for handlers and workers holding an [`AppContext`].
    pub fn publish_from_context(ctx: &AppContext, user_id: i64, event: RealtimeEvent) {
        if let Some(bus) = Self::from_context(ctx) {
            let _ = bus.publish(user_id, event);
        }
    }

    /// Create a user-scoped subscription that filters events server-side before delivery.
    #[must_use]
    pub fn subscribe_for_user(&self, user_id: i64) -> UserEventSubscription {
        UserEventSubscription {
            user_id,
            rx: self.inner.tx.subscribe(),
            shutdown_rx: self.inner.shutdown.subscribe(),
        }
    }

    /// Signal all open SSE subscriptions to close cleanly on server shutdown.
    pub fn shutdown(&self) {
        let _ = self.inner.shutdown.send(true);
    }
}

/// Server-side filtered event stream for a single authenticated user.
pub struct UserEventSubscription {
    user_id: i64,
    rx: broadcast::Receiver<UserEventEnvelope>,
    shutdown_rx: watch::Receiver<bool>,
}

impl UserEventSubscription {
    /// Wait for the next event belonging to `self.user_id`, or `None` when shut down.
    pub async fn next_event(&mut self) -> Option<RealtimeEvent> {
        if *self.shutdown_rx.borrow() {
            return None;
        }

        loop {
            tokio::select! {
                biased;
                changed = self.shutdown_rx.changed() => {
                    if changed.is_err() || *self.shutdown_rx.borrow() {
                        return None;
                    }
                }
                received = self.rx.recv() => {
                    match received {
                        Ok(envelope) if envelope.user_id == self.user_id => {
                            return Some(envelope.event);
                        }
                        Ok(_) => {
                            // Strictly ignore events belonging to other users.
                        }
                        Err(broadcast::error::RecvError::Lagged(skipped)) => {
                            tracing::debug!(
                                user_id = self.user_id,
                                skipped,
                                "realtime SSE subscriber lagged; emitting resync"
                            );
                            return Some(RealtimeEvent::Resync(ResyncEvent {
                                reason: format!("lagged:{skipped}"),
                            }));
                        }
                        Err(broadcast::error::RecvError::Closed) => {
                            return None;
                        }
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn filters_events_strictly_by_user_id() {
        let bus = RealtimeBus::new(16);
        let mut sub_a = bus.subscribe_for_user(10);
        let mut sub_b = bus.subscribe_for_user(20);

        bus.publish(
            10,
            RealtimeEvent::LinkDeleted(LinkDeletedEvent { link_id: 1 }),
        );
        bus.publish(
            20,
            RealtimeEvent::LinkClicked(LinkClickedEvent {
                link_id: 2,
                clicks: 5,
                status: LinkStatus::Active,
            }),
        );
        bus.publish(
            10,
            RealtimeEvent::LinkClicked(LinkClickedEvent {
                link_id: 3,
                clicks: 1,
                status: LinkStatus::LimitReached,
            }),
        );

        let first_a = sub_a.next_event().await.expect("user A event 1");
        assert_eq!(first_a.event_name(), "link.deleted");

        let second_a = sub_a.next_event().await.expect("user A event 2");
        assert_eq!(second_a.event_name(), "link.clicked");

        let first_b = sub_b.next_event().await.expect("user B event 1");
        match first_b {
            RealtimeEvent::LinkClicked(ev) => {
                assert_eq!(ev.link_id, 2);
                assert_eq!(ev.clicks, 5);
                assert_eq!(ev.status, LinkStatus::Active);
            }
            other => panic!("expected link.clicked for user B, got {other:?}"),
        }
    }

    #[tokio::test]
    async fn emits_resync_when_subscriber_lags() {
        let bus = RealtimeBus::new(2);
        let mut sub = bus.subscribe_for_user(42);

        for i in 1..=6 {
            bus.publish(
                42,
                RealtimeEvent::LinkClicked(LinkClickedEvent {
                    link_id: 100,
                    clicks: i,
                    status: LinkStatus::Active,
                }),
            );
        }

        let event = sub.next_event().await.expect("resync event");
        match event {
            RealtimeEvent::Resync(payload) => {
                assert!(payload.reason.starts_with("lagged:"));
            }
            other => panic!("expected resync event after lag, got {other:?}"),
        }
    }

    #[tokio::test]
    async fn shutdown_terminates_active_subscriptions() {
        let bus = RealtimeBus::new(8);
        let mut sub = bus.subscribe_for_user(1);
        bus.shutdown();
        assert!(sub.next_event().await.is_none());
    }
}
