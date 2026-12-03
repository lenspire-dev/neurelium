<script lang="ts">
  import { t, type MessageKey } from '#lib/i18n/index.svelte.js';
  import { onMount } from 'svelte';
  import { app } from '#lib/state/app.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';

  let status = $state<'working' | 'done' | 'error'>('working');
  let messageKey = $state<MessageKey>('invite.joining');
  let errorText = $state<string | null>(null);

  onMount(async () => {
    const params = new URL(window.location.href).searchParams;
    const input = {
      workspaceId: params.get('teamId') ?? '',
      membershipId: params.get('membershipId') ?? '',
      userId: params.get('userId') ?? '',
      secret: params.get('secret') ?? ''
    };
    if (Object.values(input).some((value) => value === '')) {
      status = 'error';
      messageKey = 'invite.incomplete';
      return;
    }

    try {
      await app.acceptInvitation(input);
      status = 'done';
      messageKey = 'invite.joined';
      window.history.replaceState({}, '', '/accept-invite');
    } catch (error) {
      status = 'error';
      messageKey = 'invite.failed';
      errorText = error instanceof Error ? error.message : null;
    }
  });
</script>

<svelte:head><title>{t('invite.pageTitle')} · Neurelium</title></svelte:head>

<div class="mx-auto max-w-md py-16 text-center">
  <h1 class="text-3xl font-bold tracking-tight">{t('invite.title')}</h1>
  <p class="mt-3 text-sm text-muted-foreground">{errorText ?? t(messageKey)}</p>
  {#if status === 'working'}
    <p class="mt-6 text-sm">{t('invite.wait')}</p>
  {:else}
    <Button class="mt-6" href="/">{t('invite.go')}</Button>
  {/if}
</div>
