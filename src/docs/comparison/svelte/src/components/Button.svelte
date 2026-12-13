<script lang="ts">
  import type { Snippet } from 'svelte';

  /*
    The button of the page.
  */
  const { variant = 'secondary', onclick, children }: { variant?: 'primary' | 'secondary'; onclick: () => void; children: Snippet } = $props();
</script>

<button class="ui-button ui-button--{variant}" type="button" {onclick}>{@render children()}</button>
