<script lang="ts">
  import { i18n } from '#lib/i18n/index.svelte.js';
  import { SHEET_CLASS } from '#lib/state/ui.svelte.js';
  import Modal from '#lib/components/ui/modal.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Coffee, HeartHandshake, Layers, Sparkles } from '@lucide/svelte';

  let {
    open,
    overdueCount,
    overloadedMinutes,
    onClose,
    onRedistribute,
    onMicroGoal,
    onTakeRestDay
  }: {
    open: boolean;
    overdueCount: number;
    overloadedMinutes: number;
    onClose: () => void;
    onRedistribute: () => Promise<void>;
    onMicroGoal: () => void;
    onTakeRestDay: () => Promise<void>;
  } = $props();

  const tr = (trText: string, enText: string) => (i18n.locale === 'en' ? enText : trText);

  let busyAction = $state<'redistribute' | 'rest' | null>(null);

  let subtitle = $derived.by(() => {
    const parts: string[] = [];
    if (overdueCount > 0) {
      parts.push(
        tr(`${overdueCount} gecikmiş görev`, `${overdueCount} overdue ${overdueCount === 1 ? 'task' : 'tasks'}`)
      );
    }
    if (overloadedMinutes > 0) {
      parts.push(tr(`+${overloadedMinutes} dk fazla yük`, `+${overloadedMinutes} min over budget`));
    }
    if (parts.length === 0) {
      return tr(
        'Planlar esnek olmak içindir — bugünü hafifletmek için bir yol seç.',
        'Plans are meant to flex — pick a gentle way to lighten today.'
      );
    }
    return tr(
      `${parts.join(' · ')}. Suçluluk yok — bugünü yeniden dengeleyelim.`,
      `${parts.join(' · ')}. No guilt — let us rebalance today.`
    );
  });

  async function handleRedistribute() {
    if (busyAction !== null) return;
    busyAction = 'redistribute';
    try {
      await onRedistribute();
      onClose();
    } finally {
      busyAction = null;
    }
  }

  function handleMicroGoal() {
    if (busyAction !== null) return;
    onMicroGoal();
    onClose();
  }

  async function handleRestDay() {
    if (busyAction !== null) return;
    busyAction = 'rest';
    try {
      await onTakeRestDay();
      onClose();
    } finally {
      busyAction = null;
    }
  }
</script>

<Modal
  {open}
  title={tr('Planı Kurtar', 'Rescue Your Plan')}
  description={subtitle}
  class={SHEET_CLASS}
  onOpenChange={(value) => {
    if (!value) onClose();
  }}
>
  <div class="space-y-3">
    <button
      type="button"
      disabled={busyAction !== null}
      class="flex w-full items-start gap-3.5 rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/50 hover:bg-primary/5 disabled:opacity-60"
      onclick={handleRedistribute}
    >
      <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary" aria-hidden="true">
        <Layers class="size-5" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block text-sm font-semibold">
          {busyAction === 'redistribute' ? tr('Dağıtılıyor…', 'Redistributing…') : tr('Hafiflet', 'Redistribute Load')}
        </span>
        <span class="mt-0.5 block text-xs text-muted-foreground">
          {tr(
            'Gecikmiş ve kapasiteyi aşan görevleri haftanın kalan günlerine dengeli dağıt.',
            'Spread overdue and excess tasks evenly across the rest of the week.'
          )}
        </span>
      </span>
    </button>

    <button
      type="button"
      disabled={busyAction !== null}
      class="flex w-full items-start gap-3.5 rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:border-moss/60 hover:bg-moss/5 disabled:opacity-60"
      onclick={handleMicroGoal}
    >
      <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-moss/15 text-moss" aria-hidden="true">
        <Sparkles class="size-5" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block text-sm font-semibold">{tr('Mikro Hedef', 'Micro Goal')}</span>
        <span class="mt-0.5 block text-xs text-muted-foreground">
          {tr(
            'Düşük Enerji Modu’nu aç ve bugün sadece 1 kısa, kolay göreve odaklan.',
            'Enable Low-Energy Mode and focus on just 1 short, low-friction task today.'
          )}
        </span>
      </span>
    </button>

    <button
      type="button"
      disabled={busyAction !== null}
      class="flex w-full items-start gap-3.5 rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:border-amber-500/50 hover:bg-amber-500/5 disabled:opacity-60"
      onclick={handleRestDay}
    >
      <span
        class="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400"
        aria-hidden="true"
      >
        <Coffee class="size-5" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block text-sm font-semibold">
          {busyAction === 'rest' ? tr('Kaydediliyor…', 'Saving…') : tr('Dinlenme Günü', 'Take a Rest Day')}
        </span>
        <span class="mt-0.5 block text-xs text-muted-foreground">
          {tr(
            'Bugünü dinlenme günü ilan et — serin korunur ve yarın taze devam edersin.',
            'Mark today as a rest day — your streak stays safe for a fresh start tomorrow.'
          )}
        </span>
      </span>
    </button>

    <div class="flex items-center justify-between gap-2 pt-1">
      <span class="flex items-center gap-1.5 text-xs text-muted-foreground">
        <HeartHandshake class="size-3.5" aria-hidden="true" />
        {tr('Süreklilik mükemmeliyetten iyidir.', 'Consistency beats perfection.')}
      </span>
      <Button type="button" variant="ghost" size="sm" disabled={busyAction !== null} onclick={onClose}>
        {tr('Vazgeç', 'Cancel')}
      </Button>
    </div>
  </div>
</Modal>
