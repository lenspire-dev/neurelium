<script lang="ts">
  import { t } from '#lib/i18n/index.svelte.js';
  import { app } from '#lib/state/app.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import Modal from '#lib/components/ui/modal.svelte';
  import { countCategoryImport, parseCategoryImport } from '#lib/presentation/json-import.js';

  interface Props {
    open: boolean;
    onClose: () => void;
  }

  let { open, onClose }: Props = $props();

  const IMPORT_TEMPLATE = JSON.stringify(
    {
      name: 'Mathematics',
      icon: '📐',
      weight: 3,
      subcategories: [
        {
          name: 'Algebra',
          icon: '🧮',
          topics: [
            {
              name: 'Equations',
              tasks: [{ title: 'Solve exercises', icon: '✏️', weight: 2 }]
            }
          ]
        }
      ]
    },
    null,
    2
  );

  let importJson = $state('');
  let importError = $state<string | null>(null);

  let importPreview = $derived.by(() => {
    if (importJson.trim() === '') return null;
    try {
      return countCategoryImport(parseCategoryImport(importJson));
    } catch {
      return null;
    }
  });

  $effect(() => {
    if (!open) return;
    importJson = '';
    importError = null;
  });

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      importError = null;
      onClose();
    }
  }

  async function readImportFile(event: Event) {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    if (file === undefined) return;
    importJson = await file.text();
    importError = null;
  }

  function downloadImportTemplate() {
    const url = URL.createObjectURL(new Blob([IMPORT_TEMPLATE], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'neurelium-import-template.json';
    link.click();
    URL.revokeObjectURL(url);
  }

  async function submitImport(event: SubmitEvent) {
    event.preventDefault();
    importError = null;
    try {
      const input = parseCategoryImport(importJson);
      await app.importCategoryTree(input);
      if (app.error === null) {
        onClose();
      } else {
        importError = app.error;
        app.clearError();
      }
    } catch (error) {
      importError = error instanceof Error ? error.message : t('import.failed');
    }
  }
</script>

<Modal
  {open}
  title={t('import.title')}
  description={t('import.description')}
  onOpenChange={handleOpenChange}
>
  <form class="space-y-4" onsubmit={submitImport}>
    <div class="space-y-2">
      <div class="flex items-center justify-between gap-2">
        <Label for="import-file">{t('import.file')}</Label>
        <Button type="button" size="sm" variant="ghost" onclick={downloadImportTemplate}>
          {t('import.template')}
        </Button>
      </div>
      <Input
        id="import-file"
        type="file"
        accept=".json,application/json"
        onchange={readImportFile}
      />
    </div>
    <div class="space-y-2">
      <Label for="import-json">{t('import.paste')}</Label>
      <textarea
        id="import-json"
        bind:value={importJson}
        rows="12"
        spellcheck="false"
        class="w-full resize-y rounded-xl border bg-card px-3 py-2 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        oninput={() => (importError = null)}
        placeholder={IMPORT_TEMPLATE}
      ></textarea>
      <p class="text-xs text-muted-foreground">
        {t('import.hint')}
      </p>
      {#if importPreview !== null}
        <p class="text-xs font-medium">
          {t(importPreview.categories === 1 ? 'h.categoryCountOne' : 'h.categoryCountMany', {
            n: importPreview.categories
          })} ·
          {t(importPreview.topics === 1 ? 'h.topicCountOne' : 'h.topicCountMany', {
            n: importPreview.topics
          })} ·
          {t(importPreview.tasks === 1 ? 'h.taskCountOne' : 'h.taskCountMany', {
            n: importPreview.tasks
          })}
        </p>
      {/if}
    </div>
    {#if importError !== null}
      <p class="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
        {importError}
      </p>
    {/if}
    <div class="flex justify-end gap-2">
      <Button type="button" variant="outline" onclick={onClose}>
        {t('common.cancel')}
      </Button>
      <Button type="submit" disabled={app.busy || importJson.trim() === ''}>
        {t(app.busy ? 'import.importing' : 'import.submit')}
      </Button>
    </div>
  </form>
</Modal>
