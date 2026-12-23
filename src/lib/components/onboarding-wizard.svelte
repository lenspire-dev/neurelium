<script lang="ts">
  import { i18n } from '#lib/i18n/index.svelte.js';
  import { getStarterTemplates } from '#lib/presentation/starter-templates.js';
  import type { Weekday } from '#lib/domain/models/hierarchy.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import TurtleMascot from './turtle-mascot.svelte';
  import { ArrowLeft, ArrowRight, Calendar, Check, Sparkles, Target } from '@lucide/svelte';

  let {
    onApplyTemplate,
    onSkip,
    busy = false
  }: {
    onApplyTemplate: (
      templateId: string,
      examTitle?: string,
      examDate?: string,
      dailyPercent?: number,
      dailyCapacityMinutes?: number,
      restDays?: readonly Weekday[]
    ) => Promise<void>;
    onSkip: () => void;
    busy?: boolean;
  } = $props();

  const tr = (trText: string, enText: string) => (i18n.locale === 'en' ? enText : trText);

  type RhythmOption = {
    readonly id: 'light' | 'balanced' | 'intense';
    readonly dailyPercent: number;
    readonly capacityMinutes: number;
    readonly minutesHint: string;
    readonly labelTr: string;
    readonly labelEn: string;
    readonly descTr: string;
    readonly descEn: string;
  };

  const DEFAULT_RHYTHM: RhythmOption = {
    id: 'balanced',
    dailyPercent: 15,
    capacityMinutes: 90,
    minutesHint: '~90 dk',
    labelTr: 'Dengeli',
    labelEn: 'Balanced',
    descTr: 'Günlük ~90 dk · %15 hedef — düzenli ilerleme için önerilen ritim.',
    descEn: '~90 min/day · 15% target — recommended rhythm for steady progress.'
  };

  const RHYTHMS: readonly RhythmOption[] = [
    {
      id: 'light',
      dailyPercent: 10,
      capacityMinutes: 45,
      minutesHint: '~45 dk',
      labelTr: 'Hafif',
      labelEn: 'Light',
      descTr: 'Günlük ~45 dk · %10 hedef — yoğun günlerde sürdürülebilir başlangıç.',
      descEn: '~45 min/day · 10% target — sustainable start for busy days.'
    },
    DEFAULT_RHYTHM,
    {
      id: 'intense',
      dailyPercent: 25,
      capacityMinutes: 180,
      minutesHint: '~3 saat',
      labelTr: 'Yoğun',
      labelEn: 'Intense',
      descTr: 'Günlük ~3 saat · %25 hedef — sınav veya proje sprintleri için yüksek tempo.',
      descEn: '~3 hrs/day · 25% target — high pace for exam or project sprints.'
    }
  ];

  const WEEKDAY_CHIPS: readonly { day: Weekday; tr: string; en: string }[] = [
    { day: 1, tr: 'Pzt', en: 'Mon' },
    { day: 2, tr: 'Sal', en: 'Tue' },
    { day: 3, tr: 'Çar', en: 'Wed' },
    { day: 4, tr: 'Per', en: 'Thu' },
    { day: 5, tr: 'Cum', en: 'Fri' },
    { day: 6, tr: 'Cmt', en: 'Sat' },
    { day: 0, tr: 'Paz', en: 'Sun' }
  ];

  let step = $state<1 | 2 | 3>(1);
  let selectedTemplateId = $state<string>('exam');
  let examTitle = $state('');
  let examDate = $state('');
  let selectedDailyPercent = $state<number>(15);
  let selectedRestDays = $state<Weekday[]>([]);
  let submitting = $state(false);
  let submitError = $state<string | null>(null);

  let templates = $derived(getStarterTemplates(i18n.locale));
  let selectedTemplate = $derived(templates.find((item) => item.id === selectedTemplateId) ?? null);
  let selectedRhythm = $derived(
    RHYTHMS.find((item) => item.dailyPercent === selectedDailyPercent) ?? DEFAULT_RHYTHM
  );
  let isWorking = $derived(busy || submitting);

  function toggleRestDay(day: Weekday) {
    if (selectedRestDays.includes(day)) {
      selectedRestDays = selectedRestDays.filter((item) => item !== day);
    } else {
      selectedRestDays = [...selectedRestDays, day];
    }
  }

  async function handleFinish() {
    if (isWorking) return;
    submitting = true;
    submitError = null;
    try {
      const cleanTitle = examTitle.trim();
      const cleanDate = examDate.trim();
      await onApplyTemplate(
        selectedTemplateId,
        cleanTitle.length > 0 ? cleanTitle : undefined,
        cleanDate.length > 0 ? cleanDate : undefined,
        selectedDailyPercent,
        selectedRhythm.capacityMinutes,
        selectedRestDays
      );
    } catch (err) {
      submitError =
        err instanceof Error
          ? err.message
          : tr('Plan oluşturulurken bir sorun oluştu.', 'Something went wrong while creating your plan.');
    } finally {
      submitting = false;
    }
  }
