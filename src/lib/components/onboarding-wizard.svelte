<script lang="ts">
  import { i18n } from '#lib/i18n/index.svelte.js';
  import { getStarterTemplates } from '#lib/presentation/starter-templates.js';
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
      dailyPercent?: number
    ) => Promise<void>;
    onSkip: () => void;
    busy?: boolean;
  } = $props();

  const tr = (trText: string, enText: string) => (i18n.locale === 'en' ? enText : trText);

  type RhythmOption = {
    readonly id: 'light' | 'balanced' | 'intense';
    readonly dailyPercent: number;
    readonly minutesHint: string;
    readonly labelTr: string;
    readonly labelEn: string;
    readonly descTr: string;
    readonly descEn: string;
  };

  const DEFAULT_RHYTHM: RhythmOption = {
    id: 'balanced',
    dailyPercent: 15,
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
      minutesHint: '~3 saat',
      labelTr: 'Yoğun',
      labelEn: 'Intense',
      descTr: 'Günlük ~3 saat · %25 hedef — sınav veya proje sprintleri için yüksek tempo.',
      descEn: '~3 hrs/day · 25% target — high pace for exam or project sprints.'
    }
  ];

  let step = $state<1 | 2 | 3>(1);
  let selectedTemplateId = $state<string>('exam');
  let examTitle = $state('');
  let examDate = $state('');
  let selectedDailyPercent = $state<number>(15);
  let submitting = $state(false);
  let submitError = $state<string | null>(null);

  let templates = $derived(getStarterTemplates(i18n.locale));
  let selectedTemplate = $derived(templates.find((item) => item.id === selectedTemplateId) ?? null);
  let selectedRhythm = $derived(
    RHYTHMS.find((item) => item.dailyPercent === selectedDailyPercent) ?? DEFAULT_RHYTHM
  );
  let isWorking = $derived(busy || submitting);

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
        selectedDailyPercent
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

<section
  class="surface mx-auto w-full max-w-xl p-5 sm:p-6"
  aria-labelledby="onboarding-wizard-title"
