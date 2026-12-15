<template>
  <p v-if="!contact?.name || !contact?.address || !contact?.email" class="legal-missing">
    Angaben zum Verantwortlichen fehlen noch. Sie werden auf dem Server eingetragen
    ({{ missing.join(', ') }}).
  </p>
  <address v-else class="legal-contact">
    {{ contact.name }}<br>
    <span class="legal-lines">{{ contact.address }}</span><br>
    E-Mail: <a :href="`mailto:${contact.email}`">{{ contact.email }}</a>
  </address>
</template>

<script setup lang="ts">
const { data: contact } = await useFetch('/api/rechtliches')
const missing = computed(() => [
  !contact.value?.name && 'HANS_PRIVACY_NAME',
  !contact.value?.address && 'HANS_PRIVACY_ADDRESS',
  !contact.value?.email && 'HANS_PRIVACY_EMAIL',
].filter(Boolean) as string[])
</script>