</script>

<div
  class="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
  role="dialog"
  aria-modal="true"
  aria-labelledby="onboarding-wizard-title"
>
  <header class="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-5 pt-5 sm:px-8 sm:pt-7">
    <div class="flex items-center gap-2.5">
      <TurtleMascot mood="cheer" class="size-9 shrink-0" />
      <span class="font-heading text-base font-bold tracking-tight">Neurelium</span>
    </div>
    <Button
      type="button"
      variant="ghost"
      size="sm"
      class="shrink-0 text-xs text-muted-foreground"
      disabled={isWorking}
      onclick={onSkip}
    >
      {tr('Şimdilik geç', 'Skip for now')}
    </Button>
  </header>

  <main class="mx-auto my-auto w-full max-w-2xl px-5 py-6 sm:px-8 sm:py-10">
    <div class="mb-6 space-y-3">
      <div class="flex items-center justify-between gap-3">
        <p class="text-xs font-semibold uppercase tracking-wider text-primary">
          {tr(`Adım ${step} / 3`, `Step ${step} of 3`)}
        </p>
      </div>
      <h1 id="onboarding-wizard-title" class="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
        {#if step === 1}
          {tr('Nasıl başlamak istersin?', 'How would you like to start?')}
        {:else if step === 2}
          {tr('Günlük çalışma ritmini seç', 'Pick your daily rhythm')}
        {:else}
          {tr('Planın hazır!', 'Your plan is ready!')}
        {/if}
      </h1>
      <p class="text-sm text-muted-foreground">
        {#if step === 1}
          {tr(
            'Seçtiğin başlangıç yapısı ve hedef tarihi haftalık çalışma düzenini ve önerilerini şekillendirecek.',
            'Your starting structure and target date will shape your weekly schedule and recommendations.'
          )}
        {:else if step === 2}
          {tr(
            'Haftalık hedefine ulaşmak için günde ne kadar tempo rahat hissettirir? İstediğin zaman değiştirebilirsin.',
            'What daily pace feels sustainable? You can change this anytime.'
          )}
        {:else}
          {tr(
            'Seçimlerini gözden geçir ve ilk çalışma haftana hemen başla.',
            'Review your setup and jump straight into your first study week.'
          )}
        {/if}
      </p>

      <div class="grid grid-cols-3 gap-2 pt-1" role="progressbar" aria-valuenow={step} aria-valuemin={1} aria-valuemax={3}>
        {#each [1, 2, 3] as idx (idx)}
          <span
            class="h-1.5 rounded-full transition-colors {step >= idx ? 'bg-primary' : 'bg-muted'}"
          ></span>
        {/each}
      </div>
    </div>

    {#if step === 1}
      <div class="space-y-5">
        <div class="grid gap-3 sm:grid-cols-2">
          {#each templates as tpl (tpl.id)}
            {@const active = selectedTemplateId === tpl.id}
            <button
              type="button"
              class="flex items-start gap-3.5 rounded-2xl border p-4 text-left transition-all {active
                ? 'border-primary bg-primary/8 ring-1 ring-primary'
                : 'border-border bg-card hover:border-primary/40 hover:bg-muted/40'}"
              onclick={() => (selectedTemplateId = tpl.id)}
            >
              <span class="grid size-11 shrink-0 place-items-center rounded-xl bg-muted text-2xl" aria-hidden="true">
                {tpl.icon}
              </span>
              <span class="min-w-0 flex-1">
                <span class="flex items-center justify-between gap-2">
                  <span class="truncate text-sm font-semibold">{tpl.label}</span>
                  {#if active}
                    <Check class="size-4 shrink-0 text-primary" />
                  {/if}
                </span>
                <span class="mt-1 block line-clamp-2 text-xs text-muted-foreground">
                  {tpl.description}
                </span>
              </span>
            </button>
          {/each}

          <button
            type="button"
            class="flex items-start gap-3.5 rounded-2xl border p-4 text-left transition-all {selectedTemplateId === 'blank'
              ? 'border-primary bg-primary/8 ring-1 ring-primary'
              : 'border-border bg-card hover:border-primary/40 hover:bg-muted/40'}"
            onclick={() => (selectedTemplateId = 'blank')}
          >
            <span class="grid size-11 shrink-0 place-items-center rounded-xl bg-muted text-2xl" aria-hidden="true">
              ✨
            </span>
            <span class="min-w-0 flex-1">
              <span class="flex items-center justify-between gap-2">
                <span class="truncate text-sm font-semibold">{tr('Boş Başla', 'Start Blank')}</span>
                {#if selectedTemplateId === 'blank'}
                  <Check class="size-4 shrink-0 text-primary" />
                {/if}
              </span>
              <span class="mt-1 block text-xs text-muted-foreground">
                {tr('Kendi derslerini ve görevlerini sıfırdan kur.', 'Build your own subjects and tasks from scratch.')}
              </span>
            </span>
          </button>
        </div>

        <div class="space-y-3 rounded-2xl border bg-muted/35 p-4">
          <div class="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <Target class="size-3.5 text-primary" />
            <span>{tr('Opsiyonel: Hedef veya Sınav Tarihi', 'Optional: Goal or Exam Date')}</span>
          </div>
          <div class="grid gap-3 sm:grid-cols-2">
            <Input
              type="text"
              placeholder={tr('Örn. YKS 2027, IELTS, MVP Lansman', 'e.g. Final Exam, IELTS, MVP Launch')}
              bind:value={examTitle}
              aria-label={tr('Hedef adı', 'Goal title')}
              class="h-11 bg-background"
            />
            <Input
              type="date"
              bind:value={examDate}
              aria-label={tr('Hedef tarih', 'Target date')}
              class="h-11 bg-background"
            />
          </div>
        </div>

        <div class="flex justify-end pt-2">
          <Button type="button" class="h-12 w-full px-6 sm:w-auto" onclick={() => (step = 2)}>
            {tr('Devam Et', 'Continue')}
            <ArrowRight class="size-4" />
          </Button>
        </div>
      </div>
    {:else if step === 2}
      <div class="space-y-5">
        <div class="space-y-3">
          {#each RHYTHMS as rhythm (rhythm.id)}
            {@const active = selectedDailyPercent === rhythm.dailyPercent}
            <button
              type="button"
              class="flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-all {active
                ? 'border-primary bg-primary/8 ring-1 ring-primary'
                : 'border-border bg-card hover:border-primary/40 hover:bg-muted/40'}"
              onclick={() => (selectedDailyPercent = rhythm.dailyPercent)}
            >
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2">
                  <span class="font-semibold">{tr(rhythm.labelTr, rhythm.labelEn)}</span>
                  <span class="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold tabular-nums text-muted-foreground">
                    {rhythm.minutesHint} · %{rhythm.dailyPercent}
                  </span>
                </div>
                <p class="mt-1 text-xs text-muted-foreground">
                  {tr(rhythm.descTr, rhythm.descEn)}
                </p>
              </div>
              <span
                class="grid size-6 shrink-0 place-items-center rounded-full border {active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-muted-foreground/30'}"
              >
                {#if active}
                  <Check class="size-3.5" />
                {/if}
              </span>
            </button>
          {/each}
        </div>

        <div class="space-y-2.5 rounded-2xl border bg-muted/35 p-4">
          <p class="text-xs font-semibold text-muted-foreground">
            {tr('Opsiyonel: Haftalık Dinlenme Günleri (serini bozmaz)', 'Optional: Weekly Rest Days (protects your streak)')}
          </p>
          <div class="flex flex-wrap gap-1.5">
            {#each WEEKDAY_CHIPS as item (item.day)}
              {@const active = selectedRestDays.includes(item.day)}
              <button
                type="button"
                class="h-9 rounded-xl border px-3 text-xs font-semibold transition-colors {active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground'}"
                onclick={() => toggleRestDay(item.day)}
              >
                {tr(item.tr, item.en)}
              </button>
            {/each}
          </div>
        </div>

        <div class="flex items-center justify-between gap-3 pt-2">
          <Button type="button" variant="outline" class="h-12 px-5" onclick={() => (step = 1)}>
            <ArrowLeft class="size-4" />
            {tr('Geri', 'Back')}
          </Button>
          <Button type="button" class="h-12 px-6" onclick={() => (step = 3)}>
            {tr('Özeti Gör', 'Review')}
            <ArrowRight class="size-4" />
          </Button>
        </div>
      </div>
    {:else}
      <div class="space-y-5">
        <div class="space-y-3 rounded-2xl border bg-muted/40 p-5 text-sm">
          <div class="flex items-center justify-between gap-2">
            <span class="text-muted-foreground">{tr('Başlangıç Şablonu', 'Starter Template')}</span>
            <span class="font-semibold">
              {selectedTemplate ? `${selectedTemplate.icon} ${selectedTemplate.label}` : `✨ ${tr('Boş Başla', 'Start Blank')}`}
            </span>
          </div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-muted-foreground">{tr('Günlük Ritim', 'Daily Rhythm')}</span>
            <span class="font-semibold tabular-nums">
              {tr(selectedRhythm.labelTr, selectedRhythm.labelEn)} ({selectedRhythm.minutesHint} · %{selectedRhythm.dailyPercent})
            </span>
          </div>
          {#if selectedRestDays.length > 0}
            <div class="flex items-center justify-between gap-2 border-t pt-3">
              <span class="text-muted-foreground">{tr('Dinlenme Günleri', 'Rest Days')}</span>
              <span class="font-semibold">
                {WEEKDAY_CHIPS.filter((c) => selectedRestDays.includes(c.day))
                  .map((c) => tr(c.tr, c.en))
                  .join(', ')}
              </span>
            </div>
          {/if}
          {#if examTitle.trim() !== '' || examDate.trim() !== ''}
            <div class="flex items-center justify-between gap-2 border-t pt-3">
              <span class="flex items-center gap-1.5 text-muted-foreground">
                <Calendar class="size-3.5" />
                {tr('Hedef', 'Target')}
              </span>
              <span class="truncate font-semibold">
                {examTitle.trim() || tr('Hedef Tarih', 'Target Date')}
                {#if examDate.trim() !== ''}
                  · {i18n.date(examDate.trim(), { day: 'numeric', month: 'short', year: 'numeric' })}
                {/if}
              </span>
            </div>
          {/if}
        </div>

        {#if submitError}
          <p class="rounded-xl bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive" role="alert">
            {submitError}
          </p>
        {/if}

        <div class="flex items-center justify-between gap-3 pt-2">
          <Button type="button" variant="outline" class="h-12 px-5" disabled={isWorking} onclick={() => (step = 2)}>
            <ArrowLeft class="size-4" />
            {tr('Geri', 'Back')}
          </Button>
          <Button type="button" class="h-12 flex-1 sm:flex-none sm:px-7" disabled={isWorking} onclick={handleFinish}>
            <Sparkles class="size-4" />
            {isWorking ? tr('Hazırlanıyor…', 'Setting up…') : tr('Planımı Başlat', 'Start My Plan')}
          </Button>
        </div>
      </div>
    {/if}
  </main>
</div>