>
  <div class="flex items-start justify-between gap-3">
    <div class="flex items-center gap-3">
      <TurtleMascot mood="cheer" class="size-12 shrink-0" />
      <div>
        <p class="text-xs font-semibold uppercase tracking-wide text-primary">
          {tr(`Adım ${step} / 3`, `Step ${step} of 3`)}
        </p>
        <h2 id="onboarding-wizard-title" class="font-heading text-xl font-bold tracking-tight">
          {#if step === 1}
            {tr('Nasıl başlamak istersin?', 'How would you like to start?')}
          {:else if step === 2}
            {tr('Günlük çalışma ritmini seç', 'Pick your daily rhythm')}
          {:else}
            {tr('Planın hazır!', 'Your plan is ready!')}
          {/if}
        </h2>
      </div>
    </div>
    <Button type="button" variant="ghost" size="sm" class="shrink-0 text-xs text-muted-foreground" disabled={isWorking} onclick={onSkip}>
      {tr('Şimdilik geç', 'Skip')}
    </Button>
  </div>

  <div class="mt-4 grid grid-cols-3 gap-1.5" role="progressbar" aria-valuenow={step} aria-valuemin={1} aria-valuemax={3}>
    {#each [1, 2, 3] as idx (idx)}
      <span
        class="h-1.5 rounded-full transition-colors {step >= idx ? 'bg-primary' : 'bg-muted'}"
      ></span>
    {/each}
  </div>

  {#if step === 1}
    <div class="mt-5 space-y-4">
      <div class="grid gap-2.5 sm:grid-cols-2">
        {#each templates as tpl (tpl.id)}
          {@const active = selectedTemplateId === tpl.id}
          <button
            type="button"
            class="flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-all {active
              ? 'border-primary bg-primary/8 ring-1 ring-primary'
              : 'border-border bg-card hover:border-primary/40 hover:bg-muted/40'}"
            onclick={() => (selectedTemplateId = tpl.id)}
          >
            <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-xl" aria-hidden="true">
              {tpl.icon}
            </span>
            <span class="min-w-0 flex-1">
              <span class="flex items-center justify-between gap-2">
                <span class="truncate text-sm font-semibold">{tpl.label}</span>
                {#if active}
                  <Check class="size-4 shrink-0 text-primary" />
                {/if}
              </span>
              <span class="mt-0.5 block line-clamp-2 text-xs text-muted-foreground">
                {tpl.description}
              </span>
            </span>
          </button>
        {/each}

        <button
          type="button"
          class="flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-all {selectedTemplateId === 'blank'
            ? 'border-primary bg-primary/8 ring-1 ring-primary'
            : 'border-border bg-card hover:border-primary/40 hover:bg-muted/40'}"
          onclick={() => (selectedTemplateId = 'blank')}
        >
          <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-xl" aria-hidden="true">
            ✨
          </span>
          <span class="min-w-0 flex-1">
            <span class="flex items-center justify-between gap-2">
              <span class="truncate text-sm font-semibold">{tr('Boş Başla', 'Start Blank')}</span>
              {#if selectedTemplateId === 'blank'}
                <Check class="size-4 shrink-0 text-primary" />
              {/if}
            </span>
            <span class="mt-0.5 block text-xs text-muted-foreground">
              {tr('Kendi derslerini ve görevlerini sıfırdan kur.', 'Build your own subjects and tasks from scratch.')}
            </span>
          </span>
        </button>
      </div>

      <div class="rounded-2xl border bg-muted/35 p-3.5 space-y-3">
        <div class="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
          <Target class="size-3.5 text-primary" />
          <span>{tr('Opsiyonel: Hedef veya Sınav Tarihi', 'Optional: Goal or Exam Date')}</span>
        </div>
        <div class="grid gap-2.5 sm:grid-cols-2">
          <Input
            type="text"
            placeholder={tr('Örn. YKS 2027, IELTS, MVP Lansman', 'e.g. Final Exam, IELTS, MVP Launch')}
            bind:value={examTitle}
            aria-label={tr('Hedef adı', 'Goal title')}
            class="h-10 bg-background"
          />
          <div class="relative">
            <Input
              type="date"
              bind:value={examDate}
              aria-label={tr('Hedef tarih', 'Target date')}
              class="h-10 bg-background"
            />
          </div>
        </div>
      </div>

      <div class="flex justify-end pt-1">
        <Button type="button" class="h-11 px-5" onclick={() => (step = 2)}>
          {tr('Devam Et', 'Continue')}
          <ArrowRight class="size-4" />
        </Button>
      </div>
    </div>
  {:else if step === 2}
    <div class="mt-5 space-y-3">
      <p class="text-sm text-muted-foreground">
        {tr(
          'Haftalık hedefine ulaşmak için günde ne kadar tempo rahat hissettirir? İstediğin zaman değiştirebilirsin.',
          'What daily pace feels sustainable? You can change this anytime.'
        )}
      </p>

      <div class="space-y-2.5">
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
                <span class="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums text-muted-foreground">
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

      <div class="flex items-center justify-between pt-2">
        <Button type="button" variant="outline" class="h-11" onclick={() => (step = 1)}>
          <ArrowLeft class="size-4" />
          {tr('Geri', 'Back')}
        </Button>
        <Button type="button" class="h-11 px-5" onclick={() => (step = 3)}>
          {tr('Özeti Gör', 'Review')}
          <ArrowRight class="size-4" />
        </Button>
      </div>
    </div>
  {:else}
    <div class="mt-5 space-y-4">
      <div class="rounded-2xl border bg-muted/40 p-4 space-y-3 text-sm">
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
        {#if examTitle.trim() !== '' || examDate.trim() !== ''}
          <div class="flex items-center justify-between gap-2 border-t pt-2.5">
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
        <p class="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive" role="alert">
          {submitError}
        </p>
      {/if}

      <div class="flex items-center justify-between gap-2 pt-1">
        <Button type="button" variant="outline" class="h-11" disabled={isWorking} onclick={() => (step = 2)}>
          <ArrowLeft class="size-4" />
          {tr('Geri', 'Back')}
        </Button>
        <Button type="button" class="h-11 flex-1 sm:flex-none sm:px-6" disabled={isWorking} onclick={handleFinish}>
          <Sparkles class="size-4" />
          {isWorking ? tr('Hazırlanıyor…', 'Setting up…') : tr('Planımı Başlat', 'Start My Plan')}
        </Button>
      </div>
    </div>
  {/if}
</section>
