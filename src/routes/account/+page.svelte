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
    PLAN_LIMITS,
    resolvePlan
  } from '#lib/presentation/plan.js';
  import {
    BadgeCheck,
    Download,
    KeyRound,
    LogOut,
    Mail,
    ShieldAlert,
    ShieldCheck,
    Trash2,
    UserRound
  } from '@lucide/svelte';

  let labels = $derived(app.user?.labels ?? []);
  let planKey = $derived(app.plan?.plan ?? resolvePlan(labels));
  let plan = $derived(t(`plan.${planKey}`));
  let emailVerified = $derived(app.user?.emailVerification === true);
  let details = $derived(
    planDetails(app.plan?.limits ?? PLAN_LIMITS[resolvePlan(labels)])
  );
  let expiresAt = $derived(
    app.plan?.expiresAt ? new Date(app.plan.expiresAt).toLocaleDateString(i18n.tag) : null
  );

  onMount(() => {
    void app.loadPlan();
  });
  let syncedUserId = $state<string | null>(null);
  let name = $state('');
  let email = $state('');
  let emailPassword = $state('');

  let currentPassword = $state('');
  let newPassword = $state('');
  let confirmPassword = $state('');

  let nameMessage = $state<{ kind: 'error' | 'success'; text: string } | null>(null);
  let emailMessage = $state<{ kind: 'error' | 'success'; text: string } | null>(null);
  let verifyMessage = $state<{ kind: 'error' | 'success'; text: string } | null>(null);
  let passwordMessage = $state<{ kind: 'error' | 'success'; text: string } | null>(null);
  let exportMessage = $state<string | null>(null);
  let deleteError = $state<string | null>(null);

  $effect(() => {
    const user = app.user;
    if (user === null) {
      syncedUserId = null;
      name = '';
      email = '';
      return;
    }
    if (user.id === syncedUserId) return;
    syncedUserId = user.id;
    name = user.name ?? '';
    email = user.email ?? '';
  });

  async function saveName(event: SubmitEvent) {
    event.preventDefault();
    nameMessage = null;
    if (name.trim() === '') {
      nameMessage = { kind: 'error', text: t('account.nameRequired') };
      return;
    }
    await app.updateName(name);
    if (app.error === null) {
      name = app.user?.name ?? name.trim();
      nameMessage = { kind: 'success', text: t('account.nameUpdated') };
    } else {
      nameMessage = { kind: 'error', text: app.error };
    }
  }

  async function saveEmail(event: SubmitEvent) {
    event.preventDefault();
    emailMessage = null;
    if (!email.includes('@')) {
      emailMessage = { kind: 'error', text: t('account.invalidEmail') };
      return;
    }
    if (emailPassword === '') {
      emailMessage = { kind: 'error', text: t('account.passwordForEmail') };
      return;
    }
    await app.updateEmail(email, emailPassword);
    if (app.error === null) {
      email = app.user?.email ?? email.trim();
      emailPassword = '';
      emailMessage = { kind: 'success', text: t('account.emailUpdated') };
    } else {
      emailMessage = { kind: 'error', text: app.error };
    }
  }

  async function savePassword(event: SubmitEvent) {
    event.preventDefault();
    passwordMessage = null;
    if (newPassword.length < 8) {
      passwordMessage = { kind: 'error', text: t('account.passwordShort') };
      return;
    }
    if (newPassword !== confirmPassword) {
      passwordMessage = { kind: 'error', text: t('account.passwordMismatch') };
      return;
    }
    if (currentPassword === '') {
      passwordMessage = { kind: 'error', text: t('account.enterPassword') };
      return;
    }
    await app.updatePassword(newPassword, currentPassword);
    if (app.error === null) {
      currentPassword = '';
      newPassword = '';
      confirmPassword = '';
      passwordMessage = { kind: 'success', text: t('account.passwordUpdated') };
    } else {
      passwordMessage = { kind: 'error', text: app.error };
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

  async function sendVerification() {
    verifyMessage = null;
    app.clearError();
    const ok = await app.requestEmailVerification();
    if (ok) {
      verifyMessage = { kind: 'success', text: t('account.verificationSent') };
    } else {
      verifyMessage = { kind: 'error', text: app.error ?? t('account.verificationFailed') };
      app.clearError();
    }
  }

  function exportData() {
    exportMessage = null;
    const json = app.exportWorkspaceJson();
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `neurelium-export-${app.today}.json`;
    link.click();
    URL.revokeObjectURL(url);
    exportMessage = t('account.exportDone');
  }

  async function deleteAccount() {
    deleteError = null;
    const confirmed = await askConfirm({
      title: t('account.deleteConfirmTitle'),
      description: t('account.deleteConfirmBody'),
      confirmLabel: t('account.deleteTitle'),
      destructive: true
    });
    if (!confirmed) return;
    app.clearError();
    const ok = await app.deleteAccount();
    if (!ok) {
      deleteError = app.error ?? t('account.deleteFailed');
      app.clearError();
    }
  }
</script>

<svelte:head><title>{t('shell.account')} · Neurelium</title></svelte:head>

<div class="mx-auto max-w-2xl space-y-5">
  <PageHeader
    title={t('shell.account')}
    subtitle={t('account.subtitle')}
    back={{ href: '/settings', label: t('shell.settings') }}
  />

  <section class="surface p-4 sm:p-5">
    {#if app.planError}
      <div class="flex flex-wrap items-center gap-3">
        <span class="grid size-10 place-items-center rounded-xl bg-destructive/10 text-destructive">
          <BadgeCheck class="size-5" />
        </span>
        <div class="min-w-0 flex-1">
          <h2 class="text-sm font-semibold">{t('account.plan')}</h2>
          <p class="text-xs text-destructive" role="alert">{t('account.planLoadFailed')}</p>
        </div>
        <Button variant="outline" size="sm" onclick={() => app.loadPlan()} disabled={app.planLoading}>
          {t('common.retry')}
        </Button>
      </div>
    {:else}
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
    {/if}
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
    <form class="mt-4 space-y-3" onsubmit={saveName} novalidate>
      <div class="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div class="min-w-0 flex-1 space-y-2">
          <Label for="account-name">{t('field.name')}</Label>
          <Input
            id="account-name"
            bind:value={name}
            autocomplete="name"
            placeholder={t('account.namePlaceholder')}
            required
            oninput={() => (nameMessage = null)}
          />
        </div>
        <Button type="submit" disabled={app.busy}>{t('account.saveName')}</Button>
      </div>
      {#if nameMessage}
        <p
          class="rounded-xl px-3 py-2 text-sm {nameMessage.kind === 'error'
            ? 'bg-destructive/10 text-destructive'
            : 'bg-primary/10 text-primary'}"
          role={nameMessage.kind === 'error' ? 'alert' : 'status'}
        >
          {nameMessage.text}
        </p>
      {/if}
    </form>
  </section>

  <section class="surface p-4 sm:p-5">
    <div class="flex flex-wrap items-center gap-3">
      <span class="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
        <Mail class="size-5" />
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="text-sm font-semibold">{t('field.email')}</h2>
          <span
            class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium {emailVerified
              ? 'bg-primary/10 text-primary'
              : 'bg-shell-muted text-shell-foreground dark:text-shell'}"
          >
            {#if emailVerified}
              <ShieldCheck class="size-3.5" aria-hidden="true" />
              {t('account.emailVerified')}
            {:else}
              <ShieldAlert class="size-3.5" aria-hidden="true" />
              {t('account.emailUnverified')}
            {/if}
          </span>
        </div>
        <p class="text-xs text-muted-foreground">{t('account.emailHint')}</p>
      </div>
      {#if !emailVerified}
        <Button
          variant="outline"
          class="min-h-10"
          disabled={app.busy}
          onclick={sendVerification}
        >
          {t('account.sendVerification')}
        </Button>
      {/if}
    </div>
    {#if verifyMessage}
      <p
        class="mt-3 rounded-xl px-3 py-2 text-sm {verifyMessage.kind === 'error'
          ? 'bg-destructive/10 text-destructive'
          : 'bg-primary/10 text-primary'}"
        role={verifyMessage.kind === 'error' ? 'alert' : 'status'}
      >
        {verifyMessage.text}
      </p>
    {/if}
    <form class="mt-4 space-y-3" onsubmit={saveEmail} novalidate>
      <div class="space-y-2">
        <Label for="account-email">{t('field.email')}</Label>
        <Input
          id="account-email"
          type="email"
          bind:value={email}
          autocomplete="email"
          placeholder={t('account.emailPlaceholder')}
          required
          oninput={() => (emailMessage = null)}
        />
      </div>
      <div class="space-y-2">
        <Label for="account-email-password">{t('account.currentPassword')}</Label>
        <Input
          id="account-email-password"
          type="password"
          bind:value={emailPassword}
          autocomplete="current-password"
          required
          oninput={() => (emailMessage = null)}
        />
      </div>
      {#if emailMessage}
        <p
          class="rounded-xl px-3 py-2 text-sm {emailMessage.kind === 'error'
            ? 'bg-destructive/10 text-destructive'
            : 'bg-primary/10 text-primary'}"
          role={emailMessage.kind === 'error' ? 'alert' : 'status'}
        >
          {emailMessage.text}
        </p>
      {/if}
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
    <form class="mt-4 space-y-3" onsubmit={savePassword} novalidate>
      <div class="space-y-2">
        <Label for="account-current-password">{t('account.currentPassword')}</Label>
        <Input
          id="account-current-password"
          type="password"
          bind:value={currentPassword}
          autocomplete="current-password"
          required
          oninput={() => (passwordMessage = null)}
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
            required
            oninput={() => (passwordMessage = null)}
          />
        </div>
        <div class="space-y-2">
          <Label for="account-confirm-password">{t('account.confirmNewPassword')}</Label>
          <Input
            id="account-confirm-password"
            type="password"
            bind:value={confirmPassword}
            autocomplete="new-password"
            required
            oninput={() => (passwordMessage = null)}
          />
        </div>
      </div>
      {#if passwordMessage}
        <p
          class="rounded-xl px-3 py-2 text-sm {passwordMessage.kind === 'error'
            ? 'bg-destructive/10 text-destructive'
            : 'bg-primary/10 text-primary'}"
          role={passwordMessage.kind === 'error' ? 'alert' : 'status'}
        >
          {passwordMessage.text}
        </p>
      {/if}
      <Button type="submit" disabled={app.busy}>{t('account.updatePassword')}</Button>
    </form>
  </section>

  <section class="surface p-4 sm:p-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <span class="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
          <Download class="size-5" />
        </span>
        <div>
          <h2 class="text-sm font-semibold">{t('account.exportTitle')}</h2>
          <p class="text-xs text-muted-foreground">{t('account.exportHint')}</p>
        </div>
      </div>
      <Button variant="outline" class="min-h-10" onclick={exportData} disabled={app.workspace === null}>
        {t('account.exportJson')}
      </Button>
    </div>
    {#if exportMessage}
      <p class="mt-3 rounded-xl bg-primary/10 px-3 py-2 text-sm text-primary" role="status">
        {exportMessage}
      </p>
    {/if}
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
      <Button variant="outline" class="min-h-10" onclick={signOutEverywhere} disabled={app.busy}>
        {t('account.signOutEverywhere')}
      </Button>
    </div>
  </section>

  <section class="surface ring-1 ring-destructive/30 p-4 sm:p-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <span class="grid size-10 place-items-center rounded-xl bg-destructive/10 text-destructive">
          <Trash2 class="size-5" />
        </span>
        <div>
          <h2 class="text-sm font-semibold text-destructive">{t('account.deleteTitle')}</h2>
          <p class="text-xs text-muted-foreground">{t('account.deleteHint')}</p>
        </div>
      </div>
      <Button variant="destructive" class="min-h-10" onclick={deleteAccount} disabled={app.busy}>
        <Trash2 class="size-4" />
        {t('account.deleteTitle')}
      </Button>
    </div>
    {#if deleteError}
      <p class="mt-3 rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
        {deleteError}
      </p>
    {/if}
  </section>
</div>
