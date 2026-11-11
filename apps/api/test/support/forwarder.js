"use strict";

// P8: a small TCP forwarder. gc-api connects through it, and a test closes it to take "the database"
// away, without any control over Docker and without touching any other container. It binds to
// 127.0.0.1 only.
//
//   const fwd = await createForwarder(databaseUrl);  // open, on a free port, to the URL's host and port
//   fwd.url        the same URL with this forwarder's port: same credentials, same database
//   fwd.port       a number, kept across close and open
//   fwd.address()  the listening address, or null while closed
//   await fwd.close()  stop listening and destroy every connection: new ones get ECONNREFUSED
//   await fwd.open()   listen again on the same port
//   fwd.connections()  how many client connections are live now

const net = require("node:net");

const LOOPBACK = "127.0.0.1";
const REOPEN_TRIES = 40;
const REOPEN_WAIT_MS = 50;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function createForwarder(databaseUrl) {
  const target = new URL(databaseUrl);
  const targetHost = target.hostname;
  const targetPort = Number(target.port || 3306);
  const sockets = new Set();
  let server = null;
  let port = 0;

  const track = (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy());
    return socket;
  };

  const listen = () =>
    new Promise((resolve, reject) => {
      const next = net.createServer((client) => {
        track(client);
        const upstream = track(net.connect(targetPort, targetHost));
        client.on("close", () => upstream.destroy());
        upstream.on("close", () => client.destroy());
        client.pipe(upstream);
        upstream.pipe(client);
      });
      next.once("error", reject);
      next.listen(port, LOOPBACK, () => {
        next.removeListener("error", reject);
        next.on("error", () => {});
        server = next;
        port = next.address().port;
        resolve();
      });
    });

  async function open() {
    if (server) return;
    for (let attempt = 1; ; attempt += 1) {
      try {
        await listen();
        return;
      } catch (err) {
        // The old listener's port can take a moment to come back.
        if (err.code !== "EADDRINUSE" || attempt >= REOPEN_TRIES) throw err;
        await delay(REOPEN_WAIT_MS);
      }
    }
  }

  async function close() {
    const closing = server;
    server = null;
    if (closing) {
      const closed = new Promise((resolve) => closing.close(() => resolve()));
      for (const socket of sockets) socket.destroy();
      await closed;
    }
    for (const socket of sockets) socket.destroy();
  }

  await open();

  return {
    get port() {
      return port;
    },
    get url() {
      const url = new URL(databaseUrl);
      url.hostname = LOOPBACK;
      url.port = String(port);
      return url.href;
    },
    address: () => (server ? server.address() : null),
    connections: () => sockets.size,
    open,
    close,
  };
}

module.exports = { createForwarder };
