/**
 * Suchmaschinen aussperren. Per noindex statt per Disallow in robots.txt: Sonst lesen sie das
 * noindex nicht, und die Prüfer der Stores kommen womöglich nicht an die Datenschutzerklärung.
 *
 * Hier statt als routeRules-Eintrag für `/**`, weil Vercel daraus eine Route macht, die vor allen
 * anderen greift, auch vor dem Panel-Bild.
 */
export default defineEventHandler((event) => {
  setResponseHeader(event, 'X-Robots-Tag', 'noindex')
})
