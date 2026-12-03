<script lang="ts">
  import PageHeader from '#lib/components/page-header.svelte';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import { onMount } from 'svelte';
  import { app } from '#lib/state/app.svelte.js';
  import { askConfirm } from '#lib/state/confirm.svelte.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import {
    planDetails,
    planName,
    PLAN_LIMITS,
    resolvePlan
  } from '#lib/presentation/plan.js';
  import { BadgeCheck, KeyRound, LogOut, Mail, UserRound } from '@lucide/svelte';

  let labels = $derived(app.user?.labels ?? []);
  let plan = $derived(app.plan?.name ?? planName(labels));
  let details = $derived(
    planDetails(app.plan?.limits ?? PLAN_LIMITS[resolvePlan(labels)])
  );
  let expiresAt = $derived(
    app.plan?.expiresAt ? new Date(app.plan.expiresAt).toLocaleDateString(i18n.tag) : null
  );

  onMount(() => {
    void app.loadPlan();
  });
  let name = $state(app.user?.name ?? '');
  let email = $state(app.user?.email ?? '');
  let emailPassword = $state('');

  let currentPassword = $state('');
  let newPassword = $state('');
  let confirmPassword = $state('');

  let success = $state<string | null>(null);
  let localError = $state<string | null>(null);

  function resetMessages() {
    success = null;
    localError = null;
  }

  async function saveName(event: SubmitEvent) {
    event.preventDefault();
    resetMessages();
    if (name.trim() === '') {
      localError = t('account.nameRequired');
      return;
    }
    await app.updateName(name);
    if (app.error === null) {
      name = app.user?.name ?? name.trim();
      success = t('account.nameUpdated');
    }
  }

  async function saveEmail(event: SubmitEvent) {
    event.preventDefault();
    resetMessages();
    if (!email.includes('@')) {
      localError = t('account.invalidEmail');
      return;
    }
    if (emailPassword === '') {
      localError = t('account.passwordForEmail');
      return;
    }
    await app.updateEmail(email, emailPassword);
    if (app.error === null) {
      email = app.user?.email ?? email.trim();
      emailPassword = '';
      success = t('account.emailUpdated');
    }
  }

  async function savePassword(event: SubmitEvent) {
    event.preventDefault();
    resetMessages();
    if (newPassword.length < 8) {
      localError = t('account.passwordShort');
      return;
    }
    if (newPassword !== confirmPassword) {
      localError = t('account.passwordMismatch');
      return;
    }
    if (currentPassword === '') {
      localError = t('account.enterPassword');
      return;
    }
    await app.updatePassword(newPassword, currentPassword);
    if (app.error === null) {
      currentPassword = '';
      newPassword = '';
      confirmPassword = '';
      success = t('account.passwordUpdated');
    }
  }

  async function signOutEverywhere() {
    const confirmed = await askConfirm({
      title: t('account.signOutTitle'),
      description: t('account.signOutBody'),
      confirmLabel: t('account.signOutEverywhere'),
      destructive: true
    });
    if (confirmed) await app.signOutEverywhere();
  }
</script>

<svelte:head><title>{t('shell.account')} · Neurelium</title></svelte:head>

