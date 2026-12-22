use std::collections::{BTreeMap, HashMap, HashSet};

use chrono::{DateTime, Days, Utc};
use loco_rs::prelude::*;
use sea_orm::{sea_query::Expr, ColumnTrait, ExprTrait, QueryFilter, QueryOrder};

pub use super::_entities::clicks::{self, ActiveModel, Column, Entity, Model};
use super::_entities::links;

pub type Clicks = Entity;

const ANALYTICS_WINDOW_DAYS: u64 = 30;
const TOP_BREAKDOWN_LIMIT: usize = 10;

#[derive(Debug, Clone)]
pub struct NewClick {
    pub link_id: i64,
    pub ip_hash: String,
    pub user_agent: Option<String>,
    pub device_type: String,
    pub browser: String,
    pub referer: String,
    pub clicked_at: DateTime<Utc>,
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

#[async_trait::async_trait]
impl ActiveModelBehavior for ActiveModel {
    async fn before_save<C>(self, _db: &C, insert: bool) -> std::result::Result<Self, DbErr>
    where
        C: ConnectionTrait,
    {
        if !insert && self.updated_at.is_unchanged() {
            let mut this = self;
            this.updated_at = ActiveValue::Set(Utc::now().fixed_offset());
            Ok(this)
        } else {
            Ok(self)
        }
    }
}

impl Model {
    /// Atomically persist a click row and increment `links.clicks_count` in one transaction,
    /// returning the updated link row (or `None` if the link was deleted before the worker ran).
    ///
    /// # Errors
    /// Returns a database error if the transaction fails.
    pub async fn record_click(
        db: &DatabaseConnection,
        input: NewClick,
    ) -> ModelResult<Option<links::Model>> {
        let txn = db.begin().await?;

        if links::Entity::find_by_id(input.link_id)
            .one(&txn)
            .await?
            .is_none()
        {
            txn.commit().await?;
            return Ok(None);
        }

        let now = Utc::now().fixed_offset();
        ActiveModel {
            link_id: ActiveValue::Set(input.link_id),
            ip_hash: ActiveValue::Set(input.ip_hash),
            user_agent: ActiveValue::Set(input.user_agent),
            device_type: ActiveValue::Set(input.device_type),
            browser: ActiveValue::Set(input.browser),
            referer: ActiveValue::Set(input.referer),
            clicked_at: ActiveValue::Set(input.clicked_at.fixed_offset()),
            created_at: ActiveValue::Set(now),
            updated_at: ActiveValue::Set(now),
            ..Default::default()
        }
        .insert(&txn)
        .await?;

        links::Entity::update_many()
            .col_expr(
                links::Column::ClicksCount,
                Expr::col(links::Column::ClicksCount).add(1),
            )
            .filter(links::Column::Id.eq(input.link_id))
            .exec(&txn)
            .await?;

        let updated_link = links::Entity::find_by_id(input.link_id).one(&txn).await?;

        txn.commit().await?;
        Ok(updated_link)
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
        let start_date = today
            .checked_sub_days(Days::new(ANALYTICS_WINDOW_DAYS - 1))
            .unwrap_or(today);
        let cutoff_utc = start_date
            .and_hms_opt(0, 0, 0)
            .map_or(now, |naive| naive.and_utc());

        // Fetch with a 1-day buffer to avoid any SQLite offset-text edge cases, then filter exactly in UTC.
        let query_since = cutoff_utc - chrono::Duration::days(1);
        let rows = Entity::find()
            .filter(Column::LinkId.eq(link_id))
            .filter(Column::ClickedAt.gte(query_since.fixed_offset()))
            .order_by_asc(Column::ClickedAt)
            .all(db)
            .await?;

        let mut daily_counts: BTreeMap<String, i64> = BTreeMap::new();
        for offset in 0..ANALYTICS_WINDOW_DAYS {
            if let Some(day) = start_date.checked_add_days(Days::new(offset)) {
                daily_counts.insert(day.format("%Y-%m-%d").to_string(), 0);
            }
        }

        let mut total_clicks: i64 = 0;
        let mut unique_ips: HashSet<String> = HashSet::new();
        let mut referer_counts: HashMap<String, i64> = HashMap::new();
        let mut device_counts: HashMap<String, i64> = HashMap::new();
        let mut browser_counts: HashMap<String, i64> = HashMap::new();

        for click in rows {
            let clicked_utc = click.clicked_at.with_timezone(&Utc);
            if clicked_utc < cutoff_utc || clicked_utc.date_naive() > today {
                continue;
            }
            total_clicks += 1;
            unique_ips.insert(click.ip_hash);

            let date_key = clicked_utc.format("%Y-%m-%d").to_string();
            if let Some(bucket) = daily_counts.get_mut(&date_key) {
                *bucket += 1;
            }

            *referer_counts.entry(click.referer).or_insert(0) += 1;
            *device_counts.entry(click.device_type).or_insert(0) += 1;
            *browser_counts.entry(click.browser).or_insert(0) += 1;
        }

        let daily_clicks = daily_counts
            .into_iter()
            .map(|(date, clicks)| DailyClickPoint { date, clicks })
            .collect();

        Ok(LinkAnalytics {
            total_clicks,
            unique_visitors: i64::try_from(unique_ips.len()).unwrap_or(i64::MAX),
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
