// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  app: {
    head: {
      title: 'Hans – Raumklima für zu Hause',
      htmlAttrs: { lang: 'de' },
      meta: [{ name: 'robots', content: 'noindex' }],
      link: [
        { rel: 'icon', href: '/favicon.ico', sizes: '16x16 32x32 48x48' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      ],
    },
  },
  css: ['~/assets/main.css'],
  runtimeConfig: {
    public: {
      // Öffentlicher TestFlight-Link für /app. Wird beim Bauen gelesen, nach dem Ändern neu ausrollen.
      hansIosTestflightUrl: process.env.HANS_IOS_TESTFLIGHT_URL ?? '',
    },
  },
  // Die Seiten sind reiner Text, der Browser braucht dafür kein JavaScript.
  features: { noScripts: 'production' },
  routeRules: {
    // Adressen des früheren Web-Dashboards
    ...Object.fromEntries(
      ['/login', '/confirm', '/camera', '/settings', '/sensors', '/sensors/**']
        .map(path => [path, { redirect: { to: '/', statusCode: 302 as const } }]),
    ),
  },
  devServer: {
    // The e-paper panel pulls its frame over the LAN, so the dev server has to
    // listen on more than loopback. By default Nuxt binds HTTP to ::1 and
    // leaves only a WebSocket socket on the wildcard address, which answers
    // plain GETs with 426 Upgrade Required.
    host: '::',
  },
  vite: {
    server: {
      // Vite rejects unknown Host headers as DNS-rebinding protection; the
      // panel addresses this machine by IP. Dev only — the deployed app runs
      // on Nitro, which has no such check.
      allowedHosts: (process.env.DEV_ALLOWED_HOSTS ?? '').split(',').filter(Boolean),
    },
  },
  nitro: {
    // Bundled into the server output so the e-paper renderer can unpack them
    // at runtime; a serverless function cannot read from the static dir.
    serverAssets: [{ baseName: 'fonts', dir: '../server/assets/fonts' }],
  },
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
})
