import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchActivityFeed,
  getStoredToken,
  getWebSocketUrl,
} from "../services/api.js";

const RECONNECT_DELAY_MS = 2000;
const PING_INTERVAL_MS = 25000;
const TOAST_TTL_MS = 4500;
const MAX_EVENTS = 50;

function eventDedupKey(ev) {
  if (ev.id !== undefined && ev.id !== null) {
    return `id-${ev.id}`;
  }
  return `${ev.type}-${ev.timestamp}-${ev.summary}`;
}

export function useRealtime(authKey, showLiveToasts = true) {
  const [isConnected, setIsConnected] = useState(false);
  const [lastHeartbeat, setLastHeartbeat] = useState(null);
  const [urgentCount, setUrgentCount] = useState(0);
  const [events, setEvents] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toasts, setToasts] = useState([]);
  const [lastSyncTick, setLastSyncTick] = useState(0);

  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const pingTimerRef = useRef(null);
  const mountedRef = useRef(false);
  const toastTimersRef = useRef(new Map());
  const showToastsRef = useRef(showLiveToasts);

  useEffect(() => {
    showToastsRef.current = showLiveToasts;
    if (!showLiveToasts) {
      toastTimersRef.current.forEach((timer) => clearTimeout(timer));
      toastTimersRef.current.clear();
      setToasts([]);
    }
  }, [showLiveToasts]);

  const dismissToast = useCallback((toastId) => {
    const existingTimer = toastTimersRef.current.get(toastId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      toastTimersRef.current.delete(toastId);
    }
    setToasts((prev) => prev.filter((item) => item.toastId !== toastId));
  }, []);

  const pushToast = useCallback(
    (type, summary, timestamp = new Date().toISOString(), forceShow = false) => {
      if (!forceShow && !showToastsRef.current) return;
      const toastId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) =>
        [{ toastId, type, summary, timestamp }, ...prev].slice(0, 4)
      );

      const timer = setTimeout(() => {
        toastTimersRef.current.delete(toastId);
        setToasts((prev) => prev.filter((item) => item.toastId !== toastId));
      }, TOAST_TTL_MS);
      toastTimersRef.current.set(toastId, timer);
    },
    []
  );

  const clearUnread = useCallback(() => {
    setUnreadCount(0);
  }, []);

  const cleanupTimersAndSocket = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pingTimerRef.current) {
      clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
    if (wsRef.current) {
      const oldWs = wsRef.current;
      wsRef.current = null;
      oldWs.onopen = null;
      oldWs.onmessage = null;
      oldWs.onerror = null;
      oldWs.onclose = null;
      if (
        oldWs.readyState === WebSocket.OPEN ||
        oldWs.readyState === WebSocket.CONNECTING
      ) {
        oldWs.close();
      }
    }
  }, []);

  const connect = useCallback(() => {
    if (!mountedRef.current) return;
    if (!getStoredToken()) {
      setIsConnected(false);
      return;
    }
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    cleanupTimersAndSocket();

    let ws;
    try {
      ws = new WebSocket(getWebSocketUrl());
    } catch {
      setIsConnected(false);
      reconnectTimerRef.current = setTimeout(connect, RECONNECT_DELAY_MS);
      return;
    }

    wsRef.current = ws;

    ws.onopen = () => {
      if (!mountedRef.current || wsRef.current !== ws) return;
      setIsConnected(true);
      pingTimerRef.current = setInterval(() => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send("ping");
        }
      }, PING_INTERVAL_MS);
    };

    ws.onmessage = (event) => {
      if (!mountedRef.current || wsRef.current !== ws) return;
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === "pong") {
        if (msg.timestamp) setLastHeartbeat(msg.timestamp);
        return;
      }

      if (msg.type === "watchdog_heartbeat") {
        if (msg.timestamp) setLastHeartbeat(msg.timestamp);
        if (typeof msg.urgent_count === "number") {
          setUrgentCount(msg.urgent_count);
        } else if (typeof msg.payload?.urgent_count === "number") {
          setUrgentCount(msg.payload.urgent_count);
        }
        return;
      }

      const normalizedEvent = {
        id: msg.id ?? null,
        type: msg.type,
        summary: msg.summary || "Marketplace update received",
        material_type: msg.material_type ?? null,
        quantity_kg: msg.quantity_kg ?? null,
        timestamp: msg.timestamp || new Date().toISOString(),
        payload: msg.payload || {},
      };

      setEvents((prev) => {
        const key = eventDedupKey(normalizedEvent);
        const filtered = prev.filter((item) => eventDedupKey(item) !== key);
        return [normalizedEvent, ...filtered].slice(0, MAX_EVENTS);
      });

      setUnreadCount((prev) => prev + 1);
      setLastSyncTick((prev) => prev + 1);
      pushToast(
        normalizedEvent.type,
        normalizedEvent.summary,
        normalizedEvent.timestamp
      );
    };

    ws.onerror = () => {
      if (!mountedRef.current || wsRef.current !== ws) return;
      setIsConnected(false);
    };

    ws.onclose = () => {
      if (pingTimerRef.current) {
        clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }
      if (!mountedRef.current || wsRef.current !== ws) return;
      wsRef.current = null;
      setIsConnected(false);
      if (getStoredToken()) {
        reconnectTimerRef.current = setTimeout(connect, RECONNECT_DELAY_MS);
      }
    };
  }, [cleanupTimersAndSocket, pushToast]);

  const reconnectNow = useCallback(() => {
    cleanupTimersAndSocket();
    connect();
  }, [cleanupTimersAndSocket, connect]);

  useEffect(() => {
    mountedRef.current = true;
    const timersMap = toastTimersRef.current;

    if (getStoredToken()) {
      fetchActivityFeed()
        .then((initialEvents) => {
          if (mountedRef.current && Array.isArray(initialEvents)) {
            setEvents(initialEvents);
          }
        })
        .catch(() => {
          // silently retry when connected
        });
      connect();
    } else {
      setEvents([]);
      setUnreadCount(0);
      setIsConnected(false);
    }

    return () => {
      mountedRef.current = false;
      cleanupTimersAndSocket();
      timersMap.forEach((t) => clearTimeout(t));
      timersMap.clear();
    };
  }, [authKey, connect, cleanupTimersAndSocket]);

  return {
    isConnected,
    lastHeartbeat,
    urgentCount,
    events,
    unreadCount,
    clearUnread,
    toasts,
    dismissToast,
    pushToast,
    lastSyncTick,
    reconnectNow,
  };
}
