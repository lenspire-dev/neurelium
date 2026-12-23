<script lang="ts">
  import { t } from '#lib/i18n/index.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { CalendarPlus, Check, Trash2, X } from '@lucide/svelte';

  let {
    selectedCount,
    busy,
    onAddToWeek,
    onMarkDone,
    onDelete,
    onClear
  }: {
    selectedCount: number;
    busy: boolean;
    onAddToWeek: () => Promise<void>;
    onMarkDone: () => Promise<void>;
    onDelete: () => Promise<void>;
    onClear: () => void;
  } = $props();
</script>

{#if selectedCount > 0}
  <div
    class="sticky bottom-20 z-30 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/80 bg-card/95 px-3 py-2.5 shadow-lg backdrop-blur-md md:bottom-4"
    role="region"
    aria-label="{selectedCount} görev seçildi"
    aria-live="polite"
  >
    <p class="px-1 text-sm font-bold tabular-nums text-foreground">
      {selectedCount} görev seçildi
    </p>

    <div class="flex flex-wrap items-center gap-1.5">
      <Button
        variant="default"
        size="sm"
        class="min-h-9"
        disabled={busy}
        onclick={() => void onAddToWeek()}
      >
        <CalendarPlus class="size-4" aria-hidden="true" />
        Haftaya Ekle
      </Button>

      <Button
        variant="secondary"
        size="sm"
        class="min-h-9"
        disabled={busy}
        onclick={() => void onMarkDone()}
      >
        <Check class="size-4" aria-hidden="true" />
        Tamamla
      </Button>

      <Button
        variant="destructive"
        size="sm"
        class="min-h-9"
        disabled={busy}
        onclick={() => void onDelete()}
      >
        <Trash2 class="size-4" aria-hidden="true" />
        Sil
      </Button>

      <Button
        variant="ghost"
        size="icon-sm"
        class="min-h-9 min-w-9 text-muted-foreground hover:text-foreground"
        aria-label={t('common.clear')}
        title={t('common.clear')}
        disabled={busy}
        onclick={onClear}
      >
        <X class="size-4" aria-hidden="true" />
      </Button>
    </div>
  </div>
{/if}