<div class="mx-auto max-w-2xl space-y-5">
  <PageHeader
    title={t('shell.account')}
    subtitle={t('account.subtitle')}
    back={{ href: '/settings', label: t('shell.settings') }}
  />

  {#if localError}
    <p class="rounded-2xl bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
      {localError}
    </p>
  {/if}
  {#if success}
    <p class="rounded-2xl bg-primary/10 px-3 py-2 text-sm text-primary" role="status">
      {success}
    </p>
  {/if}

  <section class="surface p-4 sm:p-5">
    <div class="flex items-center gap-3">
      <span class="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
        <BadgeCheck class="size-5" />
      </span>
      <div>
        <h2 class="text-sm font-semibold">{t('account.plan')}</h2>
        <p class="text-xs text-muted-foreground">
          {#if expiresAt}
            {t('account.activeUntil', { date: expiresAt })}
          {:else if app.plan?.source === 'subscription'}
            {t('account.noSubscription')}
          {:else}
            {t('account.assigned')}
          {/if}
        </p>
      </div>
      <span class="ml-auto rounded-full border bg-muted px-3 py-1 text-sm font-medium">
        {plan}
      </span>
    </div>
    <dl class="mt-4 grid gap-x-4 gap-y-2 border-t pt-4 text-sm sm:grid-cols-2">
      {#each details as detail}
        <div class="flex items-baseline justify-between gap-3">
          <dt class="text-muted-foreground">{t(detail.labelKey)}</dt>
          <dd class="font-medium tabular-nums">{detail.valueKey ? t(detail.valueKey, { n: detail.value }) : detail.value}</dd>
        </div>
      {/each}
    </dl>
  </section>

  <section class="surface p-4 sm:p-5">
    <div class="flex items-center gap-3">
      <span class="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
        <UserRound class="size-5" />
      </span>
      <div>
        <h2 class="text-sm font-semibold">{t('account.profile')}</h2>
        <p class="text-xs text-muted-foreground">{t('account.profileHint')}</p>
      </div>
    </div>
    <form class="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end" onsubmit={saveName}>
      <div class="min-w-0 flex-1 space-y-2">
        <Label for="account-name">{t('field.name')}</Label>
        <Input id="account-name" bind:value={name} autocomplete="name" placeholder={t('account.namePlaceholder')} />
      </div>
      <Button type="submit" disabled={app.busy}>{t('account.saveName')}</Button>
    </form>
  </section>

  <section class="surface p-4 sm:p-5">
    <div class="flex items-center gap-3">
      <span class="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
        <Mail class="size-5" />
      </span>
      <div>
        <h2 class="text-sm font-semibold">{t('field.email')}</h2>
        <p class="text-xs text-muted-foreground">{t('account.emailHint')}</p>
      </div>
    </div>
    <form class="mt-4 space-y-3" onsubmit={saveEmail}>
      <div class="space-y-2">
        <Label for="account-email">{t('field.email')}</Label>
        <Input
          id="account-email"
          type="email"
          bind:value={email}
          autocomplete="email"
          placeholder={t('account.emailPlaceholder')}
        />
      </div>
      <div class="space-y-2">
        <Label for="account-email-password">{t('account.currentPassword')}</Label>
        <Input
          id="account-email-password"
          type="password"
          bind:value={emailPassword}
          autocomplete="current-password"
        />
      </div>
      <Button type="submit" disabled={app.busy}>{t('account.saveEmail')}</Button>
    </form>
  </section>

  <section class="surface p-4 sm:p-5">
    <div class="flex items-center gap-3">
      <span class="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
        <KeyRound class="size-5" />
      </span>
      <div>
        <h2 class="text-sm font-semibold">{t('field.password')}</h2>
        <p class="text-xs text-muted-foreground">{t('account.passwordHint')}</p>
      </div>
    </div>
    <form class="mt-4 space-y-3" onsubmit={savePassword}>
      <div class="space-y-2">
        <Label for="account-current-password">{t('account.currentPassword')}</Label>
        <Input
          id="account-current-password"
          type="password"
          bind:value={currentPassword}
          autocomplete="current-password"
        />
      </div>
      <div class="grid gap-3 sm:grid-cols-2">
        <div class="space-y-2">
          <Label for="account-new-password">{t('account.newPassword')}</Label>
          <Input
            id="account-new-password"
            type="password"
            bind:value={newPassword}
            autocomplete="new-password"
          />
        </div>
        <div class="space-y-2">
          <Label for="account-confirm-password">{t('account.confirmNewPassword')}</Label>
          <Input
            id="account-confirm-password"
            type="password"
            bind:value={confirmPassword}
            autocomplete="new-password"
          />
        </div>
      </div>
      <Button type="submit" disabled={app.busy}>{t('account.updatePassword')}</Button>
    </form>
  </section>

  <section class="surface p-4 sm:p-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <span class="grid size-10 place-items-center rounded-xl bg-destructive/10 text-destructive">
          <LogOut class="size-5" />
        </span>
        <div>
          <h2 class="text-sm font-semibold">{t('account.sessions')}</h2>
          <p class="text-xs text-muted-foreground">{t('account.sessionsHint')}</p>
        </div>
      </div>
      <Button variant="outline" onclick={signOutEverywhere} disabled={app.busy}>
        {t('account.signOutEverywhere')}
      </Button>
    </div>
  </section>
</div>
