<script lang="ts">
  import { i18n } from '#lib/i18n/index.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { AlertTriangle, CloudOff, RefreshCw, WifiOff } from '@lucide/svelte';

  let {
    pendingCount = 0,
    syncing = false,
    failedCount = 0,
    onRetry
  }: {
    pendingCount?: number;
    syncing?: boolean;
    failedCount?: number;
    onRetry?: () => void;
  } = $props();

  let online = $state(typeof navigator !== 'undefined' ? navigator.onLine : true);

  $effect(() => {
    if (typeof window === 'undefined') return;
    online = navigator.onLine;
    const handleOnline = () => {
      online = true;
    };
    const handleOffline = () => {
      online = false;
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  });

  let visible = $derived(!online || syncing || pendingCount > 0 || failedCount > 0);
  let isTr = $derived(i18n.locale === 'tr');

  let message = $derived.by(() => {
    if (!online) {
      if (pendingCount > 0) {
        return isTr
          ? `Çevrimdışı · ${pendingCount} değişiklik kuyrukta`
          : `Offline · ${pendingCount} changes queued`;
      }
      return isTr ? 'Çevrimdışı mod — değişiklikler kaydedilecek' : 'Offline — changes will sync later';
    }
    if (syncing) {
      return isTr ? 'Değişiklikler eşitleniyor…' : 'Syncing changes…';
    }
    if (failedCount > 0) {
      return isTr
        ? `${failedCount} değişiklik gönderilemedi`
        : `${failedCount} changes failed to sync`;
    }
    return isTr ? `${pendingCount} değişiklik bekliyor` : `${pendingCount} pending changes`;
  });

  let retryLabel = $derived(isTr ? 'Tekrar dene' : 'Retry');
</script>

{#if visible}
  <div
    class={`flex items-center justify-between gap-2 rounded-full border px-3 py-1.5 text-xs font-medium shadow-xs ${
      !online
        ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
        : failedCount > 0
          ? 'border-destructive/30 bg-destructive/10 text-destructive'
          : 'border-border bg-muted/60 text-muted-foreground'
    }`}
    role="status"
    aria-live="polite"
  >
    <span class="flex min-w-0 items-center gap-1.5">
      {#if !online}
        <WifiOff class="size-3.5 shrink-0" />
      {:else if syncing}
        <RefreshCw class="size-3.5 shrink-0 animate-spin" />
      {:else if failedCount > 0}
        <AlertTriangle class="size-3.5 shrink-0" />
      {:else}
        <CloudOff class="size-3.5 shrink-0" />
      {/if}
      <span class="truncate">{message}</span>
    </span>

    {#if online && !syncing && onRetry !== undefined && (failedCount > 0 || pendingCount > 0)}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        class="h-6 shrink-0 rounded-full px-2 text-xs font-semibold"
        onclick={onRetry}
      >
        {retryLabel}
      </Button>
    {/if}
  </div>
{/if}
