<template>
  <div class="home">
    <main>
      <img src="/hans/good.png" width="360" height="355" alt="Hans, eine lächelnde Topfpflanze">
      <h1>Hans zeigt dir, wie das Klima in deiner Wohnung ist.</h1>
      <!-- Platzhalter für die Links zu App Store und Google Play -->
      <p>Bald für iPhone und Android</p>
    </main>
    <footer>
      <NuxtLink to="/datenschutz">Datenschutz</NuxtLink>
      <NuxtLink to="/konto-loeschen">Konto löschen</NuxtLink>
    </footer>
  </div>
</template>

<style scoped>
.home { min-height: 100vh; min-height: 100svh; display: flex; flex-direction: column; padding: 2rem 1.5rem max(1rem, env(safe-area-inset-bottom)); text-align: center; }
main { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; }
img { width: clamp(180px, 34vmin, 280px); height: auto; }
h1 { max-width: 15em; margin: 2rem 0 0; font-size: clamp(1.75rem, 1.3rem + 2vw, 2.75rem); font-weight: 600; line-height: 1.2; letter-spacing: -.015em; text-wrap: balance; }
p { margin: 1rem 0 0; font-size: 1.125rem; line-height: 1.5; color: var(--muted); }
footer { display: flex; justify-content: center; gap: 1.5rem; padding-top: 2rem; }
footer a { padding: .75rem .25rem; font-size: .95rem; color: var(--muted); text-decoration: none; }
footer a:hover { color: var(--ink); text-decoration: underline; text-underline-offset: 3px; }
</style>
