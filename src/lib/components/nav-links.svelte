<script lang="ts">
  import { page } from '$app/state';
  import { t, type MessageKey } from '#lib/i18n/index.svelte.js';
  import { ChartColumn, ListTree, MessageCircle, Sun } from '@lucide/svelte';

  let { onNavigate }: { onNavigate?: () => void } = $props();

  const links: { href: string; key: MessageKey; icon: typeof Sun }[] = [
    { href: '/', key: 'nav.plan', icon: Sun },
    { href: '/tasks', key: 'nav.tasks', icon: ListTree },
    { href: '/turtle', key: 'nav.turtle', icon: MessageCircle },
    { href: '/dashboard', key: 'nav.dashboard', icon: ChartColumn }
  ];

  function isActive(href: string): boolean {
    const path = page.url.pathname;
    if (href === '/') return path === '/';
    if (href === '/dashboard' && path.startsWith('/logs')) return true;
    return path.startsWith(href);
  }
</script>

<nav class="space-y-1" aria-label={t('nav.main')}>
  {#each links as link (link.href)}
    <a
      href={link.href}
      onclick={() => onNavigate?.()}
      aria-current={isActive(link.href) ? 'page' : undefined}
      class="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors {isActive(link.href)
        ? 'bg-sidebar-accent text-sidebar-accent-foreground'
        : 'text-sidebar-foreground/80 hover:bg-sidebar-accent/60'}"
    >
      <link.icon class="size-4" aria-hidden="true" />
      {t(link.key)}
    </a>
  {/each}
</nav>
