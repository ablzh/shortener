use loco_rs::prelude::*;

use crate::models::blocked_slugs;

pub struct ModerateLink;

#[async_trait]
impl Task for ModerateLink {
    fn task(&self) -> TaskInfo {
        TaskInfo {
            name: "link:moderate".into(),
            detail: "Block or unblock a short code, including guest links. Usage: link:moderate slug:<code> action:block|unblock".into(),
        }
    }

    async fn run(&self, ctx: &AppContext, vars: &task::Vars) -> Result<()> {
        let slug = vars.cli_arg("slug")?;
        let blocked = match vars.cli_arg("action")? {
            "block" => true,
            "unblock" => false,
            _ => return Err(Error::string("Use action:block or action:unblock")),
        };
        blocked_slugs::Model::set_blocked(&ctx.db, slug, blocked).await?;
        println!(
            "Short code {}.",
            if blocked { "blocked" } else { "unblocked" }
        );
        Ok(())
    }
}
