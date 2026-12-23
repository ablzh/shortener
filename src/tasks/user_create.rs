use loco_rs::prelude::*;

use crate::{
    data::settings::AppSettings,
    mailers::auth::AuthMailer,
    models::{_entities::users, users::RegisterParams},
};

pub struct UserCreate;
#[async_trait]
impl Task for UserCreate {
    fn task(&self) -> TaskInfo {
        TaskInfo {
            name: "user:create".to_string(),
            detail: "Create a new user with email, name, and password. Sends welcome email and sets up email verification.\nUsage:\ncargo run task user:create email:user@example.com name:\"John Doe\" password:\"securepassword\"".to_string(),
        }
    }
    async fn run(&self, app_context: &AppContext, vars: &task::Vars) -> Result<()> {
        let email = vars
            .cli_arg("email")
            .map_err(|_| Error::string("email is mandatory"))?;
        let name = vars
            .cli_arg("name")
            .map_err(|_| Error::string("name is mandatory"))?;
        let password = vars
            .cli_arg("password")
            .map_err(|_| Error::string("password is mandatory"))?;

        let register_params = RegisterParams {
            accepted_terms_version: None,
            email: email.to_owned(),
            password: password.to_owned(),
            name: name.to_owned(),
        };

        // Create user with password using the same logic as register controller
        let user = users::Model::create_with_password(&app_context.db, &register_params)
            .await
            .map_err(|err| Error::string(&format!("Failed to create user. err: {err}")))?;

        // Issue verification OTP (same as register controller)
        let settings = AppSettings::from_context(app_context)?;
        let (user, otp_code) = user
            .into_active_model()
            .issue_verification_otp(&app_context.db, &settings.ip_salt)
            .await
            .map_err(|_| Error::string("Failed to set email verification"))?;

        // Send welcome email (same as register controller)
        AuthMailer::send_welcome(app_context, &user, &otp_code)
            .await
            .map_err(|_| Error::string("Failed to send welcome email"))?;

        println!("User created and confirmation email sent.");
        Ok(())
    }
}
