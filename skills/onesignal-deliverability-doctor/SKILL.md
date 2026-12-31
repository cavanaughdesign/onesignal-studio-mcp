---
name: onesignal-deliverability-doctor
description: Diagnose OneSignal email deliverability, sender reputation, ISP provider metrics, conversion outcomes, and durable CSV exports.
---

# OneSignal Email Deliverability & Analytics Doctor

Use this workflow when investigating email bounces, spam placement, reputation drops, or exporting raw campaign data:

1. **Check Sender Reputation**:
   - Call `get_email_reputation` for the active app to inspect reputation windows.
2. **Inspect ISP Provider Metrics & Timeseries**:
   - Call `get_email_provider_metrics` for the sending domain (`start` and `end` ISO dates).
   - Call `get_email_provider_timeseries` (`granularity: "hourly" | "daily" | "monthly"`, optional `providers` filter) to spot Gmail/Outlook/Yahoo regressions.
3. **Review Recent Sends & Outcomes**:
   - Call `view_messages`, `view_message_details`, and `view_message_history` (`events: "sent" | "clicked"`) to compare delivered vs. failed/errored counts.
   - Call `view_outcomes` (`outcomeTimeRange: "1h" | "1d" | "1mo"`, `outcomeAttribution: "direct" | "influenced" | "unattributed"`) to measure conversions.
4. **Run Durable CSV Exports**:
   - Call `export_subscriptions` (or legacy alias `export_players_csv`) or `export_notification_events` to start a durable background job.
   - Poll `get_job` / `list_jobs` (or `cancel_job` to abort) until `csv_file_url` is ready.
5. **Visualize in Studio**:
   - Call `open_onesignal_studio` with `view: "analytics"` to review deliverability and job progress.
