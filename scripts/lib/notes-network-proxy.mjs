import { createServer, request } from 'node:http';

/** Fixture-only fault injection: actually reset established streams, not just navigator flags. */
export async function createNotesNetworkProxy(upstream) {
  const target = new URL(upstream);
  if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1')
    throw new Error('Fixture proxy must target its loopback server');
  let online = true;
  const sockets = new Set();
  const requests = new Set();
  const server = createServer((req, res) => {
    if (!online) {
      req.socket.destroy();
      return;
    }
    const forwarded = request(
      {
        hostname: target.hostname,
        port: target.port,
        path: req.url,
        method: req.method,
        headers: req.headers,
      },
      (response) => {
        res.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(res);
      }
    );
    requests.add(forwarded);
    forwarded.on('close', () => requests.delete(forwarded));
    forwarded.on('error', () => res.destroy());
    res.on('close', () => forwarded.destroy());
    req.pipe(forwarded);
  });
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  let closed;
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    setOnline(value) {
      online = value;
      if (!online) {
        for (const socket of sockets) socket.destroy();
        for (const pending of requests) pending.destroy();
      }
    },
    close() {
      closed ??= new Promise((resolve, reject) => {
        online = false;
        for (const socket of sockets) socket.destroy();
        for (const pending of requests) pending.destroy();
        server.close((error) => (error ? reject(error) : resolve()));
      });
      return closed;
    },
  };
}
