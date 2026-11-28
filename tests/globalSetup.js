/**
 * Jest global setup — gives the test suite its own throwaway database so it
 * can never touch the database configured in .env.
 *
 * - If MONGO_URL_TEST is set, that database is used as-is.
 * - Otherwise a temporary local `mongod` is started on a free port with an
 *   empty data directory (set MONGOD_BIN if mongod is not on your PATH).
 *
 * dotenv never overrides variables that are already set, so the MONGO_URL
 * assigned here wins over the one in .env when app.js loads.
 */
const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function waitForPort(port, child, timeoutMs = 30000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    let exited = false;
    child.once('exit', (code) => {
      exited = true;
      reject(new Error(`mongod exited early with code ${code}`));
    });
    child.once('error', (err) => {
      exited = true;
      reject(
        new Error(
          `Could not start mongod (${err.message}). Install MongoDB, set MONGOD_BIN ` +
            'to the mongod binary, or set MONGO_URL_TEST to a disposable test database.',
        ),
      );
    });

    const attempt = () => {
      if (exited) return;
      const socket = net.connect(port, '127.0.0.1');
      socket.once('connect', () => {
        socket.destroy();
        resolve();
      });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() - started > timeoutMs) {
          return reject(new Error('Timed out waiting for mongod to start'));
        }
        setTimeout(attempt, 200);
      });
    };
    attempt();
  });
}

module.exports = async () => {
  process.env.NODE_ENV = 'test';
  process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-session-secret';

  if (process.env.MONGO_URL_TEST) {
    process.env.MONGO_URL = process.env.MONGO_URL_TEST;
    return;
  }

  const port = await getFreePort();
  const dbPath = fs.mkdtempSync(path.join(os.tmpdir(), 'projecthub-test-db-'));
  const mongodBin = process.env.MONGOD_BIN || 'mongod';

  const child = spawn(
    mongodBin,
    ['--dbpath', dbPath, '--port', String(port), '--bind_ip', '127.0.0.1'],
    { stdio: 'ignore' },
  );

  try {
    await waitForPort(port, child);
  } catch (err) {
    child.kill();
    fs.rmSync(dbPath, { recursive: true, force: true });
    throw err;
  }

  globalThis.__MONGOD__ = { child, dbPath };
  process.env.MONGO_URL = `mongodb://127.0.0.1:${port}/projecthub_test`;
};
