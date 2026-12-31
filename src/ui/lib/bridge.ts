/**
 * Dual-Mode OneSignal Studio Bridge:
 *   1. Embedded MCP App iframe -> @modelcontextprotocol/ext-apps App
 *      (declares availableDisplayModes: ['inline', 'fullscreen'], registers all handlers BEFORE connect())
 *   2. Standalone Browser (http://127.0.0.1:<port>/mcp-app.html) -> POST /api/studio/tool + GET /api/studio/handoff
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import type { StudioTab } from './types';

export interface ToolCallResponse {
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export function extractData<T = Record<string, unknown>>(res: ToolCallResponse): T {
  if (res.structuredContent) return res.structuredContent as T;
  const text = res.content?.map((c) => c.text ?? '').join('\n') ?? '';
  try {
    return JSON.parse(text) as T;
  } catch {
    return { text } as unknown as T;
  }
}

export function useStudioBridge() {
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.parent === window || new URLSearchParams(window.location.search).has('standalone'));

  const appRef = useRef<App | null>(null);
  const [mode, setMode] = useState<'mcp-app' | 'standalone'>(isStandalone ? 'standalone' : 'mcp-app');
  const [ready, setReady] = useState(isStandalone);
  const [canMessage, setCanMessage] = useState(false);
  const [canUpdateContext, setCanUpdateContext] = useState(false);
  const [canOpenLinks, setCanOpenLinks] = useState(false);
  const [canUseHostFullscreen, setCanUseHostFullscreen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [theme, setThemeState] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  });
  const [initialTab, setInitialTab] = useState<StudioTab>('overview');
  const [partialArgs, setPartialArgs] = useState<Record<string, unknown> | null>(null);
  const [lastToolResult, setLastToolResult] = useState<Record<string, unknown> | null>(null);
  const [handoffDraft, setHandoffDraft] = useState<Record<string, unknown> | null>(null);
  const [standaloneUrl, setStandaloneUrl] = useState<string>('http://127.0.0.1:8791/mcp-app.html');
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const [copyableUrl, setCopyableUrl] = useState<string | null>(null);

  const setTheme = useCallback((next: 'light' | 'dark') => {
    setThemeState(next);
    document.documentElement.setAttribute('data-theme', next);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const syncBrowserFullscreen = () => {
      if (isStandalone) {
        setIsFullscreen(Boolean(document.fullscreenElement));
      }
    };
    document.addEventListener('fullscreenchange', syncBrowserFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncBrowserFullscreen);
  }, [isStandalone]);

  useEffect(() => {
    if (isStandalone) {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab') as StudioTab | null;
      if (tabParam) setInitialTab(tabParam);
      const handoffToken = params.get('handoff');
      if (handoffToken) {
        fetch(`/api/studio/handoff?token=${encodeURIComponent(handoffToken)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            const payload = data?.payload as { view?: StudioTab; draft?: Record<string, unknown> } | undefined;
            if (payload?.view) setInitialTab(payload.view);
            if (payload?.draft) setHandoffDraft(payload.draft);
          })
          .catch(() => {});
      }
      setMode('standalone');
      setReady(true);
      return;
    }

    const app = new App(
      { name: 'OneSignal Studio', version: '3.0.0' },
      { availableDisplayModes: ['inline', 'fullscreen'] }
    );
    appRef.current = app;

    const applyCtx = (ctx: ReturnType<App['getHostContext']>) => {
      if (!ctx) return;
      if (ctx.theme) {
        applyDocumentTheme(ctx.theme);
        setTheme(ctx.theme === 'dark' ? 'dark' : 'light');
      }
      if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
      if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
      if (ctx.safeAreaInsets) {
        const { top, right, bottom, left } = ctx.safeAreaInsets;
        document.body.style.padding = `${top}px ${right}px ${bottom}px ${left}px`;
      }
      if (ctx.availableDisplayModes) {
        setCanUseHostFullscreen(ctx.availableDisplayModes.includes('fullscreen'));
      }
      if (ctx.displayMode) {
        setIsFullscreen(ctx.displayMode === 'fullscreen');
      }
    };

    // Register all handlers BEFORE calling app.connect()
    app.ontoolinputpartial = (params) => {
      setPartialArgs((params.arguments ?? null) as Record<string, unknown> | null);
    };

    app.ontoolinput = ({ arguments: args }) => {
      setPartialArgs(null);
      const view = (args as Record<string, unknown> | undefined)?.view;
      if (typeof view === 'string') setInitialTab(view as StudioTab);
    };

    app.ontoolresult = (result) => {
      setPartialArgs(null);
      const sc = (result as ToolCallResponse)?.structuredContent;
      if (sc) {
        setLastToolResult(sc);
        if (typeof sc.view === 'string') setInitialTab(sc.view as StudioTab);
        if (typeof sc.standaloneUrl === 'string') setStandaloneUrl(sc.standaloneUrl);
      }
    };

    app.onhostcontextchanged = (ctx) => applyCtx(ctx);
    app.onteardown = async () => ({});

    app
      .connect()
      .then(() => {
        applyCtx(app.getHostContext());
        const caps = app.getHostCapabilities() as Record<string, unknown> | undefined;
        setCanMessage(Boolean(caps?.message));
        setCanUpdateContext(Boolean(caps?.updateModelContext));
        setCanOpenLinks(Boolean(caps?.openLinks));
        setMode('mcp-app');
        setReady(true);
      })
      .catch(() => {
        setMode('standalone');
        setReady(true);
      });
  }, [isStandalone, setTheme]);

  const callTool = useCallback(
    async <T = Record<string, unknown>>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
      if (mode === 'mcp-app' && appRef.current) {
        const res = (await appRef.current.callServerTool({ name, arguments: args })) as ToolCallResponse;
        if (res.isError) {
          throw new Error(res.content?.map((c) => c.text).join('\n') || `Tool ${name} failed`);
        }
        return extractData<T>(res);
      }

      const res = await fetch('/api/studio/tool', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-OneSignal-Studio': '1',
        },
        body: JSON.stringify({ name, arguments: args }),
      });
      const json = (await res.json()) as ToolCallResponse & { error?: string };
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      if (json.isError) {
        throw new Error(json.content?.map((c) => c.text).join('\n') || `Tool ${name} failed`);
      }
      return extractData<T>(json);
    },
    [mode]
  );

  const sendMessage = useCallback(
    async (text: string) => {
      if (mode === 'mcp-app' && appRef.current && canMessage) {
        await appRef.current.sendMessage({
          role: 'user',
          content: [{ type: 'text', text }],
        });
      }
    },
    [mode, canMessage]
  );

  const attachContextPill = useCallback(
    async (label: string, summaryText: string) => {
      if (mode !== 'mcp-app' || !appRef.current || !canUpdateContext) return;
      await appRef.current.updateModelContext({
        content: [
          {
            type: 'text',
            text: summaryText,
            _meta: { 'com.google.antigravity/ui': { label } },
          } as any,
        ],
      });
    },
    [mode, canUpdateContext]
  );

  const fullscreenOrPopOut = useCallback(
    async (handoffState?: { view?: StudioTab; appKey?: string; draft?: Record<string, unknown> }) => {
      setFullscreenError(null);
      setCopyableUrl(null);

      // Standalone browser mode: use standard DOM Fullscreen API
      if (mode === 'standalone' || !appRef.current) {
        try {
          if (document.fullscreenElement) {
            await document.exitFullscreen();
          } else {
            await document.documentElement.requestFullscreen();
          }
        } catch (err) {
          setFullscreenError(err instanceof Error ? err.message : 'Browser fullscreen unavailable');
        }
        return;
      }

      const app = appRef.current;
      const ctx = app.getHostContext();
      const currentlyFs = ctx?.displayMode === 'fullscreen' || isFullscreen;

      // Rung 1: Host native displayMode
      if (ctx?.availableDisplayModes?.includes('fullscreen')) {
        try {
          const result = await app.requestDisplayMode({
            mode: currentlyFs ? 'inline' : 'fullscreen',
          });
          setIsFullscreen(result.mode === 'fullscreen');
          if (currentlyFs || result.mode === 'fullscreen') return;
        } catch {
          // Fall through to pop-out fallback
        }
      }

      // Rung 2: Create opaque single-use handoff token + openLink to loopback standalone URL
      let targetUrl = standaloneUrl;
      try {
        const handoff = await callTool<{ url: string }>('app_create_handoff', handoffState ?? {});
        if (handoff?.url) targetUrl = handoff.url;
      } catch {
        // Fallback to plain standalone URL without draft state
      }

      if (app.getHostCapabilities()?.openLinks) {
        try {
          const res = await app.openLink({ url: targetUrl });
          if (!res.isError) return;
        } catch {
          // Fall through to copyable URL
        }
      }

      // Rung 3: Copyable URL fallback
      setCopyableUrl(targetUrl);
      setFullscreenError('Host fullscreen/openLink unavailable. Copy the standalone URL below.');
    },
    [mode, isFullscreen, standaloneUrl, canOpenLinks, callTool]
  );

  return {
    mode,
    ready,
    canMessage,
    canUpdateContext,
    canUseHostFullscreen,
    isFullscreen,
    theme,
    setTheme,
    initialTab,
    partialArgs,
    lastToolResult,
    handoffDraft,
    fullscreenError,
    copyableUrl,
    setCopyableUrl,
    callTool,
    sendMessage,
    attachContextPill,
    fullscreenOrPopOut,
  };
}

export type StudioBridge = ReturnType<typeof useStudioBridge>;
