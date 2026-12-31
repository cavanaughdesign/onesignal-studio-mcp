---
name: onesignal-identity-and-journeys
description: Manage OneSignal User v2 identities, aliases, subscriptions, custom events, segment filter presets, and Journey automation DAGs.
---

# OneSignal Identity, Segmentation & Journeys Guide

1. **Prefer Users v2 Over Legacy Players**:
   - Use `create_user`, `view_user`, `update_user`, `delete_user`, `view_user_identity`, and `view_user_identity_by_subscription` for identity management.
   - Use `create_or_update_alias`, `create_alias_by_subscription`, and `delete_alias` for alias mapping.
   - Use `create_subscription`, `update_subscription`, `update_subscription_by_token`, `transfer_subscription`, `delete_subscription`, and `unsubscribe_email` for channel subscriptions.
   - Legacy `/players` tools (`view_devices`, `add_player`, `edit_player`, `delete_player`, `edit_tags_with_external_user_id`) remain available only for backward compatibility.
2. **Track Behavioral Triggers**:
   - Call `create_custom_events` (`name`, `external_id` or `onesignal_id`, `payload`) to trigger Journeys and behavioral segments.
3. **Manage Segments & Presets**:
   - Call `view_segments`, `get_segment`, `create_segment`, `update_segment`, and `delete_segment`.
   - Save reusable filter combinations locally via `save_segment_preset` and `list_segment_presets`.
4. **Inspect & Edit Journeys**:
   - Call `list_journeys` to discover workflows, `get_journey` to inspect the node/edge DAG, and `get_journey_stats` for funnel drop-off.
   - Always call `get_journey_schema` (`create` | `duplicate` | `update` | `update_node`) before mutating Journeys with `create_journey`, `update_journey`, `update_journey_node`, or `duplicate_journey`.
5. **Visualize in Studio**:
   - Call `open_onesignal_studio` with `view: "journeys"` or `view: "audience"`.
