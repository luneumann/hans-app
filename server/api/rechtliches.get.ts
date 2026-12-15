/**
 * Verantwortlicher für Datenschutzerklärung und Löschseite. Die Angaben stehen nur in den
 * Umgebungsvariablen des Servers, nie im Repo. Fehlt eine, ist das Feld null und die Seite sagt es.
 */
export default defineEventHandler(() => {
  const read = (key: string) => {
    const v = process.env[key]?.trim()
    return v ? v.replace(/\\+n/g, '\n') : null
  }
  return {
    name: read('HANS_PRIVACY_NAME'),
    address: read('HANS_PRIVACY_ADDRESS'),
    email: read('HANS_PRIVACY_EMAIL'),
  }
})
