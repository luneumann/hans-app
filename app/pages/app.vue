<template>
  <div class="hh">
    <header class="hh-head">
      <img src="/hans/good.png" width="360" height="355" alt="Hans, eine lächelnde Topfpflanze">
      <h1><span>Hans Hauswart</span></h1>
      <p>Hans ist bei dir eingezogen. Mit der App siehst du, wie warm und feucht es bei dir zu Hause ist.</p>
    </header>

    <main>
      <section class="hh-card" aria-labelledby="hh-iphone">
        <h2 id="hh-iphone" class="hh-pink">iPhone</h2>
        <template v-if="links.ios">
          <ol class="hh-steps">
            <li>Lade zuerst Apples App <a :href="links.testflightApp">TestFlight</a>.</li>
            <li>Dann hier tippen:</li>
          </ol>
          <a :href="links.ios" class="hh-button">Hans Hauswart fürs iPhone</a>
        </template>
        <p v-else class="hh-soon" role="note">Kommt bald, frag Luki</p>
      </section>

      <section class="hh-card" aria-labelledby="hh-android">
        <h2 id="hh-android" class="hh-green">Android</h2>
        <template v-if="links.android">
          <a :href="links.android" class="hh-button">Hans Hauswart für Android</a>
          <ol class="hh-steps">
            <li>Fragt dein Browser, ob er Apps installieren darf: erlauben.</li>
            <li>Die geladene Datei öffnen und „Installieren“ tippen.</li>
            <li>Warnt Play Protect, „Trotzdem installieren“ tippen.</li>
          </ol>
          <p class="hh-note">Neue Versionen gibt es hier. Einfach über die alte installieren, deine Daten bleiben.</p>
        </template>
        <p v-else class="hh-soon" role="note">Kommt bald, frag Luki</p>
      </section>

      <p class="hh-next">
        Danach öffnest du Hans Hauswart und meldest dich mit deiner Mail-Adresse und dem Code aus der Mail an.
        Deinen Sparrow richtest du so ein, wie es auf der Karte in der Box steht.
      </p>
    </main>

    <footer class="hh-foot">
      <a :href="links.help">Hilfe</a>
      <NuxtLink to="/datenschutz">Datenschutz</NuxtLink>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { appLadenLinks } from '#shared/app-laden'

const { hansIosTestflightUrl } = useRuntimeConfig().public
const { data: server } = await useFetch('/api/app-laden')
const links = computed(() => appLadenLinks(hansIosTestflightUrl, server.value))

useHead({ title: 'App laden · Hans Hauswart', bodyAttrs: { class: 'hh-body' } })
</script>

<style>
body.hh-body { background: var(--hh-cream); color: var(--hh-ink); }

.hh {
  max-width: 30rem; margin: 0 auto;
  padding: max(2rem, env(safe-area-inset-top)) 1.25rem max(1.5rem, env(safe-area-inset-bottom));
  line-height: 1.55;
}

.hh-head { text-align: center; }
.hh-head img { width: 8.5rem; height: auto; }
.hh-head h1 { margin: .75rem 0 0; font-size: clamp(2.1rem, 9vw, 2.6rem); font-weight: 600; line-height: 1.1; letter-spacing: -.02em; }
/* Gelber Strich wie mit Wachsmalkreide unter dem Namen, die Farbe des Topfs */
.hh-head h1 span {
  padding: 0 .1em;
  background: linear-gradient(transparent 62%, var(--hh-yellow) 62%, var(--hh-yellow) 92%, transparent 92%);
}
.hh-head p { margin: 1rem auto 0; max-width: 22rem; font-size: 1.075rem; }

.hh main { margin-top: 2rem; display: grid; gap: 1rem; }

.hh-card { background: var(--hh-surface); border-radius: 22px; padding: 1.25rem 1.25rem 1.35rem; }
.hh-card h2 { display: flex; align-items: center; gap: .55rem; margin: 0 0 .75rem; font-size: 1.25rem; font-weight: 600; }
.hh-card h2::before { content: ''; width: .7rem; height: .7rem; border-radius: 999px; background: currentColor; }
.hh-card h2.hh-pink::before { background: var(--hh-pink); }
.hh-card h2.hh-green::before { background: var(--hh-green); }

.hh-steps { margin: 0; padding-left: 1.4rem; }
.hh-steps li { margin: .3rem 0; padding-left: .2rem; }
.hh-steps li::marker { color: var(--hh-pink-text); font-weight: 600; }
.hh-card a:not(.hh-button) { color: inherit; text-decoration: underline; text-decoration-color: var(--hh-pink); text-decoration-thickness: 2px; text-underline-offset: 3px; }

.hh-button {
  display: flex; align-items: center; justify-content: center; min-height: 3.5rem; margin: .9rem 0;
  padding: .75rem 1rem; border-radius: 999px; background: var(--hh-green-deep); color: #fff;
  font-size: 1.075rem; font-weight: 600; text-align: center; text-decoration: none;
  transition: background-color .12s, transform .12s;
}
.hh-button:hover { background: var(--hh-green-press); }
.hh-button:active { background: var(--hh-green-press); transform: scale(.98); }
.hh-button:focus-visible { outline: 3px solid var(--hh-ink); outline-offset: 3px; }
.hh-card > .hh-button:last-child { margin-bottom: 0; }

/* Ruhiger Platzhalter statt des Knopfs, nicht klickbar */
.hh-soon {
  display: flex; align-items: center; justify-content: center; min-height: 3.5rem; margin: 0;
  border-radius: 999px; background: var(--hh-quiet); color: var(--hh-muted); font-weight: 600;
}

.hh-note { margin: .75rem 0 0; font-size: .95rem; color: var(--hh-muted); }
.hh-next { margin: .75rem .25rem 0; }

.hh-foot { display: flex; justify-content: center; gap: 2rem; margin-top: 2.5rem; }
.hh-foot a { padding: .75rem .25rem; color: var(--hh-muted); text-decoration: underline; text-underline-offset: 3px; }
.hh-foot a:hover { color: var(--hh-ink); }
</style>
