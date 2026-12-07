// A stand-in for `@microsoft/signalr` (jsdom has no WebSocket server). Our own connection module runs
// unchanged on top of it, so tests cover the real watch / rejoin / unwatch logic. Tests drive it with
// `fakeHub()`: push server messages, drop and restore the connection, and read what was invoked.

export enum HubConnectionState {
  Disconnected = 'Disconnected',
  Connecting = 'Connecting',
  Connected = 'Connected',
  Disconnecting = 'Disconnecting',
  Reconnecting = 'Reconnecting',
}
export enum HttpTransportType {
  None = 0,
  WebSockets = 1,
  ServerSentEvents = 2,
  LongPolling = 4,
}
export enum LogLevel {
  Trace = 0,
  Debug = 1,
  Information = 2,
  Warning = 3,
  Error = 4,
  Critical = 5,
  None = 6,
}
export type ILogger = { log(level: LogLevel, message: string): void };

type Handler = (...args: unknown[]) => void;

export class FakeHubConnection {
  state = HubConnectionState.Disconnected;
  /** Every `invoke(method, ...args)` the app made, in order. */
  readonly invocations: { method: string; args: unknown[] }[] = [];
  private readonly handlers = new Map<string, Handler[]>();
  private readonly reconnecting: (() => void)[] = [];
  private readonly reconnected: (() => void)[] = [];
  private readonly closed: (() => void)[] = [];

  on(name: string, handler: Handler) {
    this.handlers.set(name, [...(this.handlers.get(name) ?? []), handler]);
  }
  onreconnecting(cb: () => void) {
    this.reconnecting.push(cb);
  }
  onreconnected(cb: () => void) {
    this.reconnected.push(cb);
  }
  onclose(cb: () => void) {
    this.closed.push(cb);
  }
  async start() {
    this.state = HubConnectionState.Connected;
  }
  async stop() {
    this.state = HubConnectionState.Disconnected;
  }
  async invoke(method: string, ...args: unknown[]) {
    this.invocations.push({ method, args });
    return true;
  }

  /** The server sends `name(...args)` to this connection. */
  push(name: string, ...args: unknown[]) {
    (this.handlers.get(name) ?? []).forEach((h) => h(...args));
  }
  /** The socket dropped and SignalR's automatic reconnect brought it back (a new connection id: no groups). */
  reconnect() {
    this.state = HubConnectionState.Reconnecting;
    this.reconnecting.forEach((cb) => cb());
    this.state = HubConnectionState.Connected;
    this.reconnected.forEach((cb) => cb());
  }
}

const hubs: FakeHubConnection[] = [];

export class HubConnectionBuilder {
  withUrl() {
    return this;
  }
  withAutomaticReconnect() {
    return this;
  }
  configureLogging() {
    return this;
  }
  build() {
    const hub = new FakeHubConnection();
    hubs.push(hub);
    return hub;
  }
}

/** Forgets what earlier tests invoked (the app keeps its socket briefly after a page unmounts, so it can outlive a test). */
export function clearFakeHubCalls(): void {
  hubs.forEach((h) => (h.invocations.length = 0));
}

/** The connection the app opened most recently. */
export function fakeHub(): FakeHubConnection {
  const hub = hubs.at(-1);
  if (!hub) throw new Error('The app has not opened a SignalR connection.');
  return hub;
}
