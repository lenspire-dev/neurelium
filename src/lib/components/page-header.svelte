<script lang="ts">
  import type { Snippet } from 'svelte';
  import { ChevronLeft } from '@lucide/svelte';

  let {
    title,
    subtitle,
    back,
    actions
  }: {
    title: string;
    subtitle?: string;
    /** Link to the screen this one is opened from. */
    back?: { href: string; label: string };
    actions?: Snippet;
  } = $props();
</script>

<header class="space-y-1">
  {#if back}
    <a
      href={back.href}
      class="-ml-1 inline-flex min-h-10 items-center gap-0.5 rounded-full pr-2 text-sm font-medium text-muted-foreground hover:text-foreground"
    >
      <ChevronLeft class="size-4" />{back.label}
    </a>
  {/if}
  <div class="flex flex-wrap items-end justify-between gap-3">
    <div class="min-w-0">
      <h1 class="text-3xl font-bold tracking-tight">{title}</h1>
      {#if subtitle}<p class="mt-1 text-sm text-muted-foreground">{subtitle}</p>{/if}
    </div>
    {#if actions}{@render actions()}{/if}
  </div>
</header>
