import { useEffect, useRef, useState } from 'react';
import { getAdminSocketUrl } from './api.js';

export function useAdminSocket(onMessage, onOpen) {
  const messageRef = useRef(onMessage);
  const openRef = useRef(onOpen);
  const [connected, setConnected] = useState(false);

  messageRef.current = onMessage;
  openRef.current = onOpen;

  useEffect(() => {
    let socket = null;
    let reconnectTimer = null;
    let pingTimer = null;
    let stopped = false;
    let attempt = 0;

    const clearConnection = () => {
      clearTimeout(reconnectTimer);
      clearInterval(pingTimer);
      reconnectTimer = null;
      pingTimer = null;
      if (socket) {
        socket.onclose = null;
        socket.close();
        socket = null;
      }
      setConnected(false);
    };

    const connect = () => {
      if (stopped || document.visibilityState !== 'visible' || socket) return;
      socket = new WebSocket(getAdminSocketUrl());
      socket.onopen = () => {
        attempt = 0;
        setConnected(true);
        pingTimer = window.setInterval(() => {
          if (socket?.readyState === WebSocket.OPEN) socket.send('ping');
        }, 25000);
        openRef.current?.();
      };
      socket.onmessage = (event) => {
        try {
          messageRef.current?.(JSON.parse(event.data));
        } catch {
          // Ignore malformed messages from a closed or replaced connection.
        }
      };
      socket.onerror = () => socket?.close();
      socket.onclose = () => {
        socket = null;
        clearInterval(pingTimer);
        pingTimer = null;
        setConnected(false);
        if (!stopped && document.visibilityState === 'visible') {
          const delay = Math.min(1000 * (2 ** attempt), 15000);
          attempt += 1;
          reconnectTimer = window.setTimeout(connect, delay);
        }
      };
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        connect();
      } else {
        clearConnection();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    connect();
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisibility);
      clearConnection();
    };
  }, []);

  return connected;
}
