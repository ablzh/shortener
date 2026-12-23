# Privacy Notice

Effective 23 December 2026

[Shortener](https://ablzh.dev) is a free URL shortener run from the Philippines. For privacy questions, data requests and support, email [support@ablzh.dev](mailto:support@ablzh.dev). You can also [report an unsafe link](abuse.md) without signing in.

**Just opening a link?** Shortener counts visits even if you have no account. The person who created a link while signed in can see statistics and watch the count change. If the owner sent the link only to you, they may be able to tell when you opened it.

**Making a link?** Anyone with an active short code can see the full destination and title. Keep personal details and secret access links out of them.

[A short explanation for younger visitors](young-visitors.md)

## What happens when you open a short link

When you open an active link, including one in a QR code, your browser usually goes straight to another website. Shortener receives the link code, time, network address (IP), information about your browser and device, and any referring address your browser sends. The destination site receives its own request from your browser and has its own privacy practices.

Shortener filters out some automated requests. Each counted visit increases the link’s total. For guest links, that total is the only visit statistic kept.

For links created with an account, Shortener also keeps three separate sets of daily counts. They show browser families, types of device and names of referring websites. A missing or unsuitable referring address counts as “Direct”. These counts do not contain full referring URLs, browser identification strings or exact visit times.

To estimate unique visitors, Shortener uses your IP address, when available, and a server secret to generate a code specific to the link. It saves the code and the last day it saw that code, separately from the daily counts. Repeat visits update the day. Different links produce different codes for the same address. This is still potentially identifiable information. People on one network may count as one visitor, and changing networks can count someone twice.

The signed-in owner sees a live total and a 30-day report with daily clicks, estimated unique visitors, referring sites, devices and browsers. The report does not show your IP address, visitor code, last visit date or account details.

You can inspect an address by replacing `/s/` with `/preview/` in the short URL before opening it. Loading the preview or QR image does not add a visit to the link statistics. Choosing **Continue to destination** does. Server logs can still record requests to those pages.

## What happens when you use the service

| When you… | Information used and why |
| --- | --- |
| Register or sign in | Shortener requires a name (a nickname is fine), email and password for an account. It creates a record before you verify your email. It stores your name and email, a password hash, internal IDs, an account key, timestamps, verification attempts, a hash of your verification code and any reset or sign-in tokens. These details let you verify your address, sign in and recover access. |
| Create or change a link | Shortener stores the full destination, short code, optional title, status, dates, click counts and any limits. It uses these to redirect visitors, generate QR codes and manage availability. Signed-in links are tied to your account. Guest links have no account owner. |
| Share a link | While the link is active, its public preview displays the full address, including URL parameters, title and status. Pausing, expiry, reaching the click limit or an operator block hides the destination from new public previews. Others may already have copied it. |
| Use the site or contact support | Infrastructure and service logs can contain IP addresses, request paths, times, browser details, delivery information and errors. These logs help keep Shortener running and protect it from misuse. Shortener uses your email address, message and any details you supply to answer requests, review reports and resolve problems. |

Shortener records which version of the [Terms of Use](terms.md) you accepted and when. At registration, this record stays with your account. For each guest link, the version and link creation time stay with that link. This helps Shortener establish which terms applied. The record is removed from the active database when the corresponding account or guest link is deleted.

## Why Shortener processes this information

- Shortener uses the account and link details needed to carry out your requests under the [Terms of Use](terms.md), including steps you request before creating an account.
- Shortener relies on legitimate interests in routing visitors to the requested address, keeping the service available, preventing misuse and handling reports, subject to your rights and freedoms.
- Shortener relies on legitimate interests to count visits and enforce link limits. For account links, the owners’ legitimate interest is to understand how many people they reach, where visits come from and which browsers and devices visitors use. Shortener uses the daily counts and link-specific visitor codes described above for these purposes. You can object to this processing by emailing [support@ablzh.dev](mailto:support@ablzh.dev?subject=Visit%20statistics%20objection).
- Shortener also processes information where necessary to meet a legal obligation, such as responding to a valid preservation order. If Shortener asks for consent for a separate purpose, you can withdraw it at any time.

Shortener may block a reported short code, keeping the code and dates to prevent reuse. The service automatically checks verification attempts and link status. Repeated incorrect codes can require a new code. A paused, expired or exhausted link stops redirecting. Shortener does not sell personal data or use it to target ads.

## Browser storage

Shortener uses your browser’s local storage. The `auth_token` entry keeps you signed in. The token is valid for seven days, though the entry can remain longer. Log out to remove it from that browser. The `color-scheme` entry remembers a light or dark theme you select until you return to the system setting or clear site data. Clearing site data removes both entries and signs you out locally. The redirect counter runs on the server without an analytics cookie.

## Who else handles data

The application and primary database run on **Oracle Cloud in Singapore**. **Brevo** delivers account emails. It receives your email address and message content, including a verification code or private sign-in or reset address. Brevo says it [hosts its databases in the European Union](https://help.brevo.com/hc/en-us/articles/360001005510-Data-storage-location). Brevo records delivery events and [may track email opens and link clicks](https://help.brevo.com/hc/en-us/articles/11643306229906-Can-I-anonymize-the-tracking-of-opens-and-clicks-for-my-emails) to measure engagement. These events may be linked to your email address.

Email providers also handle correspondence you send to support. Hosting and email providers process information to provide their services. Other recipients can include link owners, people who view a preview and, where lawful and necessary, authorities handling legal requests or safety reports. This can involve processing in other countries.

## How long information stays

- **Accounts.** Account records, including unfinished registrations, currently stay until removed. Verification codes work for 15 minutes, password reset links for 30 minutes and email sign-in links for 5 minutes. Expiry stops them working. Records can remain until used, replaced or removed.
- **Links and totals.** Links, including guest links, and their total counts stay until removed. Expiry or a pause stops access through the link and leaves its details stored. When your account is closed, its links and statistics are deleted from the active database. Guest links are independent of accounts. A blocked code and the date it was blocked stay on the block list until the block is lifted, even if the link is deleted.
- **Visit statistics.** The reporting window covers today and the previous 29 days in UTC. Cleanup runs at startup and daily at midnight UTC. It removes older daily counts and visitor codes last seen before the window. Returning to the same link refreshes the last-seen day, so a code can remain while visits continue. If cleanup is interrupted, removal can be delayed until the next successful run. Deleting a link also removes its daily counts and visitor codes from the active database.
- **Email delivery.** Shortener has not set a custom retention period for Brevo’s transactional email logs or any stored message previews. These records can remain indefinitely, subject to [Brevo’s retention rules](https://help.brevo.com/hc/en-us/articles/4415743225746-Configure-a-custom-retention-period-for-your-transactional-logs-and-email-previews).
- **Logs, support and backups.** Shortener has no automatic deletion schedule for server and proxy logs, support messages, abuse reports or any backups. They can remain until deleted, rotated or overwritten. Providers may apply their own retention limits. The 30-day cleanup for link statistics does not cover these records.

Where the law requires preservation, relevant records may have to be kept longer. Copies that others have already made and data on destination websites are outside Shortener’s control.

## Your choices and rights

You can delete links listed in your dashboard. To close your account, request removal of a guest link, ask about a visit or raise a concern, email [support@ablzh.dev](mailto:support@ablzh.dev). For a visit, the short code and approximate date with time zone can help. It may be impossible to separate one visit from a daily total or distinguish people using a shared network. Shortener may ask for limited information to verify your request. Never send a password or verification code.

Depending on the law and circumstances, you can ask to see your information, correct it, get a portable copy, object to processing, request blocking or deletion, withdraw consent where used, or seek compensation for harm. You may complain to the [Philippine National Privacy Commission](https://privacy.gov.ph/filing-a-complaint/) or another authority with jurisdiction.

Shortener is a general-purpose tool. It does not ask for a date of birth. If a child has shared personal details or opened a concerning link, the child or a trusted adult can contact support for help.

Shortener will post material changes to this notice before they take effect and give any further notice required by law.
