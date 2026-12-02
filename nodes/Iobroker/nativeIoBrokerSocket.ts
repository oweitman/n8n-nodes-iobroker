/** ioBroker Admin protocol over Node.js native WebSocket. */
export class NativeIoBrokerSocket {
  private socket: WebSocket | undefined;
  private nextId = 0;
  private pending = new Map<
    number,
    { resolve: (args: unknown[]) => void; reject: (error: Error) => void }
  >();
  private stateHandlers = new Map<string, (state: unknown) => void>();
  private objectHandlers = new Map<string, (object: unknown) => void>();
  private fileHandlers = new Map<string, (id: string, fileName: string, size?: number) => void>();
  private logHandlers = new Set<(message: unknown) => void>();
  private ready: (() => void) | undefined;
  private failure: ((error: Error) => void) | undefined;
  private closed = false;
  private established = false;
  private reconnecting = false;
  private generation = 0;
  private settings:
    | { host: string; port: number; protocol: 'http' | 'https'; username: string; password: string }
    | undefined;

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

    this.settings = { host, port, protocol, username, password };
    this.closed = false;
    let connected = false;
    try {
      await this.open(this.generation);
      this.established = true;
      connected = true;
    } finally {
      if (!connected) this.close();
    }
  }

  private async open(generation: number): Promise<void> {
    const { host, port, protocol, username, password } = this.settings!;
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
      if (!response.ok || !data.access_token) {
        throw new Error('ioBroker authentication failed. Check username and password.');
      }
      token = data.access_token;
    }
    if (this.closed || generation !== this.generation) throw new Error('ioBroker socket closed');

    const url = new URL(`${protocol === 'https' ? 'wss' : 'ws'}://${host}:${port}/`);
    url.searchParams.set('sid', String(Date.now()));
    url.searchParams.set('name', 'n8nVerificationProbe');
    if (token) url.searchParams.set('token', token);

    const socket = new WebSocket(url);
    this.socket = socket;
    socket.onmessage = (event) => {
      if (this.socket === socket) this.handleMessage(event.data);
    };
    socket.onclose = () => this.fail(new Error('ioBroker socket closed'), socket);
    socket.onerror = () =>
      this.fail(
        new Error(
          `Could not connect to ioBroker Admin at ${host}:${port} over ${protocol}. Check the address, protocol, and certificate trust.`,
        ),
        socket,
      );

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
      if (this.closed || generation !== this.generation) throw new Error('ioBroker socket closed');
      authenticatedConnection = true;
      this.failure = undefined;
    } finally {
      if (!authenticatedConnection) {
        this.ready = undefined;
        this.failure = undefined;
        if (this.socket === socket) this.socket = undefined;
        socket.close();
      }
    }
  }

  async getState(id: string): Promise<any> {
    const [error, state] = await this.request('getState', id);
    if (error) throw new Error(String(error));
    return state;
  }

  async getObject(id: string): Promise<any> {
    const [error, object] = await this.request('getObject', id);
    if (error) throw new Error(String(error));
    return object;
  }

  async setObject(id: string, object: unknown): Promise<void> {
    const [error] = await this.request('setObject', id, object);
    if (error) throw new Error(String(error));
  }

  async readFile(namespace: string, fileName: string): Promise<{ file: unknown; mimeType: string }> {
    const [error, file, mimeType] = await this.request('readFile', namespace, fileName);
    if (error) throw new Error(String(error));
    return { file, mimeType: String(mimeType || '') };
  }

  async getLogs(host: string, count: number): Promise<string[]> {
    const [logs] = await this.request('sendToHost', host, 'getLogs', count);
    return Array.isArray(logs) ? logs : [];
  }

  async getCompactHosts(): Promise<Array<{ _id: string; common: { name: string } }>> {
    const [error, hosts] = await this.request('getCompactHosts');
    if (error) throw new Error(String(error));
    return Array.isArray(hosts) ? hosts : [];
  }

  async getObjectViewSystem(
    type: string,
    start: string,
    end: string,
  ): Promise<Record<string, any>> {
    const [error, view] = await this.request('getObjectView', 'system', type, {
      startkey: start,
      endkey: end,
    });
    if (error) throw new Error(String(error));
    const result: Record<string, any> = {};
    if (view && typeof view === 'object' && 'rows' in view && Array.isArray(view.rows)) {
      for (const row of view.rows) result[row.id] = row.value;
    }
    return result;
  }

  log(text: string, level: string): void {
    this.send([0, ++this.nextId, 'log', [text, level]]);
  }

  async registerLogHandler(handler: (message: unknown) => void): Promise<void> {
    if (this.logHandlers.has(handler)) return;
    this.logHandlers.add(handler);
    if (this.logHandlers.size === 1) {
      let subscribed = false;
      try {
        const [error] = await this.request('requireLog', true);
        if (error) throw new Error(String(error));
        subscribed = true;
      } finally {
        if (!subscribed) this.logHandlers.delete(handler);
      }
    }
  }

  async unregisterLogHandler(handler: (message: unknown) => void): Promise<void> {
    this.logHandlers.delete(handler);
    if (this.logHandlers.size === 0 && this.socket?.readyState === WebSocket.OPEN) {
      const [error] = await this.request('requireLog', false);
      if (error) throw new Error(String(error));
    }
  }

  async setState(id: string, value: unknown): Promise<void> {
    const [error] = await this.request('setState', id, value);
    if (error) throw new Error(String(error));
  }

  async subscribeState(id: string, handler: (state: unknown) => void): Promise<void> {
    this.stateHandlers.set(id, handler);
    this.send([0, ++this.nextId, 'subscribe', [[id]]]);
  }

  unsubscribeState(id: string): void {
    this.stateHandlers.delete(id);
    this.send([0, ++this.nextId, 'unsubscribe', [[id]]]);
  }

  subscribeObject(id: string, handler: (object: unknown) => void): void {
    this.objectHandlers.set(id, handler);
    this.send([0, ++this.nextId, 'subscribeObjects', [[id]]]);
  }

  unsubscribeObject(id: string): void {
    this.objectHandlers.delete(id);
    this.send([0, ++this.nextId, 'unsubscribeObjects', [[id]]]);
  }

  subscribeFiles(
    id: string,
    patterns: string | string[],
    handler: (id: string, fileName: string, size?: number) => void,
  ): void {
    const filePatterns = Array.isArray(patterns) ? patterns : [patterns];
    for (const pattern of filePatterns) this.fileHandlers.set(`${id}$%$${pattern}`, handler);
    this.send([0, ++this.nextId, 'subscribeFiles', [id, filePatterns]]);
  }

  unsubscribeFiles(id: string, patterns: string | string[], _handler?: unknown): void {
    const filePatterns = Array.isArray(patterns) ? patterns : [patterns];
    for (const pattern of filePatterns) this.fileHandlers.delete(`${id}$%$${pattern}`);
    this.send([0, ++this.nextId, 'unsubscribeFiles', [id, filePatterns]]);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.generation++;
    this.established = false;
    this.settings = undefined;
    this.failure?.(new Error('ioBroker socket closed'));
    this.ready = undefined;
    this.failure = undefined;
    for (const pending of this.pending.values()) {
      pending.reject(new Error('ioBroker socket closed'));
    }
    this.pending.clear();
    this.stateHandlers.clear();
    this.objectHandlers.clear();
    this.fileHandlers.clear();
    this.logHandlers.clear();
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
    } else if (type === 0 && name === 'objectChange' && Array.isArray(args)) {
      const [objectId, object] = args;
      if (typeof objectId === 'string') this.objectHandlers.get(objectId)?.(object);
    } else if (type === 0 && name === 'fileChange' && Array.isArray(args)) {
      const [namespace, fileName, size] = args;
      if (typeof namespace === 'string' && typeof fileName === 'string') {
        this.fileHandlers.get(`${namespace}$%$${fileName}`)?.(namespace, fileName, size);
      }
    } else if (type === 0 && name === 'log' && Array.isArray(args)) {
      for (const handler of this.logHandlers) handler(args[0]);
    } else if (type === 3 && typeof id === 'number') {
      this.pending.get(id)?.resolve(Array.isArray(args) ? args : []);
      this.pending.delete(id);
    }
  }

  private fail(error: Error, socket: WebSocket): void {
    if (this.closed || this.socket !== socket) return;
    this.failure?.(error);
    this.failure = undefined;
    this.ready = undefined;
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
    this.socket = undefined;
    socket.close();
    if (this.established && !this.reconnecting) void this.reconnect();
  }

  private async reconnect(): Promise<void> {
    this.reconnecting = true;
    const generation = this.generation;
    try {
      while (!this.closed && generation === this.generation) {
        await new Promise<void>((resolve) => {
          AbortSignal.timeout(500).addEventListener('abort', () => resolve(), { once: true });
        });
        if (this.closed || generation !== this.generation) break;
        try {
          await this.open(generation);
          for (const id of this.stateHandlers.keys()) this.send([0, ++this.nextId, 'subscribe', [[id]]]);
          for (const id of this.objectHandlers.keys()) this.send([0, ++this.nextId, 'subscribeObjects', [[id]]]);
          for (const key of this.fileHandlers.keys()) {
            const separator = key.indexOf('$%$');
            this.send([0, ++this.nextId, 'subscribeFiles', [key.slice(0, separator), [key.slice(separator + 3)]]]);
          }
          if (this.logHandlers.size) {
            const [error] = await this.request('requireLog', true);
            if (error) throw new Error(String(error));
          }
          return;
        } catch {
          // Keep trying while the workflow still owns this connection.
        }
      }
    } finally {
      this.reconnecting = false;
      if (this.established && !this.closed && !this.socket) void this.reconnect();
    }
  }
}
