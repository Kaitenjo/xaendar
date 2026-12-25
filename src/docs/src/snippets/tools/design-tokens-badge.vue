<template>
  <span class="badge"><slot /></span>
</template>

<style scoped>
.badge {
  /* Checked, as the custom properties of every other file of the project */
  background: var(--app-accent);
  padding: var(--app-gap);
}
</style>
