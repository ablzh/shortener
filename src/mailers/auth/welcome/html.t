<!doctype html>
<html lang="en">
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; line-height: 1.6; max-width: 520px; margin: 0 auto; padding: 24px;">
    <h2 style="margin: 0 0 12px;">Confirm your email</h2>
    <p style="margin: 0 0 16px;">Hi {{name}}, enter this 6-digit verification code to complete your registration:</p>
    <div style="font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 32px; font-weight: 700; letter-spacing: 0.25em; padding: 16px 24px; background: #f1f5f9; border-radius: 10px; text-align: center; margin: 20px 0;">
      {{otpCode}}
    </div>
    <p style="margin: 0 0 8px; color: #475569; font-size: 14px;">This code expires in {{expiresMinutes}} minutes.</p>
    <p style="margin: 0; color: #64748b; font-size: 13px;">If you did not create an account, you can safely ignore this email.</p>
  </body>
</html>
