import { once } from 'node:events';
import { createConnection, createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

const address = { host: '127.0.0.1', port: 49328 };
const shutdownRequest = 'sparkly-shutdown\n';
const shutdownAcknowledgement = 'sparkly-shutting-down\n';
const connectionTimeoutMs = 1000;
const handoffTimeoutMs = 6000;

function requestShutdown(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection(address);
    let response = '';
    socket.setEncoding('utf8');
    socket.setTimeout(connectionTimeoutMs, () => socket.destroy());
    socket.once('connect', () => socket.write(shutdownRequest));
    socket.on('data', (chunk: string) => {
      response += chunk;
      if (!shutdownAcknowledgement.startsWith(response)) socket.destroy();
    });
    socket.on('error', () => socket.destroy());
    socket.once('close', () => resolve(response === shutdownAcknowledgement));
  });
}

export async function claimSingleInstanceControl(onShutdown: () => void): Promise<void> {
  // The updater includes the PID so it can only close the executable it is about to replace.
  const requests = [shutdownRequest, `sparkly-shutdown ${process.pid}\n`];
  const server = createServer((socket) => {
    let request = '';
    socket.setEncoding('utf8');
    socket.setTimeout(connectionTimeoutMs, () => socket.destroy());
    socket.on('error', () => socket.destroy());
    socket.on('data', (chunk: string) => {
      request += chunk;
      if (requests.includes(request)) {
        socket.end(shutdownAcknowledgement, onShutdown);
      } else if (!requests.some((command) => command.startsWith(request))) {
        socket.end();
      }
    });
  });

  const deadline = Date.now() + handoffTimeoutMs;
  let acknowledged = false;
  do {
    try {
      const listening = once(server, 'listening');
      server.listen(address);
      await listening;
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
    }

    if (!acknowledged) acknowledged = await requestShutdown();
    await delay(100);
  } while (Date.now() < deadline);

  throw new Error('Could not take over from the previous Sparkly instance. Close it and retry.');
}
