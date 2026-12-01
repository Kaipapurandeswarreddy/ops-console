import { useEffect, useRef, useState } from 'react';
import { Centrifuge } from 'centrifuge';
import { getCentrifugeUrl, getToken } from './api.js';

const TAB_SESSION_KEY = 'ambigo_ops_tab_session_id';

function getTabSessionId() {
  try {
    let id = sessionStorage.getItem(TAB_SESSION_KEY);
    if (!id) {
      id = typeof crypto?.randomUUID === 'function'
        ? crypto.randomUUID()
        : `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem(TAB_SESSION_KEY, id);
    }
    return id;
  } catch {
    return `tab-${Date.now()}`;
  }
}

let sharedClient = null;
let sharedUrl = '';
let sharedConnected = false;
let activeRefs = 0;
let visibilityBound = false;

const statusListeners = new Set();
// channel -> { sub: Subscription, listeners: Set<{ onMessage, onGap }> }
const channelPool = new Map();

function notifyStatus(next) {
  sharedConnected = next;
  for (const fn of statusListeners) fn(next);
}

function handleVisibility() {
  if (!sharedClient) return;
  if (document.visibilityState === 'visible') {
    if (activeRefs > 0 && getToken()) sharedClient.connect();
  } else {
    sharedClient.disconnect();
  }
}

function ensureClient() {
  const url = getCentrifugeUrl();
  const token = getToken();
  if (!token) return null;

  if (sharedClient && sharedUrl === url) {
    return sharedClient;
  }
  if (sharedClient) {
    sharedClient.disconnect();
    sharedClient = null;
    channelPool.clear();
  }

  sharedUrl = url;
  const client = new Centrifuge(url, {
    token,
    data: { session_id: getTabSessionId() },
    getToken: async () => {
      const latest = getToken();
      if (!latest) throw new Error('No admin auth token');
      return latest;
    },
  });

  client.on('connected', () => notifyStatus(true));
  client.on('disconnected', () => notifyStatus(false));

  if (!visibilityBound && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
    visibilityBound = true;
  }

  sharedClient = client;
  return client;
}

function acquireChannel(channel, listener) {
  const client = ensureClient();
  if (!client) return () => {};

  activeRefs += 1;
  let entry = channelPool.get(channel);
  if (!entry) {
    const sub = client.newSubscription(channel);
    entry = { sub, listeners: new Set() };
    sub.on('publication', (ctx) => {
      const msg = ctx.data;
      if (!msg) return;
      for (const l of entry.listeners) {
        l.onMessage?.(msg);
      }
    });
    sub.on('subscribed', (ctx) => {
      // If Centrifuge seamlessly recovered missed publications from its stream
      // history buffer, skip redundant REST delta fetches.
      if (ctx.wasRecovering && ctx.recovered) return;
      for (const l of entry.listeners) {
        l.onGap?.(ctx);
      }
    });
    channelPool.set(channel, entry);
    sub.subscribe();
  }
  entry.listeners.add(listener);

  if (typeof document === 'undefined' || document.visibilityState === 'visible') {
    client.connect();
  }

  return () => {
    activeRefs = Math.max(0, activeRefs - 1);
    const current = channelPool.get(channel);
    if (current) {
      current.listeners.delete(listener);
      if (current.listeners.size === 0) {
        current.sub.unsubscribe();
        sharedClient?.removeSubscription(current.sub);
        channelPool.delete(channel);
      }
    }
    if (activeRefs === 0 && sharedClient) {
      sharedClient.disconnect();
    }
  };
}

export function resetCentrifugeClient() {
  for (const [, entry] of channelPool) {
    entry.sub.unsubscribe();
    sharedClient?.removeSubscription(entry.sub);
  }
  channelPool.clear();
  activeRefs = 0;
  if (sharedClient) {
    sharedClient.disconnect();
    sharedClient = null;
  }
  sharedUrl = '';
  notifyStatus(false);
}

export function useCentrifugeStatus() {
  const [connected, setConnected] = useState(sharedConnected);
  useEffect(() => {
    setConnected(sharedConnected);
    statusListeners.add(setConnected);
    return () => { statusListeners.delete(setConnected); };
  }, []);
  return connected;
}

/**
 * Subscribe to a Centrifuge channel on the shared Ops Console connection.
 * Pass a falsy channel (e.g. `ride:${id}` only when a drawer is open) to
 * dynamically subscribe and unsubscribe without extra WebSocket connections.
 */
export function useCentrifugeChannel(channel, onMessage, onGap) {
  const messageRef = useRef(onMessage);
  const gapRef = useRef(onGap);
  messageRef.current = onMessage;
  gapRef.current = onGap;

  const connected = useCentrifugeStatus();

  useEffect(() => {
    if (!channel) return undefined;
    const listener = {
      onMessage: (msg) => messageRef.current?.(msg),
      onGap: (ctx) => gapRef.current?.(ctx),
    };
    return acquireChannel(channel, listener);
  }, [channel]);

  return connected;
}

// Backwards-compatible wrapper if any caller still expects a single-hook API.
export function useAdminSocket(onMessage, onOpen, channels = ['admin:activity', 'admin:safety']) {
  const primary = channels[0] || 'admin:activity';
  return useCentrifugeChannel(primary, onMessage, onOpen);
}
