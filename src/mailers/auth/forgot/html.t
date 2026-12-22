<!doctype html>
<html lang="en">
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; line-height: 1.6; max-width: 520px; margin: 0 auto; padding: 24px;">
    <h2 style="margin: 0 0 12px;">Reset your password</h2>
    <p style="margin: 0 0 20px;">Hi {{name}}, click the button below to choose a new password:</p>
    <p style="margin: 0 0 20px;">
      <a href="{{host}}/reset-password?token={{resetToken}}" style="display: inline-block; background: #0f172a; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: 600;">
        Reset password
      </a>
    </p>
    <p style="margin: 0 0 8px; color: #475569; font-size: 14px;">This link expires in {{expiresMinutes}} minutes. If the button does not work, copy and paste this URL into your browser:</p>
    <p style="margin: 0 0 16px; word-break: break-all; font-size: 13px; color: #334155;">{{host}}/reset-password?token={{resetToken}}</p>
    <p style="margin: 0; color: #64748b; font-size: 13px;">If you did not request a password reset, you can safely ignore this email.</p>
  </body>
</html>
