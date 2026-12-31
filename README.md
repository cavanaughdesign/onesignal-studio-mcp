# OneSignal Studio

**Turn your AI assistant into a visual OneSignal Command Center.**

Compose Push, Email, SMS, and In-App campaigns with live device previews, estimate audience reach before you hit send, build segments visually, inspect automation Journeys, and diagnose email deliverability—all from an interactive dashboard right inside your AI workspace instead of walls of raw JSON.
It combines **104 typed MCP tools**, **4 built-in Agent Skills**, **9 guided prompts**, and a **9-tab interactive Studio UI**—letting AI assistants and engineers compose campaigns, preview messages on virtual device frames, inspect Journey DAGs, monitor email deliverability, and manage multi-app credentials safely without exposing API keys to model context.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-3.0.0-blue.svg)](package.json)
[![MCP Protocol](https://img.shields.io/badge/MCP-2026--07--28-purple.svg)](https://modelcontextprotocol.io/specification/2026-07-28)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933.svg)](https://nodejs.org/)
[![Tools](https://img.shields.io/badge/tools-104-green.svg)](#complete-tools-reference-104-tools)

![OneSignal Studio — Multi-Channel Composer & Live Device Preview](docs/screenshots/composer.png)

<details>
<summary>More screenshots: Server-Side Credential Vault, Webhooks & Security Audit Logs</summary>

![OneSignal Studio — Credential Vault, Webhooks & Audit Logs](docs/screenshots/vault.png)

</details>

---

## What Makes It Different?

- **Visual UI, Not Just Raw JSON** — Opens an interactive 9-tab React app inline in chat, in your IDE's side pane, full-screen, or in a local browser window.
- **Draft & Preview Before Sending** — Test Push, Email, and SMS copy on live preview frames, generate variants from 6 built-in copywriting playbooks, save reusable drafts, and check exact recipient counts before broadcasting.
- **Safe by Design** — Broad segment sends, deletions, and API key rotations require explicit confirmation. Your API keys live in a local server vault (or `.env`) and are **never** sent to the AI model.
- **Multi-App Ready** — Switch between staging, production, and client apps in one click without restarting your server.
- **Full OneSignal Platform Coverage** — Covers Push, Email, SMS, In-App Messages, Journeys, Segments, Templates, Users & Subscriptions, iOS Live Activities, Email Reputation & ISP Metrics, Webhooks, CSV Exports, and Org Audit Logs.

### Inside the Studio (9 Tabs)

| Tab | What You Can Do |
| :--- | :--- |
| **Overview** | Switch active OneSignal apps, check connection health, and review recent sends, segments, Journeys, and export jobs. |
| **Composer** | Draft Push, Email, and SMS campaigns with live device previews, 6 copywriting playbooks, saved drafts, and pre-flight recipient estimation. |
| **Messages** | Inspect delivery/click breakdowns, view recipient history, and cancel scheduled notifications. |
| **Audience** | Build visual segment filter rules and look up user profiles, aliases, and subscriptions. |
| **Templates & IAM** | Browse message templates and pause, resume, or inspect In-App Messages. |
| **Journeys** | Visualize automation Journey workflows, inspect funnel stats, and ask AI to optimize drop-off points. |
| **Deliverability** | Monitor email sender reputation, check 7-day Gmail/Outlook/Yahoo metrics, and run background CSV exports. |
| **Tasks** | Track campaign launch checklists with priorities, due dates, channels, and status filters. |
| **Org & Vault** | Save App IDs, REST Keys, and Organization Keys locally, test connections, register webhooks, and query security audit logs. |

---

## Under the Hood

Built in **TypeScript** and **React 19** on the official **`@onesignal/node-onesignal` v5.23 SDK** and **MCP v2 (`2026-07-28`)** (`@modelcontextprotocol/server` + `@modelcontextprotocol/ext-apps`):

- **MCP v2 (`2026-07-28`) Core**: Stateless per-request `McpServer` factory supporting both `stdio` and guarded Streamable HTTP (`Host`, `Origin`, and optional `Bearer` token validation) with automatic compatibility for `2025-11-25` clients.
- **Interactive 9-Tab Studio UI**: Overview Command Center, Multi-Channel Composer & Device Preview (with 6 Copywriting Playbooks & Saved Drafts), Messages & Inspector, Audience & Visual Segment Filter Builder, Templates & In-App Messages, Journeys DAG Viewer, Email Deliverability & Durable Exports, Campaign Launch Tasks, and Org & Credential Vault.
- **Secret-Safe Multi-App Credential Vault**: Loads `.env` profiles and persists local app configs in `<dataDir>/vault.json` via `visibility: ["app"]` UI-only tools—raw API keys are never passed through LLM tool arguments or exposed in tool responses.
- **Expanded OneSignal v5.23 API Coverage**:
  - Multi-channel Push, Email, SMS, and Transactional sends with **`createNotificationWithRetry`** (`idempotency_key`) and **`estimate_notification_recipients`**
  - **In-App Messages** & click statistics
  - **Journeys / Automation DAGs** (inspect, schema lookup, create, update, duplicate, funnel stats)
  - **Email Deliverability** (sender reputation windows, ISP provider metrics & timeseries)
  - **Users v2, Aliases, Subscriptions & Custom Events** (plus backward-compatible legacy `/players` wrappers)
  - **iOS Live Activities**, **Webhooks**, **API Key Management**, and **Organization Security Audit Logs**
- **MCP v2 Extensions**:
  - **Form Elicitation (`inputRequired`)**: Interactive confirmation on broad segment sends, deletions, and API key rotations (with HMAC `confirmationToken` fallback for non-elicitation hosts).
  - **Skills over MCP (`io.modelcontextprotocol/skills`)**: Serves 4 built-in `SKILL.md` playbooks (`onesignal-campaign-playbook`, `onesignal-deliverability-doctor`, `onesignal-identity-and-journeys`, `onesignal-studio-operations`).
  - **Durable Tasks (`io.modelcontextprotocol/tasks`)**: Persistent export jobs and `InMemoryTaskStore` integration.
  - **`ResourceTemplate`s & `completable()` Prompts**: Parameterized `onesignal://` resources and 9 guided operational prompts.

---

## Requirements

- **Node.js 20+** (verified on Node `v24.22.0`)
- **npm**
- OneSignal account with App ID, REST API Key, and (optional) Organization API Key

---

## Installation & Build

```bash
# Install dependencies
npm install

# Build the single-file UI bundle (dist/ui/index.html) and TypeScript server (dist/server/)
npm run build
```

### Install as an Antigravity Plugin

```powershell
npm run install:plugin
```

This installs the compiled plugin to `C:\Users\Admin\.gemini\config\plugins\onesignal` using [plugin.json](plugin.json) and [mcp_config.json](mcp_config.json), registering **OneSignal Studio** in the Side Pane `+` menu and Left Sidebar.

---

## Configuration

Copy [.env.example](.env.example) to `.env` (or add credentials directly inside **OneSignal Studio → Org & Vault**):

```env
# Default OneSignal App Credentials
ONESIGNAL_APP_ID=your_app_id_here
ONESIGNAL_REST_API_KEY=your_rest_api_key_here
# Legacy alias also supported:
# ONESIGNAL_API_KEY=your_rest_api_key_here

# Organization API Key (for org apps, API keys, template copy, audit logs)
ONESIGNAL_ORG_API_KEY=your_organization_api_key_here

# Optional named multi-app profiles (auto-discovered)
# ONESIGNAL_STAGING_APP_ID=staging_app_id
# ONESIGNAL_STAGING_API_KEY=staging_rest_api_key

# Optional HTTP / Standalone UI & Security settings
ONESIGNAL_MCP_PORT=8790
ONESIGNAL_STANDALONE_PORT=8791
# ONESIGNAL_MCP_BEARER_TOKEN=your_http_bearer_token
# ONESIGNAL_STATE_SECRET=32_plus_char_secret_for_multi_instance_confirmations
LOG_LEVEL=info
```

---

## Usage

### Running via `stdio` (Antigravity, Claude Desktop, Cursor, VS Code, MCP Inspector)

```bash
npm start
# Or in development:
npm run dev
```

Example MCP client configuration (`claude_desktop_config.json` / `.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "onesignal": {
      "command": "node",
      "args": ["/path/to/onesignal-studio-mcp/dist/server/stdio.js"]
    }
  }
}
```

`stdio` mode also starts the loopback standalone UI server on `http://127.0.0.1:8791/mcp-app.html` for fullscreen browser pop-outs (pass `--no-standalone-ui` to disable).

### Running via Streamable HTTP

```bash
npm run start:http
# Or in development:
npm run dev:http
```

Endpoints (bound to `127.0.0.1` with `Host` and `Origin` validation):

- `POST/GET /mcp` — MCP v2 Streamable HTTP endpoint
- `GET /mcp-app.html` — Standalone OneSignal Studio UI (`Cache-Control: no-store`)
- `GET /healthz` — Health & configured app count

---

## Complete Tools Reference (104 Tools)

### Studio App & UI Vault (5 tools)

- `open_onesignal_studio` — Open the OneSignal Studio MCP App (`aux_pane` + `global` entrypoints)
- `app_bootstrap_studio` *(App-only)* — Fetch sanitized vault profiles, jobs, drafts, presets, and tasks
- `app_save_vault_credentials` *(App-only)* — Save App ID, REST Key, or Org Key directly to server vault
- `app_test_connection` *(App-only)* — Verify OneSignal REST API connectivity
- `app_create_handoff` *(App-only)* — Issue single-use opaque state handoff token for standalone browser pop-out

### App Management, Org Apps, API Keys & Audit Logs (13 tools)

- `list_apps`, `switch_app`, `remove_app`
- `view_apps`, `view_app_details`, `create_app`, `update_app`
- `view_app_api_keys`, `create_app_api_key`, `update_app_api_key`, `rotate_app_api_key`, `delete_app_api_key`
- `list_audit_logs`

### Multi-Channel Messaging (9 tools)

- `estimate_notification_recipients`
- `send_push_notification`, `send_email`, `send_sms`, `send_transactional_message`
- `view_messages`, `view_message_details`, `view_message_history`, `cancel_message`

### In-App Messages (7 tools)

- `list_in_app_messages`, `get_in_app_message`, `create_in_app_message`, `update_in_app_message`, `pause_or_resume_in_app_message`, `delete_in_app_message`, `get_in_app_message_stats`

### Journeys / Automation DAGs (9 tools)

- `list_journeys`, `get_journey`, `get_journey_schema`, `create_journey`, `update_journey`, `update_journey_node`, `duplicate_journey`, `delete_journey`, `get_journey_stats`

### Segments (5 tools)

- `view_segments`, `get_segment`, `create_segment`, `update_segment`, `delete_segment`

### Templates (6 tools)

- `view_templates`, `view_template_details`, `create_template`, `update_template`, `delete_template`, `copy_template_to_app`

### Users v2, Aliases, Subscriptions, Custom Events & Legacy Players (22 tools)

- **Users v2**: `create_user`, `view_user`, `update_user`, `delete_user`, `view_user_identity`, `view_user_identity_by_subscription`
- **Aliases**: `create_or_update_alias`, `create_alias_by_subscription`, `delete_alias`
- **Subscriptions**: `create_subscription`, `update_subscription`, `update_subscription_by_token`, `delete_subscription`, `transfer_subscription`, `unsubscribe_email`
- **Custom Events**: `create_custom_events`
- **Legacy `/players` Compatibility**: `view_devices`, `view_device_details`, `add_player`, `edit_player`, `delete_player`, `edit_tags_with_external_user_id`

### iOS Live Activities (3 tools)

- `start_live_activity`, `update_live_activity`, `end_live_activity`

### Analytics, Email Deliverability & Durable Export Jobs (10 tools)

- `view_outcomes`, `get_email_reputation`, `get_email_provider_metrics`, `get_email_provider_timeseries`
- `export_subscriptions`, `export_players_csv` *(legacy alias)*, `export_notification_events`
- `list_jobs`, `get_job`, `cancel_job`

### Webhooks, Copywriter Playbooks, Local Presets & Campaign Tasks (15 tools)

- `create_webhook`, `generate_campaign_copy`
- `list_saved_drafts`, `save_draft`, `delete_draft`
- `list_segment_presets`, `save_segment_preset`, `delete_segment_preset`, `list_activity_log`
- `create_campaign_task`, `list_campaign_tasks`, `update_campaign_task`, `complete_campaign_task`, `delete_campaign_task`, `add_campaign_task_event`

---

## Resources, Prompts & Skills

- **UI Resource**: `ui://onesignal/studio.html` (`text/html;profile=mcp-app`)
- **Data Resources**: `onesignal://apps`, `onesignal://apps/{appKey}`, `onesignal://apps/{appKey}/segments`, `onesignal://apps/{appKey}/templates/{templateId}`, `onesignal://apps/{appKey}/journeys/{journeyId}`, `onesignal://jobs/{jobId}`
- **Prompts (9)**: `plan-multichannel-campaign`, `audit-email-deliverability`, `inspect-journey-funnel`, `review-org-security-audit`, `user-segmentation-strategy`, `notification-performance-analysis`, `push-notification-best-practices`, `user-engagement-optimization`, `notification-troubleshooting`
- **Built-in MCP Skills (4)**: `onesignal-campaign-playbook`, `onesignal-deliverability-doctor`, `onesignal-identity-and-journeys`, `onesignal-studio-operations`

---

## Testing & Audits

```bash
# Build UI + server, type-check UI, and run all 9 integration/domain/security/stdio tests
npm run verify

# Run MCP v2 static audit
npm run audit:v2

# Run dependency vulnerability audit
npm audit --omit=dev
```

## License

MIT — see [LICENSE](LICENSE).
