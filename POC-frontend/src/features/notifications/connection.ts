'use client';

import {
  HttpTransportType,
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
  type HubConnection,
  type ILogger,
} from '@microsoft/signalr';
import { classify } from 'lib/api/client';
import type { Notification } from 'lib/api/types';

/**
 * One notification WebSocket per browser tab, shared by every subscriber.
 *
 * - Transport: WebSockets only, no negotiate round-trip → exactly one long-lived request
 *   (`/bff/hubs/notifications`, a Next.js rewrite to the service hub). Server keep-alives are
 *   frames inside that socket, not extra HTTP requests.
 * - Auth: the handshake carries the httpOnly session cookie; no token is ever exposed to scripts.
 *   Before every (re)connect we call `/bff/auth/session` so an expired access cookie is refreshed.
 * - The service closes the socket when the access token expires; we reconnect with a fresh one.
 * - Reference-counted with a short grace period, so React StrictMode's double mount and layout
 *   re-renders reuse the socket instead of opening a new one.
 * - Task pages use the same socket: `watchTask` joins the task's group on the service, so comment
 *   changes by anyone arrive as `CommentsChanged`. Groups belong to one connection, so every watched
 *   task is joined again after each (re)connect.
 */

const HUB_URL = '/bff/hubs/notifications';
const RETRY_DELAYS_MS = [0, 2_000, 5_000, 10_000, 30_000, 60_000];
const STOP_GRACE_MS = 1_000;

export type StreamHandlers = {
  onNotification?: (n: Notification) => void;
  /** Comments of a watched task were added, edited or deleted (only the id is sent; refetch them). */
  onCommentsChanged?: (taskId: number) => void;
  /** (Re)connected: anything pushed while offline was missed, so refetch. */
  onConnected?: () => void;
  /** The session cannot be refreshed. */
  onSessionEnded?: () => void;
};

const subscribers = new Set<StreamHandlers>();
let connection: HubConnection | null = null;
let stopTimer: ReturnType<typeof setTimeout> | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let attempt = 0;
let sessionEnded = false;
/** Watched task ids → how many mounted views watch them. */
const watchedTasks = new Map<number, number>();
/** Tasks the current connection has joined. Groups belong to one connection id, so this is emptied whenever a
 *  new connection is being made (start or automatic reconnect), before anything can join on it. */
const joinedTasks = new Set<number>();

const delayFor = (n: number) => RETRY_DELAYS_MS[Math.min(n, RETRY_DELAYS_MS.length - 1)];
type Handler<K extends keyof StreamHandlers> = NonNullable<StreamHandlers[K]>;
const emit = <K extends keyof StreamHandlers>(key: K, ...args: Parameters<Handler<K>>) =>
  subscribers.forEach((s) => (s[key] as ((...a: Parameters<Handler<K>>) => void) | undefined)?.(...args));

/** Joins a task's group once per connection; failures are fine (the page still works over REST). */
function join(hub: HubConnection, taskId: number): void {
  if (hub.state !== HubConnectionState.Connected || joinedTasks.has(taskId)) return;
  joinedTasks.add(taskId);
  hub.invoke('WatchTask', taskId).catch(() => joinedTasks.delete(taskId));
}

function leave(hub: HubConnection, taskId: number): void {
  if (!joinedTasks.delete(taskId) || hub.state !== HubConnectionState.Connected) return;
  hub.invoke('UnwatchTask', taskId).catch(() => undefined);
}

/** A new connection has no groups yet: join every watched task, then tell subscribers to catch up. */
function onLive(hub: HubConnection): void {
  watchedTasks.forEach((_, taskId) => join(hub, taskId));
  emit('onConnected');
}

class SessionEndedError extends Error {}

/**
 * Connection failures are expected (API restart, network drop, token expiry) and are retried
 * below, so they are reported as warnings. SignalR's default logger uses `console.error`, which
 * the Next.js dev overlay surfaces as a page error.
 */
const logger: ILogger = {
  log(level, message) {
    if (process.env.NODE_ENV !== 'development' || level < LogLevel.Warning || level === LogLevel.None) return;
    console.warn(`[notifications] ${message}`);
  },
};

