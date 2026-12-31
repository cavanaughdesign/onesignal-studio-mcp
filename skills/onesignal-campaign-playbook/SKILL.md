---
name: onesignal-campaign-playbook
description: Comprehensive multi-channel campaign planning, copywriting playbooks, saved drafts, audience estimation, idempotency, and confirmation workflow for OneSignal Studio.
---

# OneSignal Campaign Playbook

Follow this workflow whenever planning, drafting, or sending a OneSignal Push, Email, SMS, Transactional, or In-App campaign:

1. **Verify Active App & Credential State**:
   - Call `list_apps` to confirm the active `appKey` and `appId` (never assume staging vs. production).
   - If no app is configured, direct the user to **OneSignal Studio → Org & Vault** (`open_onesignal_studio` with `view: "vault"`); never ask for raw REST API keys in chat arguments.
2. **Generate Copy & Reuse Presets**:
   - Use `generate_campaign_copy` with one of the 6 playbooks (`reengagement`, `cart_rescue`, `release_notes`, `outage`, `winback`, `promotion`) to produce character-safe variants (`headline <= 60`, `body <= 140`, `cta <= 24`).
   - Check `list_saved_drafts` / `save_draft` for reusable drafts and `view_templates` / `copy_template_to_app` for approved templates.
3. **Inspect & Build Audience**:
   - Call `view_segments`, `get_segment`, or `list_segment_presets` to select or save targeting rules.
   - Always call `estimate_notification_recipients` before sending a broad segment campaign.
4. **Preview in OneSignal Studio**:
   - Call `open_onesignal_studio` with `view: "composer"` so the user can inspect the live Push, Email, or SMS preview.
5. **Confirm & Send Idempotently**:
   - Broad segment sends trigger confirmation (via MCP Elicitation `inputRequired` or a 2-step `confirmationToken` preview).
   - `send_push_notification`, `send_email`, `send_sms`, and `send_transactional_message` use `createNotificationWithRetry` with `idempotency_key` protection.
   - Track launch checklists with `create_campaign_task` / `list_campaign_tasks` and inspect delivery via `view_messages` and `view_message_details`.
6. **In-App Messages**:
   - Use `list_in_app_messages`, `get_in_app_message`, `create_in_app_message`, `update_in_app_message`, `pause_or_resume_in_app_message`, and `get_in_app_message_stats` for in-app engagement.
