use chrono::Utc;
use loco_rs::prelude::*;

use crate::models::clicks;

pub struct PruneAnalytics;

#[async_trait]
impl Task for PruneAnalytics {
    fn task(&self) -> TaskInfo {
        TaskInfo {
            name: "analytics:prune".into(),
            detail: "Delete daily breakdowns and visitor data outside the 30-day UTC window".into(),
        }
    }

    async fn run(&self, ctx: &AppContext, _vars: &task::Vars) -> Result<()> {
        clicks::Model::prune(&ctx.db, Utc::now().date_naive()).await?;
        Ok(())
    }
}
