/**
 * Users v2, Aliases, Subscriptions, Custom Events, and Legacy /players Compatibility Tools.
 */

import * as OneSignal from '@onesignal/node-onesignal';
import * as z from 'zod/v4';
import { checkActionConfirmation } from '../services/confirmation.js';
import type { OneSignalService } from '../services/onesignal.js';
import { defineTool, errResult, okResult, type ToolDef } from './registry.js';

const appKeyField = z.string().min(1).max(64).optional();

export function buildUserTools(os: OneSignalService): ToolDef[] {
  return [
    defineTool({
      name: 'create_user',
      title: 'Create User',
      description: 'Create a OneSignal User v2 with identity aliases, properties/tags, and subscriptions.',
      inputSchema: z.object({
        appKey: appKeyField,
        externalId: z.string().min(1).max(256).optional().describe('external_id alias'),
        identity: z.record(z.string(), z.string()).optional().describe('Additional identity aliases'),
        tags: z.record(z.string(), z.string()).optional(),
        language: z.string().max(16).optional(),
        subscriptions: z.array(z.record(z.string(), z.unknown())).max(20).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      async handler({ appKey, externalId, identity, tags, language, subscriptions }) {
        const { api, profile } = os.getAppClient(appKey);
        const user = new OneSignal.User();
        user.identity = { ...(identity ?? {}), ...(externalId ? { external_id: externalId } : {}) };
        if (tags || language) {
          const props = new OneSignal.PropertiesObject();
          if (tags) props.tags = tags;
          if (language) props.language = language;
          user.properties = props;
        }
        if (subscriptions) {
          user.subscriptions = subscriptions as unknown as OneSignal.Subscription[];
        }
        const created = await api.createUser(profile.appId, user);
        return okResult(`Created user (${created.identity?.onesignal_id ?? externalId ?? 'ok'}).`, created as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'view_user',
      title: 'View User',
      description: 'Fetch a OneSignal User v2 by alias label and ID (e.g., external_id / onesignal_id).',
      inputSchema: z.object({
        appKey: appKeyField,
        aliasLabel: z.string().min(1).max(64).default('external_id'),
        aliasId: z.string().min(1).max(256),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, aliasLabel, aliasId }) {
        const { api, profile } = os.getAppClient(appKey);
        const user = await api.getUser(profile.appId, aliasLabel, aliasId);
        return okResult(`Loaded user ${aliasLabel}=${aliasId}.`, user as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'update_user',
      title: 'Update User Properties',
      description: 'Update tags, language, country, or deltas on a OneSignal User v2.',
      inputSchema: z.object({
        appKey: appKeyField,
        aliasLabel: z.string().min(1).max(64).default('external_id'),
        aliasId: z.string().min(1).max(256),
        tags: z.record(z.string(), z.unknown()).optional(),
        language: z.string().max(16).optional(),
        country: z.string().max(8).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, aliasLabel, aliasId, tags, language, country }) {
        const { api, profile } = os.getAppClient(appKey);
        const req = new OneSignal.UpdateUserRequest();
        const props = new OneSignal.PropertiesObject();
        if (tags) props.tags = tags as Record<string, string>;
        if (language) props.language = language;
        if (country) props.country = country;
        req.properties = props;
        const res = await api.updateUser(profile.appId, aliasLabel, aliasId, req);
        return okResult(`Updated user ${aliasLabel}=${aliasId}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'delete_user',
      title: 'Delete User',
      description: 'Permanently delete a OneSignal User v2 (requires confirmation).',
      inputSchema: z.object({
        appKey: appKeyField,
        aliasLabel: z.string().min(1).max(64).default('external_id'),
        aliasId: z.string().min(1).max(256),
        confirmationToken: z.string().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, aliasLabel, aliasId, confirmationToken }, extra) {
        const { api, profile } = os.getAppClient(appKey);
        const check = await checkActionConfirmation({
          action: 'delete_user',
          summary: `Delete user ${aliasLabel}=${aliasId} from app "${profile.name}".`,
          target: { appId: profile.appId, aliasLabel, aliasId },
          confirmationToken,
          extra,
        });
        if (!check.proceed) {
          if (check.elicitResult) return check.elicitResult;
          if (check.declinedReason) return errResult(check.declinedReason);
          return okResult('Confirmation required to delete user.', check.fallbackPreview!);
        }
        await api.deleteUser(profile.appId, aliasLabel, aliasId);
        return okResult(`Deleted user ${aliasLabel}=${aliasId}.`, { deleted: true, aliasLabel, aliasId });
      },
    }),

    defineTool({
      name: 'view_user_identity',
      title: 'View User Identity',
      description: 'Get all identity aliases for a user.',
      inputSchema: z.object({
        appKey: appKeyField,
        aliasLabel: z.string().min(1).max(64).default('external_id'),
        aliasId: z.string().min(1).max(256),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, aliasLabel, aliasId }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.getAliases(profile.appId, aliasLabel, aliasId);
        return okResult(`Retrieved identity for ${aliasLabel}=${aliasId}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'view_user_identity_by_subscription',
      title: 'View User Identity by Subscription',
      description: 'Resolve user identity aliases from a subscription ID.',
      inputSchema: z.object({
        appKey: appKeyField,
        subscriptionId: z.string().min(1).max(128),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, subscriptionId }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.getAliasesBySubscription(profile.appId, subscriptionId);
        return okResult(`Retrieved identity for subscription ${subscriptionId}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'create_or_update_alias',
      title: 'Create or Update Alias',
      description: 'Add or update identity aliases on a user.',
      inputSchema: z.object({
        appKey: appKeyField,
        aliasLabel: z.string().min(1).max(64).default('external_id'),
        aliasId: z.string().min(1).max(256),
        identity: z.record(z.string(), z.string()),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, aliasLabel, aliasId, identity }) {
        const { api, profile } = os.getAppClient(appKey);
        const body = new OneSignal.UserIdentityBody();
        body.identity = identity;
        const res = await api.createAlias(profile.appId, aliasLabel, aliasId, body);
        return okResult(`Updated aliases for ${aliasLabel}=${aliasId}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'create_alias_by_subscription',
      title: 'Create Alias by Subscription',
      description: 'Attach identity aliases to a subscription ID.',
      inputSchema: z.object({
        appKey: appKeyField,
        subscriptionId: z.string().min(1).max(128),
        identity: z.record(z.string(), z.string()),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, subscriptionId, identity }) {
        const { api, profile } = os.getAppClient(appKey);
        const body = new OneSignal.UserIdentityBody();
        body.identity = identity;
        const res = await api.createAliasBySubscription(profile.appId, subscriptionId, body);
        return okResult(`Updated aliases for subscription ${subscriptionId}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'delete_alias',
      title: 'Delete User Alias',
      description: 'Remove an alias label from a user.',
      inputSchema: z.object({
        appKey: appKeyField,
        aliasLabel: z.string().min(1).max(64),
        aliasId: z.string().min(1).max(256),
        aliasLabelToDelete: z.string().min(1).max(64),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, aliasLabel, aliasId, aliasLabelToDelete }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.deleteAlias(profile.appId, aliasLabel, aliasId, aliasLabelToDelete);
        return okResult(`Deleted alias "${aliasLabelToDelete}" from ${aliasLabel}=${aliasId}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'create_subscription',
      title: 'Create Subscription',
      description: 'Create a push, email, or SMS subscription on an existing user.',
      inputSchema: z.object({
        appKey: appKeyField,
        aliasLabel: z.string().min(1).max(64).default('external_id'),
        aliasId: z.string().min(1).max(256),
        subscription: z.record(z.string(), z.unknown()),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      async handler({ appKey, aliasLabel, aliasId, subscription }) {
        const { api, profile } = os.getAppClient(appKey);
        const body = new OneSignal.SubscriptionBody();
        body.subscription = subscription as unknown as OneSignal.Subscription;
        const res = await api.createSubscription(profile.appId, aliasLabel, aliasId, body);
        return okResult(`Created subscription on ${aliasLabel}=${aliasId}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'update_subscription',
      title: 'Update Subscription',
      description: 'Update properties of an existing subscription.',
      inputSchema: z.object({
        appKey: appKeyField,
        subscriptionId: z.string().min(1).max(128),
        subscription: z.record(z.string(), z.unknown()),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, subscriptionId, subscription }) {
        const { api, profile } = os.getAppClient(appKey);
        const body = new OneSignal.SubscriptionBody();
        body.subscription = subscription as unknown as OneSignal.Subscription;
        await api.updateSubscription(profile.appId, subscriptionId, body);
        return okResult(`Updated subscription ${subscriptionId}.`, { updated: true, subscriptionId });
      },
    }),

    defineTool({
      name: 'update_subscription_by_token',
      title: 'Update Subscription by Token',
      description: 'Update a subscription by token type and token value (new in v5.23).',
      inputSchema: z.object({
        appKey: appKeyField,
        tokenType: z.string().min(1).max(64),
        token: z.string().min(1).max(512),
        subscription: z.record(z.string(), z.unknown()),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, tokenType, token, subscription }) {
        const { api, profile } = os.getAppClient(appKey);
        const body = new OneSignal.SubscriptionBody();
        body.subscription = subscription as unknown as OneSignal.Subscription;
        const res = await api.updateSubscriptionByToken(profile.appId, tokenType, token, body);
        return okResult(`Updated subscription by ${tokenType}.`, res as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'delete_subscription',
      title: 'Delete Subscription',
      description: 'Delete a subscription by ID.',
      inputSchema: z.object({
        appKey: appKeyField,
        subscriptionId: z.string().min(1).max(128),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, subscriptionId }) {
        const { api, profile } = os.getAppClient(appKey);
        await api.deleteSubscription(profile.appId, subscriptionId);
        return okResult(`Deleted subscription ${subscriptionId}.`, { deleted: true, subscriptionId });
      },
    }),

    defineTool({
      name: 'transfer_subscription',
      title: 'Transfer Subscription',
      description: 'Transfer a subscription to a different user identity.',
      inputSchema: z.object({
        appKey: appKeyField,
        subscriptionId: z.string().min(1).max(128),
        identity: z.record(z.string(), z.string()),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, subscriptionId, identity }) {
        const { api, profile } = os.getAppClient(appKey);
        const body = new OneSignal.TransferSubscriptionRequestBody();
        body.identity = identity;
        const res = await api.transferSubscription(profile.appId, subscriptionId, body);
        return okResult(`Transferred subscription ${subscriptionId}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'unsubscribe_email',
      title: 'Unsubscribe Email Token',
      description: 'Unsubscribe an email recipient using a notification unsubscribe token.',
      inputSchema: z.object({
        appKey: appKeyField,
        notificationId: z.string().min(1).max(128),
        token: z.string().min(1).max(512),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, notificationId, token }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.unsubscribeEmailWithToken(profile.appId, notificationId, token);
        return okResult(`Unsubscribed email token for notification ${notificationId}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'create_custom_events',
      title: 'Track Custom Events',
      description: 'Send user custom events to OneSignal to trigger Journeys and behavioral segments (new in v5.23).',
      inputSchema: z.object({
        appKey: appKeyField,
        events: z
          .array(
            z.object({
              name: z.string().min(1).max(128),
              external_id: z.string().optional(),
              onesignal_id: z.string().optional(),
              timestamp: z.string().optional(),
              payload: z.record(z.string(), z.unknown()).optional(),
            })
          )
          .min(1)
          .max(100),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      async handler({ appKey, events }) {
        const { api, profile } = os.getAppClient(appKey);
        const req = new OneSignal.CustomEventsRequest();
        req.events = events as unknown as OneSignal.CustomEvent[];
        const res = await api.createCustomEvents(profile.appId, req);
        return okResult(`Tracked ${events.length} custom event(s).`, res as Record<string, unknown>);
      },
    }),

    // ── Legacy /players compatibility tools (deprecated in OneSignal v2, preserved for backward compatibility) ──
    defineTool({
      name: 'view_devices',
      title: 'View Devices (Legacy Players)',
      description: '[Deprecated: prefer view_user] List legacy player/device records.',
      inputSchema: z.object({
        appKey: appKeyField,
        limit: z.number().int().min(1).max(300).default(50),
        offset: z.number().int().min(0).default(0),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, limit, offset }) {
        const res = await os.legacyRest({ method: 'GET', path: 'players', appKey, query: { limit, offset } });
        return okResult('Fetched legacy player records.', res);
      },
    }),

    defineTool({
      name: 'view_device_details',
      title: 'View Device Details (Legacy)',
      description: '[Deprecated: prefer view_user] Get a single legacy player record by ID.',
      inputSchema: z.object({
        appKey: appKeyField,
        playerId: z.string().min(1).max(128),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, playerId }) {
        const res = await os.legacyRest({ method: 'GET', path: `players/${encodeURIComponent(playerId)}`, appKey });
        return okResult(`Fetched player ${playerId}.`, res);
      },
    }),

    defineTool({
      name: 'add_player',
      title: 'Add Player (Legacy)',
      description: '[Deprecated: prefer create_user/create_subscription] Register a legacy player device.',
      inputSchema: z.object({
        appKey: appKeyField,
        deviceType: z.number().int().min(0).max(20),
        identifier: z.string().optional(),
        language: z.string().optional(),
        externalUserId: z.string().optional(),
        tags: z.record(z.string(), z.unknown()).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      async handler({ appKey, deviceType, identifier, language, externalUserId, tags }) {
        const res = await os.legacyRest({
          method: 'POST',
          path: 'players',
          appKey,
          body: {
            device_type: deviceType,
            ...(identifier ? { identifier } : {}),
            ...(language ? { language } : {}),
            ...(externalUserId ? { external_user_id: externalUserId } : {}),
            ...(tags ? { tags } : {}),
          },
        });
        return okResult('Added legacy player.', res);
      },
    }),

    defineTool({
      name: 'edit_player',
      title: 'Edit Player (Legacy)',
      description: '[Deprecated: prefer update_subscription] Edit a legacy player record.',
      inputSchema: z.object({
        appKey: appKeyField,
        playerId: z.string().min(1).max(128),
        tags: z.record(z.string(), z.unknown()).optional(),
        language: z.string().optional(),
        externalUserId: z.string().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, playerId, tags, language, externalUserId }) {
        const res = await os.legacyRest({
          method: 'PUT',
          path: `players/${encodeURIComponent(playerId)}`,
          appKey,
          body: {
            ...(tags ? { tags } : {}),
            ...(language ? { language } : {}),
            ...(externalUserId ? { external_user_id: externalUserId } : {}),
          },
        });
        return okResult(`Updated player ${playerId}.`, res);
      },
    }),

    defineTool({
      name: 'delete_player',
      title: 'Delete Player (Legacy)',
      description: '[Deprecated: prefer delete_subscription] Delete a legacy player record.',
      inputSchema: z.object({
        appKey: appKeyField,
        playerId: z.string().min(1).max(128),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, playerId }) {
        const res = await os.legacyRest({ method: 'DELETE', path: `players/${encodeURIComponent(playerId)}`, appKey });
        return okResult(`Deleted player ${playerId}.`, res);
      },
    }),

    defineTool({
      name: 'edit_tags_with_external_user_id',
      title: 'Edit Tags by External User ID (Legacy)',
      description: '[Deprecated: prefer update_user] Bulk edit tags using external_user_id.',
      inputSchema: z.object({
        appKey: appKeyField,
        externalUserId: z.string().min(1).max(256),
        tags: z.record(z.string(), z.unknown()),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, externalUserId, tags }) {
        const profile = os.requireApp(appKey);
        const res = await os.legacyRest({
          method: 'PUT',
          path: `apps/${encodeURIComponent(profile.appId)}/users/${encodeURIComponent(externalUserId)}`,
          appKey,
          body: { tags },
        });
        return okResult(`Updated tags for external_user_id=${externalUserId}.`, res);
      },
    }),
  ];
}
