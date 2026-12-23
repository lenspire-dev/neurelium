<script lang="ts">
  import './layout.css';
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import type { Snippet } from 'svelte';
  import { app } from '#lib/state/app.svelte.js';
  import { theme } from '#lib/state/theme.svelte.js';
  import { timer } from '#lib/state/timer.svelte.js';
  import { toast } from '#lib/state/toast.svelte.js';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import LoginScreen from '#lib/components/login-screen.svelte';
  import AppShell from '#lib/components/app-shell.svelte';
  import ConfirmDialog from '#lib/components/confirm-dialog.svelte';
  import { LoaderCircle } from '@lucide/svelte';

  let { children }: { children: Snippet } = $props();
  let isPublicRoute = $derived(
    page.url.pathname === '/accept-invite' ||
      page.url.pathname === '/reset-password' ||
      page.url.pathname === '/verify-email'
  );

  onMount(() => {
    theme.init();
    document.documentElement.lang = i18n.locale;
    void app.init();

    let lastSync = Date.now();
    const sync = () => {
      if (document.visibilityState !== 'visible' || app.session !== 'signed-in') return;
      if (app.busy || Date.now() - lastSync < 30_000) return;
      lastSync = Date.now();
      void app.refresh();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (timer.open && !timer.minimized) {
        event.preventDefault();
        timer.minimize();
      }
    };
    const flushPending = () => {
      void toast.flushPendingCommits();
    };

    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('beforeunload', flushPending);
    window.addEventListener('pagehide', flushPending);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('focus', sync);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('beforeunload', flushPending);
      window.removeEventListener('pagehide', flushPending);
    };
  });
</script>

<svelte:head>
  <title>Neurelium</title>
</svelte:head>

{#if app.session === 'loading'}
  <div class="grid min-h-dvh place-items-center">
    <LoaderCircle class="size-6 animate-spin text-muted-foreground" aria-label={t('common.loading')} />
  </div>
{:else if app.session === 'signed-out'}
  {#if isPublicRoute}
    {@render children()}
  {:else}
    <LoginScreen />
  {/if}
{:else if isPublicRoute && app.workspace === null}
  <main class="min-h-dvh bg-background px-4 py-10">
    {@render children()}
  </main>
{:else}
  <AppShell>
    {@render children()}
  </AppShell>
{/if}

<ConfirmDialog />
