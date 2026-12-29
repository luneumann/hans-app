const { existsSync } = require("node:fs");
const { join } = require("node:path");

/**
 * Alles steht in app.json. Hier kommt nur die Firebase-Datei für Mitteilungen auf Android dazu. Sie liegt nicht im
 * Repo: EAS legt sie über die Datei-Variable GOOGLE_SERVICES_JSON ab, am Mac genügt mobile/google-services.json.
 * Ohne sie baut und läuft die App normal, nur Mitteilungen gibt es auf Android dann nicht.
 */
module.exports = ({ config }) => {
  const local = join(__dirname, "google-services.json");
  const file = process.env.GOOGLE_SERVICES_JSON || (existsSync(local) ? local : null);
  return file ? { ...config, android: { ...config.android, googleServicesFile: file } } : config;
};
