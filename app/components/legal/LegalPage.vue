<template>
  <main class="legal">
    <NuxtLink to="/" class="legal-brand">Hans</NuxtLink>
    <h1>{{ title }}</h1>
    <slot />
    <nav class="legal-links">
      <NuxtLink to="/datenschutz">Datenschutz</NuxtLink>
      <NuxtLink to="/konto-loeschen">Konto löschen</NuxtLink>
    </nav>
  </main>
</template>

<script setup lang="ts">
const props = defineProps<{ title: string }>()
useHead({ title: `${props.title} · Hans` })
</script>

<style>
.legal { max-width: 42rem; margin: 0 auto; padding: 3rem 1.25rem 4rem; line-height: 1.6; }
.legal .legal-brand { display: inline-block; padding: .5rem 0; font-weight: 600; color: var(--accent); text-decoration: none; }
.legal h1 { font-size: clamp(1.6rem, 7vw, 2rem); line-height: 1.2; hyphens: auto; font-weight: 600; margin: 0 0 1.5rem; }
.legal h2 { font-size: 1.15rem; font-weight: 600; margin: 2rem 0 .5rem; }
.legal p, .legal ul { margin: 0 0 .75rem; }
.legal ul { padding-left: 1.25rem; list-style: disc; }
.legal li { margin-bottom: .35rem; }
.legal a { color: inherit; text-decoration: underline; }
.legal-contact { font-style: normal; }
.legal-lines { white-space: pre-line; }
.legal-missing { background: #fbe9b7; color: var(--ink); border-radius: .5rem; padding: .75rem 1rem; }
.legal-date { color: var(--muted); font-size: .9rem; margin-top: 2rem; }
.legal-links { display: flex; gap: 1.5rem; margin-top: 3rem; font-size: .9rem; color: var(--muted); }
</style>
