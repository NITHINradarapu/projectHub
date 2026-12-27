/**
 * Mongoose plugin for collections that can hold demo data (see
 * utils/demoSandbox.js). Real documents have neither field: a TTL index
 * ignores documents where the indexed field is missing.
 */
module.exports = function demoFieldsPlugin(schema) {
  schema.add({
    demoSandbox: { type: String },
    demoExpiresAt: { type: Date },
  });
  schema.index({ demoExpiresAt: 1 }, { expireAfterSeconds: 0 });
};
