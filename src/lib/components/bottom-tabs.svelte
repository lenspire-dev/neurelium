<script lang="ts">
  import { page } from '$app/state';
  import { CalendarDays, ListTree, Sun } from '@lucide/svelte';

  const tabs = [
    { href: '/', label: 'Today', icon: Sun },
    { href: '/week', label: 'Week', icon: CalendarDays },
    { href: '/plan', label: 'Plan', icon: ListTree }
  ];

  function isActive(href: string): boolean {
    return href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href);
  }
</script>

<nav
  class="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
  aria-label="Main"
>
  <div class="mx-auto grid max-w-md grid-cols-3">
    {#each tabs as tab (tab.href)}
      <a
        href={tab.href}
        aria-current={isActive(tab.href) ? 'page' : undefined}
        class="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium {isActive(tab.href)
          ? 'text-primary'
          : 'text-muted-foreground'}"
      >
        <tab.icon class="size-5" aria-hidden="true" />
        {tab.label}
      </a>
    {/each}
  </div>
</nav>
