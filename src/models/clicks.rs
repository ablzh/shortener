use std::collections::{BTreeMap, HashMap};

use chrono::{DateTime, Days, NaiveDate, Utc};
use loco_rs::prelude::*;
use sea_orm::{
    sea_query::{Expr, OnConflict},
    ActiveValue::Set,
    ColumnTrait, ExprTrait, PaginatorTrait, QueryFilter,
};
use serde::{Deserialize, Serialize};

pub use super::_entities::clicks::{self, ActiveModel, Column, Entity, Model};
use super::{_entities::links, link_visitors};

pub type Clicks = Entity;

const ANALYTICS_WINDOW_DAYS: u64 = 30;
const TOP_BREAKDOWN_LIMIT: usize = 10;

fn window_start(today: NaiveDate) -> NaiveDate {
    today
        .checked_sub_days(Days::new(ANALYTICS_WINDOW_DAYS - 1))
        .unwrap_or(today)
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Visit {
    pub day: NaiveDate,
    pub visitor_hash: Option<String>,
    pub device_type: String,
    pub browser: String,
    pub referer: String,
}

#[derive(Debug, Clone)]
pub struct DailyClickPoint {
    pub date: String,
    pub clicks: i64,
}

#[derive(Debug, Clone)]
pub struct BreakdownItem {
    pub label: String,
    pub clicks: i64,
}

#[derive(Debug, Clone)]
pub struct LinkAnalytics {
    pub total_clicks: i64,
    pub unique_visitors: i64,
    pub daily_clicks: Vec<DailyClickPoint>,
    pub top_referers: Vec<BreakdownItem>,
    pub devices: Vec<BreakdownItem>,
    pub browsers: Vec<BreakdownItem>,
}

impl ActiveModelBehavior for ActiveModel {}

impl Model {
    /// Increment the lifetime counter and update independent daily breakdowns.
    /// Guests only need the counter. A deleted link cannot be recreated by a late job.
    ///
    /// # Errors
    /// Returns a database error if the transaction fails.
    pub async fn record_click(
        db: &DatabaseConnection,
        link_id: i64,
        visit: Option<Visit>,
    ) -> ModelResult<Option<links::Model>> {
        let txn = db.begin().await?;
        links::Entity::update_many()
            .col_expr(
                links::Column::ClicksCount,
                Expr::col(links::Column::ClicksCount).add(1),
            )
            .filter(links::Column::Id.eq(link_id))
            .exec(&txn)
            .await?;
        let updated = links::Entity::find_by_id(link_id).one(&txn).await?;

        let today = Utc::now().date_naive();
        if let Some(visit) = visit.filter(|v| {
            updated.as_ref().is_some_and(|link| link.user_id.is_some())
                && (window_start(today)..=today).contains(&v.day)
        }) {
            let day = visit.day.to_string();
            let buckets = [
                ("device", visit.device_type),
                ("browser", visit.browser),
                ("referer", visit.referer),
            ]
            .map(|(metric, label)| ActiveModel {
                link_id: Set(link_id),
                day: Set(day.clone()),
                metric: Set(metric.into()),
                label: Set(label),
                total: Set(1),
            });
            Entity::insert_many(buckets)
                .on_conflict(
                    OnConflict::columns([
                        Column::LinkId,
                        Column::Day,
                        Column::Metric,
                        Column::Label,
                    ])
                    .value(Column::Total, Expr::col(Column::Total).add(1))
                    .to_owned(),
                )
                .exec_without_returning(&txn)
                .await?;
            if let Some(hash) = visit.visitor_hash {
                link_visitors::Model::record(&txn, link_id, hash, day).await?;
            }
        }
        txn.commit().await?;
        Ok(updated)
    }

    /// Remove expired daily counters and visitors, including those of idle links.
    ///
    /// # Errors
    /// Returns a database error if either deletion fails.
    pub async fn prune(db: &DatabaseConnection, today: NaiveDate) -> ModelResult<()> {
        let cutoff = window_start(today).to_string();
        let txn = db.begin().await?;
        Entity::delete_many()
            .filter(Column::Day.lt(&cutoff))
            .exec(&txn)
            .await?;
        link_visitors::Entity::delete_many()
            .filter(link_visitors::Column::LastSeen.lt(cutoff))
            .exec(&txn)
            .await?;
        txn.commit().await?;
        Ok(())
    }

    /// Compute last-30-days analytics (dense UTC daily series + top breakdowns) for `link_id`.
    ///
    /// # Errors
    /// Returns a database error if the query fails.
    pub async fn analytics_last_30_days(
        db: &DatabaseConnection,
        link_id: i64,
        now: DateTime<Utc>,
    ) -> ModelResult<LinkAnalytics> {
        let today = now.date_naive();
        let start_date = window_start(today);
        let rows = Entity::find()
            .filter(Column::LinkId.eq(link_id))
            .filter(Column::Day.between(start_date.to_string(), today.to_string()))
            .all(db)
            .await?;
        let unique_visitors = link_visitors::Entity::find()
            .filter(link_visitors::Column::LinkId.eq(link_id))
            .filter(
                link_visitors::Column::LastSeen.between(start_date.to_string(), today.to_string()),
            )
            .count(db)
            .await?;

        let mut daily_counts = BTreeMap::new();
        for offset in 0..ANALYTICS_WINDOW_DAYS {
            if let Some(day) = start_date.checked_add_days(Days::new(offset)) {
                daily_counts.insert(day.to_string(), 0);
            }
        }

        let mut total_clicks = 0;
        let mut referer_counts = HashMap::new();
        let mut device_counts = HashMap::new();
        let mut browser_counts = HashMap::new();
        for row in rows {
            let counts = match row.metric.as_str() {
                // Each visit contributes exactly once to each breakdown.
                // Count only one of them towards the daily and window totals.
                "device" => {
                    total_clicks += row.total;
                    *daily_counts.entry(row.day).or_default() += row.total;
                    &mut device_counts
                }
                "browser" => &mut browser_counts,
                "referer" => &mut referer_counts,
                _ => continue,
            };
            *counts.entry(row.label).or_default() += row.total;
        }

        let daily_clicks = daily_counts
            .into_iter()
            .map(|(date, clicks)| DailyClickPoint { date, clicks })
            .collect();

        Ok(LinkAnalytics {
            total_clicks,
            unique_visitors: i64::try_from(unique_visitors).unwrap_or(i64::MAX),
            daily_clicks,
            top_referers: sort_breakdown(referer_counts, TOP_BREAKDOWN_LIMIT),
            devices: sort_breakdown(device_counts, TOP_BREAKDOWN_LIMIT),
            browsers: sort_breakdown(browser_counts, TOP_BREAKDOWN_LIMIT),
        })
    }
}

fn sort_breakdown(counts: HashMap<String, i64>, limit: usize) -> Vec<BreakdownItem> {
    let mut items: Vec<BreakdownItem> = counts
        .into_iter()
        .map(|(label, clicks)| BreakdownItem { label, clicks })
        .collect();
    items.sort_by(|a, b| b.clicks.cmp(&a.clicks).then_with(|| a.label.cmp(&b.label)));
    items.truncate(limit);
    items
}
