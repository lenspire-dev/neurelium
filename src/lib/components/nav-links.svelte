<script lang="ts">
  import { page } from '$app/state';
  import { t, type MessageKey } from '#lib/i18n/index.svelte.js';
  import { ChartColumn, Inbox, ListTree, Sun, Target } from '@lucide/svelte';

  let { onNavigate }: { onNavigate?: () => void } = $props();

  const links: { href: string; key: MessageKey; icon: typeof Sun }[] = [
    { href: '/', key: 'nav.today', icon: Sun },
    { href: '/tasks?tab=inbox', key: 'nav.inbox', icon: Inbox },
    { href: '/tasks', key: 'nav.planLessons', icon: ListTree },
    { href: '/milestones', key: 'nav.milestones', icon: Target },
    { href: '/dashboard', key: 'nav.progress', icon: ChartColumn }
  ];

  function isActive(href: string): boolean {
    const path = page.url.pathname;
    const tab = page.url.searchParams.get('tab');
    if (href === '/') return path === '/';
    if (href === '/tasks?tab=inbox') return path.startsWith('/tasks') && tab === 'inbox';
    if (href === '/tasks') return path.startsWith('/tasks') && tab !== 'inbox';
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
