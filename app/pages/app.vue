<template>
  <LegalPage title="App laden">
    <p>Hans Hauswart zeigt dir Temperatur und Luftfeuchte deiner Sparrows.</p>

    <h2>iPhone</h2>
    <ol class="app-steps">
      <li>Lade <a :href="links.testflightApp">TestFlight aus dem App Store</a>.</li>
      <li v-if="links.ios">
        Installiere Hans Hauswart über TestFlight:
        <a :href="links.ios" class="app-button">Hans Hauswart für iPhone laden</a>
      </li>
      <li v-else>Hans Hauswart für iPhone: <span class="app-soon">Kommt bald, frag Luki.</span></li>
    </ol>

    <h2>Android</h2>
    <template v-if="links.android">
      <a :href="links.android" class="app-button">Hans Hauswart für Android laden</a>
      <ol class="app-steps">
        <li>Fragt Android, ob dein Browser Apps installieren darf, tippe auf „Einstellungen“ und erlaube es.</li>
        <li>Öffne die geladene Datei und tippe auf „Installieren“.</li>
        <li>Warnt Play Protect vor einer unbekannten App, tippe auf „Trotzdem installieren“.</li>
      </ol>
      <p>Neue Versionen gibt es hier. Installiere sie einfach über die alte, deine Daten bleiben.</p>
    </template>
    <p v-else class="app-soon">Kommt bald, frag Luki.</p>

    <h2>Danach</h2>
    <ol class="app-steps">
      <li>Öffne Hans Hauswart.</li>
      <li>Leg ein Konto mit deiner Mail-Adresse an.</li>
      <li>Gib den Code aus der Mail ein.</li>
      <li>Richte deinen Sparrow ein, wie es auf der Karte in der Box steht.</li>
    </ol>

    <h2>Hilfe</h2>
    <p>Klappt etwas nicht, schreib eine Mail an:</p>
    <LegalContact />
    <p>Was mit deinen Daten passiert, steht in der <NuxtLink to="/datenschutz">Datenschutzerklärung</NuxtLink>.</p>
  </LegalPage>
</template>

<script setup lang="ts">
import { appLadenLinks } from '#shared/app-laden'

const { hansIosTestflightUrl } = useRuntimeConfig().public
const { data: server } = await useFetch('/api/app-laden')
const links = computed(() => appLadenLinks(hansIosTestflightUrl, server.value?.android === true))
</script>

<style>
.legal ol.app-steps { margin: 0 0 .75rem; padding-left: 1.5rem; }
.legal ol.app-steps li { margin-bottom: .5rem; padding-left: .25rem; }
.legal a.app-button {
  display: block; margin: .75rem 0 1rem; padding: .9rem 1rem; border-radius: .75rem;
  background: var(--accent); color: #fff; font-weight: 600; text-align: center; text-decoration: none;
}
.legal a.app-button:hover { background: #00227a; }
.legal .app-soon { color: var(--muted); font-weight: 600; }
.legal .legal-contact + p { margin-top: .75rem; }
</style>
