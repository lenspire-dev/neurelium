<script lang="ts">
  import { t } from '#lib/i18n/index.svelte.js';
  import Modal from '#lib/components/ui/modal.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { confirmState, resolveConfirm } from '#lib/state/confirm.svelte.js';

  let options = $derived(confirmState.options);

  function close(value: boolean) {
    resolveConfirm(value);
  }
</script>

<Modal
  open={confirmState.open}
  onOpenChange={(value) => {
    if (!value && confirmState.open) close(false);
  }}
  title={options.title}
  description={options.description}
>
  <div class="flex justify-end gap-2">
    <Button variant="outline" onclick={() => close(false)}>{t('common.cancel')}</Button>
    <Button
      variant={options.destructive ? 'destructive' : 'default'}
      onclick={() => close(true)}
    >
      {options.confirmLabel ?? t('common.continue')}
    </Button>
  </div>
</Modal>
