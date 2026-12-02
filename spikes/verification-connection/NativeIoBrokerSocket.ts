/** A limited ioBroker Admin WebSocket protocol probe. This is not a production connection. */
export class NativeIoBrokerSocket {
  private socket: WebSocket | undefined;
  private nextId = 0;
  private pending = new Map<
    number,
    { resolve: (args: unknown[]) => void; reject: (error: Error) => void }
  >();
  private stateHandlers = new Map<string, (state: unknown) => void>();
  private ready: (() => void) | undefined;
  private failure: ((error: Error) => void) | undefined;
  private closed = false;

  async connect(
    host: string,
    port: number,
    protocol: 'http' | 'https' = 'http',
    username = '',
    password = '',
  ): Promise<void> {
    if (this.socket) throw new Error('Already connected');
    if (Boolean(username) !== Boolean(password)) {
      throw new Error('Both username and password are required');
    }

    let token: string | undefined;
    if (username) {
      const body = new URLSearchParams({
        grant_type: 'password',
        username,
        password,
        stayloggedin: 'false',
        client_id: 'ioBroker',
      });
      const response = await fetch(`${protocol}://${host}:${port}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        signal: AbortSignal.timeout(8000),
      });
      const data = (await response.json()) as { access_token?: string };
      if (!response.ok || !data.access_token) throw new Error('ioBroker authentication failed');
      token = data.access_token;
    }

    const url = new URL(`${protocol === 'https' ? 'wss' : 'ws'}://${host}:${port}/`);
    url.searchParams.set('sid', String(Date.now()));
    url.searchParams.set('name', 'n8nVerificationProbe');
    if (token) url.searchParams.set('token', token);

    this.closed = false;
    const socket = new WebSocket(url);
    this.socket = socket;
    socket.onmessage = (event) => this.handleMessage(event.data);
    socket.onclose = () => this.fail(new Error('ioBroker socket closed'));
    socket.onerror = () => this.fail(new Error('ioBroker socket error'));

    let authenticatedConnection = false;
    try {
      await new Promise<void>((resolve, reject) => {
        const signal = AbortSignal.timeout(8000);
        const onAbort = (): void => reject(new Error('ioBroker ready timeout'));
        signal.addEventListener('abort', onAbort, { once: true });
        this.ready = () => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        };
        this.failure = (error) => {
          signal.removeEventListener('abort', onAbort);
          reject(error);
        };
      });
      const [authenticated] = await this.request('authenticate');
      if (authenticated !== true) throw new Error('ioBroker authentication rejected');
      authenticatedConnection = true;
    } finally {
      if (!authenticatedConnection) this.close();
    }
  }

  async getState(id: string): Promise<unknown> {
    const [error, state] = await this.request('getState', id);
    if (error) throw new Error(String(error));
    return state;
  }

  async setState(id: string, value: unknown): Promise<void> {
    const [error] = await this.request('setState', id, value);
    if (error) throw new Error(String(error));
  }

  async subscribeState(id: string, handler: (state: unknown) => void): Promise<void> {
    this.stateHandlers.set(id, handler);
    this.send([0, ++this.nextId, 'subscribe', [[id]]]);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.failure?.(new Error('ioBroker socket closed'));
    this.ready = undefined;
    this.failure = undefined;
    for (const pending of this.pending.values()) {
      pending.reject(new Error('ioBroker socket closed'));
    }
    this.pending.clear();
    this.stateHandlers.clear();
    const socket = this.socket;
    this.socket = undefined;
    socket?.close();
  }

  private request(name: string, ...args: unknown[]): Promise<unknown[]> {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const signal = AbortSignal.timeout(8000);
      const onAbort = (): void => {
        this.pending.delete(id);
        reject(new Error(`ioBroker ${name} timeout`));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      this.pending.set(id, {
        resolve: (answer) => {
          signal.removeEventListener('abort', onAbort);
          resolve(answer);
        },
        reject: (error) => {
          signal.removeEventListener('abort', onAbort);
          reject(error);
        },
      });
      try {
        this.send([3, id, name, args]);
      } catch (error) {
        this.pending.delete(id);
        signal.removeEventListener('abort', onAbort);
        reject(error);
      }
    });
  }

  private send(frame: unknown[]): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      throw new Error('ioBroker socket is not open');
    }
    this.socket.send(JSON.stringify(frame));
  }

  private handleMessage(raw: unknown): void {
    if (typeof raw !== 'string') return;
    let frame: unknown;
    try {
      frame = JSON.parse(raw);
    } catch {
      return;
    }
    if (!Array.isArray(frame)) return;
    const [type, id, name, args] = frame;
    if (type === 1) {
      this.send([2]);
    } else if (type === 0 && name === '___ready___') {
      this.ready?.();
      this.ready = undefined;
    } else if (type === 0 && name === 'stateChange' && Array.isArray(args)) {
      const [stateId, state] = args;
      if (typeof stateId === 'string') this.stateHandlers.get(stateId)?.(state);
    } else if (type === 3 && typeof id === 'number') {
      this.pending.get(id)?.resolve(Array.isArray(args) ? args : []);
      this.pending.delete(id);
    }
  }

  private fail(error: Error): void {
    if (this.closed) return;
    this.failure?.(error);
    this.close();
  }
}
