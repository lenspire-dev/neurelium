<script lang="ts">
  import { toast, type ToastKind } from '#lib/state/toast.svelte.js';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { AlertCircle, CheckCircle2, Info, TriangleAlert, Undo2, X } from '@lucide/svelte';

  function iconClass(kind: ToastKind): string {
    switch (kind) {
      case 'success':
        return 'text-moss';
      case 'warning':
        return 'text-amber-500';
      case 'error':
        return 'text-destructive';
      default:
        return 'text-primary';
    }
  }

  let undoLabel = $derived(i18n.locale === 'tr' ? 'Geri Al' : 'Undo');
</script>

{#if toast.items.length > 0}
  <div
    class="pointer-events-none fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md flex-col gap-2 md:bottom-6"
    aria-live="polite"
    aria-atomic="false"
  >
    {#each toast.items as item (item.id)}
      <div
        class="pointer-events-auto surface flex items-center gap-2.5 p-3 shadow-lg"
        role="status"
      >
        {#if item.kind === 'success'}
          <CheckCircle2 class={`size-4 shrink-0 ${iconClass(item.kind)}`} />
        {:else if item.kind === 'warning'}
          <TriangleAlert class={`size-4 shrink-0 ${iconClass(item.kind)}`} />
        {:else if item.kind === 'error'}
          <AlertCircle class={`size-4 shrink-0 ${iconClass(item.kind)}`} />
        {:else}
          <Info class={`size-4 shrink-0 ${iconClass(item.kind)}`} />
        {/if}

        <p class="min-w-0 flex-1 text-sm font-medium leading-snug">{item.message}</p>

        {#if item.canUndo}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            class="h-9 shrink-0 gap-1.5 px-2.5 font-semibold text-primary"
            onclick={() => void toast.undo(item.id)}
          >
            <Undo2 class="size-3.5" />
            {undoLabel}
          </Button>
        {/if}

        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="size-9 shrink-0"
          aria-label={t('common.close')}
          onclick={() => void toast.dismiss(item.id)}
        >
          <X class="size-4" />
        </Button>
      </div>
    {/each}
  </div>
{/if}
