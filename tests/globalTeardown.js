/**
 * Jest global teardown — stops the temporary mongod started in globalSetup
 * and removes its data directory.
 */
const fs = require('fs');

module.exports = async () => {
  const mongod = globalThis.__MONGOD__;
  if (!mongod) return;

  await new Promise((resolve) => {
    mongod.child.once('exit', resolve);
    mongod.child.kill();
    setTimeout(resolve, 5000);
  });

  try {
    fs.rmSync(mongod.dbPath, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch (err) {
    console.warn(`Could not remove temp test database at ${mongod.dbPath}: ${err.message}`);
  }
};
