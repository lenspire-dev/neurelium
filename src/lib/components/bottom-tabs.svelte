<script lang="ts">
  import { page } from '$app/state';
  import { app } from '#lib/state/app.svelte.js';
  import { timer } from '#lib/state/timer.svelte.js';
  import { ui } from '#lib/state/ui.svelte.js';
  import { t, type MessageKey } from '#lib/i18n/index.svelte.js';
  import { ChartColumn, ListTree, Plus, Sun, Target, Timer } from '@lucide/svelte';

  type Tab = { href: string; key: MessageKey; icon: typeof Sun };
  const left: Tab[] = [
    { href: '/', key: 'nav.today', icon: Sun },
    { href: '/tasks', key: 'nav.plan', icon: ListTree }
  ];
  const right: Tab[] = [
    { href: '/milestones', key: 'nav.milestones', icon: Target },
    { href: '/dashboard', key: 'nav.progress', icon: ChartColumn }
  ];

  function isActive(href: string): boolean {
    const path = page.url.pathname;
    if (href === '/') return path === '/';
    // Activity is opened from the dashboard, so it belongs to that tab.
    if (href === '/dashboard' && path.startsWith('/logs')) return true;
    return path.startsWith(href);
  }

  let timerActive = $derived(
    timer.status === 'running' || (timer.status === 'paused' && timer.remainingSeconds > 0)
  );
  let showCenter = $derived(app.canEditPlan || app.canRecordProgress || timerActive);
</script>

{#snippet tab(item: Tab)}
  <a
    href={item.href}
    aria-current={isActive(item.href) ? 'page' : undefined}
    class="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium {isActive(item.href)
      ? 'text-primary'
      : 'text-muted-foreground'}"
  >
    <item.icon class="size-5" aria-hidden="true" />
    {t(item.key)}
  </a>
{/snippet}

<nav
  class="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
  aria-label={t('nav.main')}
>
  <div class="mx-auto grid max-w-md items-end {showCenter ? 'grid-cols-5' : 'grid-cols-4'}">
    {#each left as item (item.href)}{@render tab(item)}{/each}
    {#if timerActive}
      <div class="flex justify-center">
        <button
          type="button"
          class="relative -mt-5 mb-2 grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 transition-transform active:scale-95"
          aria-label={t('timer.restore')}
          onclick={() => timer.restore()}
        >
          {#if timer.status === 'running'}
            <span
              class="absolute inset-0 rounded-full bg-primary/40 animate-ping"
              aria-hidden="true"
            ></span>
          {/if}
          <Timer class="relative size-6 {timer.status === 'running' ? 'animate-pulse' : ''}" />
          <span
            class="absolute -right-0.5 -top-0.5 size-3 rounded-full border-2 border-background bg-moss {timer.status === 'running' ? 'animate-pulse' : ''}"
            aria-hidden="true"
          ></span>
        </button>
      </div>
    {:else if app.canEditPlan}
      <div class="flex justify-center">
        <button
          type="button"
          class="-mt-5 mb-2 grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 transition-transform active:scale-95"
          aria-label={t('quickAdd.open')}
          onclick={() => (ui.quickAddOpen = true)}
        >
          <Plus class="size-6" />
        </button>
      </div>
    {:else if app.canRecordProgress}
      <div class="flex justify-center">
        <button
          type="button"
          class="-mt-5 mb-2 grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 transition-transform active:scale-95"
          aria-label={t('timer.openQuick')}
          onclick={() => timer.openQuick()}
        >
          <Timer class="size-6" />
        </button>
      </div>
    {/if}
    {#each right as item (item.href)}{@render tab(item)}{/each}
  </div>
</nav>
