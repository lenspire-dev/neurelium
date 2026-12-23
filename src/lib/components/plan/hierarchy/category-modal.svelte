<script lang="ts">
  import { untrack } from 'svelte';
  import { t } from '#lib/i18n/index.svelte.js';
  import { app } from '#lib/state/app.svelte.js';
  import { v3Prefs } from '#lib/state/v3-preferences.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import Modal from '#lib/components/ui/modal.svelte';
  import EmojiPicker from '#lib/components/emoji-picker.svelte';
  import CategoryColorPicker from '#lib/components/category-color-picker.svelte';
  import WeightPicker from '#lib/components/weight-picker.svelte';
  import {
    buildCategoryColorMap,
    hashCategoryColor,
    suggestCategoryColor
  } from '#lib/presentation/category-color.js';
  import { formatTimestamp } from '#lib/presentation/format.js';
  import { TASK_STATUS_META } from '#lib/presentation/task-status.js';
  import type { CategoryColor } from '#lib/domain/models/category-color.js';
  import type { CategoryStatus } from '#lib/domain/models/category-status.js';
  import {
    DEFAULT_WEIGHT_GRADE,
    normalizeWeightGrade,
    type WeightGrade
  } from '#lib/domain/models/weight.js';
  import type { Category } from '#lib/domain/models/hierarchy.js';
  import type { CategoryId } from '#lib/domain/models/identifiers.js';
  import { Trash2 } from '@lucide/svelte';

  interface Props {
    open: boolean;
    editing: Category | null;
    parentId: CategoryId | null;
    onClose: () => void;
    onDelete?: (category: Category) => Promise<void>;
  }

  let { open, editing, parentId, onClose, onDelete }: Props = $props();

  let name = $state('');
  let icon = $state<string | null>(null);
  let weight = $state<WeightGrade>(DEFAULT_WEIGHT_GRADE);
  let color = $state<CategoryColor | null>(null);
  let status = $state<CategoryStatus | 'auto'>('auto');
  let advancedOpen = $state(false);
  let formError = $state<string | null>(null);

  let categoryColors = $derived(buildCategoryColorMap(app.categories));
  let effectiveParentId = $derived(editing !== null ? editing.parentId : parentId);

  $effect(() => {
    if (!open) return;
    if (editing !== null) {
      const normalizedWeight = normalizeWeightGrade(editing.importanceWeight);
      const normalizedStatus: CategoryStatus | 'auto' = editing.statusOverride ?? 'auto';
      name = editing.name;
      icon = editing.icon;
      weight = normalizedWeight;
      color = editing.color;
      status = normalizedStatus;
      advancedOpen = normalizedWeight !== DEFAULT_WEIGHT_GRADE || normalizedStatus !== 'auto';
    } else {
      name = '';
      icon = null;
      weight = DEFAULT_WEIGHT_GRADE;
      color = parentId === null ? untrack(() => suggestCategoryColor(app.categories)) : null;
      status = 'auto';
      advancedOpen = false;
    }
    formError = null;
  });

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      formError = null;
      onClose();
    }
  }

  async function saveCategory(event: SubmitEvent) {
    event.preventDefault();
    formError = null;
    if (name.trim() === '') {
      formError = t('cat.nameRequired');
      return;
    }
    if (editing !== null) {
      await app.updateCategory(editing.id, name.trim(), weight, icon, color);
      const override = status === 'auto' ? null : status;
      if (app.error === null && override !== (editing.statusOverride ?? null)) {
        await app.setCategoryStatusOverride(editing.id, override);
      }
    } else {
      await app.addCategory(parentId, name.trim(), weight, icon, color);
    }
    if (app.error === null) {
      onClose();
    } else {
      formError = app.error;
      app.clearError();
    }
  }

  async function handleDelete() {
    if (editing === null || onDelete === undefined) return;
    const target = editing;
    await onDelete(target);
    if (!app.categories.some((category) => category.id === target.id)) {
      onClose();
    }
  }
</script>

<Modal
  {open}
  title={t(editing ? 'cat.edit' : effectiveParentId ? 'cat.addSub' : 'cat.add')}
  description={editing
    ? t('cat.editHint')
    : effectiveParentId
      ? t('cat.addSubHint')
      : t('cat.addHint')}
  onOpenChange={handleOpenChange}
>
  <form class="space-y-4" onsubmit={saveCategory} novalidate>
    <div class="space-y-2">
      <Label for="category-name">{t('field.name')}</Label>
      <Input
        id="category-name"
        bind:value={name}
        placeholder={t('cat.namePlaceholder')}
        required
        autofocus
        oninput={() => (formError = null)}
      />
    </div>
    <EmojiPicker bind:value={icon} label={t('cat.icon')} />
    <CategoryColorPicker
      bind:value={color}
      hasParent={effectiveParentId !== null}
      parentColor={effectiveParentId === null
        ? null
        : (categoryColors.get(effectiveParentId) ?? null)}
      autoColor={effectiveParentId === null && editing !== null
        ? hashCategoryColor(editing.id)
        : null}
    />

    {#if v3Prefs.simpleMode}
      <details class="rounded-xl border bg-muted/30 px-3 py-2" bind:open={advancedOpen}>
        <summary class="cursor-pointer select-none py-1 text-sm font-semibold text-foreground">
          Gelişmiş Ayarlar
        </summary>
        <div class="mt-3 space-y-4 border-t pt-3">
          <WeightPicker bind:value={weight} label={t('cat.importance')} />
          {#if editing !== null}
            <div class="space-y-2">
              <Label for="category-status">{t('common.status')}</Label>
              <select id="category-status" class="select-field" bind:value={status}>
                <option value="auto">{t('h.automatic')}</option>
                {#each TASK_STATUS_META.filter((meta) => meta.value !== 'skipped') as meta (meta.value)}
                  <option value={meta.value}>{t(meta.labelKey)}</option>
                {/each}
              </select>
            </div>
          {/if}
        </div>
      </details>
    {:else}
      <WeightPicker bind:value={weight} label={t('cat.importance')} />
      {#if editing !== null}
        <div class="space-y-2">
          <Label for="category-status">{t('common.status')}</Label>
          <select id="category-status" class="select-field" bind:value={status}>
            <option value="auto">{t('h.automatic')}</option>
            {#each TASK_STATUS_META.filter((meta) => meta.value !== 'skipped') as meta (meta.value)}
              <option value={meta.value}>{t(meta.labelKey)}</option>
            {/each}
          </select>
        </div>
      {/if}
    {/if}

    {#if editing !== null}
      <p class="text-xs text-muted-foreground">
        {t('h.createdAt', { date: formatTimestamp(editing.createdAt) })}
      </p>
    {/if}

    {#if formError}
      <p class="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
        {formError}
      </p>
    {/if}

    <div class="flex flex-wrap justify-end gap-2">
      {#if editing !== null && app.canDelete && onDelete !== undefined}
        <Button
          type="button"
          variant="ghost"
          class="mr-auto text-destructive hover:bg-destructive/10 hover:text-destructive"
          onclick={handleDelete}
        >
          <Trash2 class="size-4" /> {t('common.delete')}
        </Button>
      {/if}
      <Button type="button" variant="outline" onclick={onClose}>
        {t('common.cancel')}
      </Button>
      <Button type="submit" disabled={app.busy}>{t('common.save')}</Button>
    </div>
  </form>
</Modal>
