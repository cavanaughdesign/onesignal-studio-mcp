---
name: onesignal-studio-operations
description: "Manage OneSignal Studio operations: organization apps, API key rotation, audit logs, webhooks, iOS Live Activities, and campaign launch tasks."
---

# OneSignal Studio Operations & Governance

1. **Multi-App & Credential Safety**:
   - Switch between configured apps with `switch_app` or inspect them via `list_apps` and `onesignal://apps`.
   - Raw REST/Org API keys are never passed in LLM tool arguments; users configure them in **OneSignal Studio → Org & Vault** (`view: "vault"`).
2. **Organization Governance & Audit Logs**:
   - Use `view_apps`, `view_app_details`, `create_app`, and `update_app` for organization-level app management (requires Organization API Key).
   - Inspect API keys with `view_app_api_keys` and manage them with `create_app_api_key`, `update_app_api_key`, `rotate_app_api_key`, and `delete_app_api_key` (rotations and deletes require explicit confirmation).
   - Audit organization security activity with `list_audit_logs` and local MCP actions with `list_activity_log`.
3. **Webhooks & iOS Live Activities**:
   - Register webhook endpoints with `create_webhook`.
   - Manage real-time iOS Live Activities with `start_live_activity`, `update_live_activity`, and `end_live_activity`.
4. **Campaign Launch Tasks**:
   - Coordinate campaign readiness with `create_campaign_task`, `list_campaign_tasks`, `update_campaign_task`, `complete_campaign_task`, `add_campaign_task_event`, and `delete_campaign_task`, or open `view: "tasks"` in Studio.
