/** Time. All code uses this instead of Date and the global timers. */
export interface Clock {
  /** Milliseconds. Never goes backwards. */
  now(): number;
  setTimeout(callback: () => void, ms: number): Timer;
  clearTimeout(timer: Timer): void;
}
export type Timer = { readonly id: number };

/** A byte stream, such as a TCP socket or a serial port. */
export interface Connection {
  /** Queues bytes for sending. Throws if the connection is closed. */
  write(data: Uint8Array): void;
  /** Closes this side. Calling it again does nothing. The close handler is not called. */
  close(): void;
  /** Replaces the data handler. Data arrives in pieces of any size. */
  onData(handler: (data: Uint8Array) => void): void;
  /** Replaces the close handler, called once when the other side or the network ends the connection. */
  onClose(handler: (error?: Error) => void): void;
}

/** Opens a connection. Resolves when it is open and rejects when it fails. */
export type Connect = () => Promise<Connection>;