/** Refreshes the access cookie if needed; the WebSocket handshake cannot do it itself. */
async function ensureSession(): Promise<void> {
  const res = await fetch('/bff/auth/session', { method: 'POST', headers: { 'X-PT-Client': 'web' }, credentials: 'same-origin' });
  if (res.ok) return;
  const error = classify(res.status, res.headers, undefined);
  if (error.kind !== 'SessionEnded') throw error;
  // Stops both our start loop and the automatic reconnect policy.
  if (!sessionEnded) {
    sessionEnded = true;
    emit('onSessionEnded');
  }
  throw new SessionEndedError();
}

function build(): HubConnection {
  const hub = new HubConnectionBuilder()
    .withUrl(HUB_URL, {
      transport: HttpTransportType.WebSockets,
      skipNegotiation: true,
      // Called before every connect and reconnect. The cookie authenticates the socket,
      // so this only refreshes it and returns no token (nothing is added to the URL).
      accessTokenFactory: async () => {
        await ensureSession();
        return '';
      },
    })
    // Never give up on transient drops; the cap keeps a down server from being hammered.
    .withAutomaticReconnect({
      nextRetryDelayInMilliseconds: (ctx) => (sessionEnded ? null : delayFor(ctx.previousRetryCount + 1)),
    })
    .configureLogging(logger)
    .build();

  hub.on('NotificationReceived', (n: Notification) => emit('onNotification', n));
  hub.on('CommentsChanged', (taskId: number) => emit('onCommentsChanged', taskId));
  hub.onreconnecting(() => joinedTasks.clear());
  hub.onreconnected(() => onLive(hub));
  // Closed for good (e.g. token expiry close, or a failed reconnect): start again while in use.
  hub.onclose(() => schedule());
  return hub;
}

async function start(): Promise<void> {
  const hub = connection;
  if (!hub || subscribers.size === 0 || sessionEnded || hub.state !== HubConnectionState.Disconnected) return;
  try {
    joinedTasks.clear();
    await hub.start();
    attempt = 0;
    onLive(hub);
  } catch {
    schedule(); // no-op once the session has ended
  }
}

function schedule(): void {
  if (!connection || subscribers.size === 0 || sessionEnded) return;
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => void start(), delayFor(++attempt));
}

/**
 * Live comments for one task while a view of it is mounted: `onChanged` runs when anyone adds, edits
 * or deletes one of its comments, and after a reconnect (changes may have been missed meanwhile).
 * Returns the stop function. Several views of the same task share one group membership.
 */
export function watchTask(taskId: number, onChanged: () => void): () => void {
  const views = (watchedTasks.get(taskId) ?? 0) + 1;
  watchedTasks.set(taskId, views);
  const unsubscribe = subscribe({ onCommentsChanged: (id) => id === taskId && onChanged(), onConnected: onChanged });
  // Socket already live: join now (if not live yet, onLive joins it on connect). `join` skips duplicates.
  if (connection) join(connection, taskId);

  return () => {
    const left = (watchedTasks.get(taskId) ?? 1) - 1;
    if (left > 0) watchedTasks.set(taskId, left);
    else {
      watchedTasks.delete(taskId);
      if (connection) leave(connection, taskId);
    }
    unsubscribe();
  };
}

/** Subscribes to pushes; returns the unsubscribe function. */
export function subscribe(handlers: StreamHandlers): () => void {
  subscribers.add(handlers);
  clearTimeout(stopTimer);
  if (!connection) {
    sessionEnded = false;
    attempt = 0;
    connection = build();
  }
  void start();

  return () => {
    subscribers.delete(handlers);
    if (subscribers.size > 0) return;
    clearTimeout(stopTimer);
    stopTimer = setTimeout(() => {
      if (subscribers.size > 0 || !connection) return;
      const hub = connection;
      connection = null;
      clearTimeout(retryTimer);
      void hub.stop();
    }, STOP_GRACE_MS);
  };
}
