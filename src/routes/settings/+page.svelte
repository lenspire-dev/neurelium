<script lang="ts">
  import { onMount } from 'svelte';
  import PageHeader from '#lib/components/page-header.svelte';
  import { i18n, LOCALES, t, type Locale } from '#lib/i18n/index.svelte.js';
  import { app } from '#lib/state/app.svelte.js';
  import { askConfirm } from '#lib/state/confirm.svelte.js';
  import {
    notifications,
    NOTIFICATION_TYPES,
    type NotificationType
  } from '#lib/state/notifications.svelte.js';
  import { theme } from '#lib/state/theme.svelte.js';
  import ThemeToggle from '#lib/components/theme-toggle.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import {
    Bell,
    Building2,
    ChevronRight,
    LogOut,
    Palette,
    RotateCcw,
    Send,
    Trash2,
    UserRound,
    UserPlus,
    Users
  } from '@lucide/svelte';
  import type { CategoryOverrideMode } from '#lib/domain/models/category-status.js';
  import type { WorkspaceRole } from '#lib/domain/models/workspace-member.js';

  let loadedWorkspaceId = $state<string | null>(null);
  let workspaceName = $state('');
  let categoryOverrideMode = $state<CategoryOverrideMode>('any');
  let dailyTargetPercent = $state(15);
  let membersLoadedFor = $state<string | null>(null);
  let inviteEmail = $state('');
  let inviteRole = $state<Exclude<WorkspaceRole, 'owner'>>('member');
  let workspaceSuccess = $state<string | null>(null);
  let memberSuccess = $state<string | null>(null);
  let inviteSuccess = $state<string | null>(null);
  let testNotifSent = $state(false);
  let sendingTestNotif = $state(false);

  onMount(() => {
    notifications.load();
  });

  async function toggleNotifications() {
    testNotifSent = false;
    if (notifications.subscribed) {
      await notifications.disable();
    } else {
      await notifications.enable();
    }
  }

  async function handleSendTestNotification() {
    if (sendingTestNotif) return;
    testNotifSent = false;
    sendingTestNotif = true;
    try {
      const ok = await notifications.sendTest();
      if (ok) testNotifSent = true;
    } finally {
      sendingTestNotif = false;
    }
  }

  function notificationTypeLabel(type: NotificationType) {
    return t(`notifications.type.${type}`);
  }

  function notificationTypeHint(type: NotificationType) {
    return t(`notifications.type.${type}Hint`);
  }

  $effect(() => {
    const workspace = app.workspace;
    if (workspace === null || workspace.id === loadedWorkspaceId) return;
    loadedWorkspaceId = workspace.id;
    workspaceName = workspace.name;
    categoryOverrideMode = workspace.categoryOverrideMode ?? 'any';
    dailyTargetPercent = workspace.dailyTargetPercent ?? 15;
    workspaceSuccess = null;
    memberSuccess = null;
    inviteSuccess = null;
  });

  $effect(() => {
    const workspace = app.workspace;
    if (workspace === null || workspace.id === membersLoadedFor) return;
    membersLoadedFor = workspace.id;
    void app.loadMembers();
  });

  async function saveWorkspace() {
    workspaceSuccess = null;
    await app.updateWorkspaceSettings({
      name: workspaceName,
      categoryOverrideMode,
      dailyTargetPercent
    });
    if (app.error === null) {
      workspaceSuccess = t('settings.workspaceSaved');
    }
  }

  async function invite() {
    const email = inviteEmail.trim();
    if (email === '') return;
    inviteSuccess = null;
    await app.inviteMember(email, inviteRole);
    if (app.error === null) {
      inviteEmail = '';
      inviteSuccess = t('members.inviteSent', { email });
    }
  }

  async function resendInvite(member: (typeof app.members)[number]) {
    memberSuccess = null;
    const ok = await app.resendInvite(member);
    if (ok) {
      memberSuccess = t('members.inviteResent', { email: member.email });
    }
  }

  async function resetPreferences() {
    const confirmed = await askConfirm({
      title: t('settings.resetTitle'),
      description: t('settings.resetBody'),
      confirmLabel: t('common.reset'),
      destructive: true
    });
    if (!confirmed) return;
    theme.setMode('system');
    try {
      localStorage.removeItem('neurelium-active-workspace');
    } catch {
      /* storage can be unavailable in private mode */
    }
    if (app.workspaces[0] !== undefined) await app.selectWorkspace(app.workspaces[0].id);
  }

  async function removeMember(member: (typeof app.members)[number]) {
    const name = member.name || member.email;
    const ok = await askConfirm({
      title: member.invited
        ? t('members.cancelInviteTitle', { name })
        : t('members.removeTitle', { name }),
      description: member.invited
        ? t('members.cancelInviteBody')
        : t('members.removeDescription'),
      confirmLabel: member.invited ? t('members.cancelInvite') : t('members.remove'),
      destructive: true
    });
    if (ok) await app.removeMember(member.membershipId);
  }

  async function transferOwnership(member: {
    userId: string;
    name: string;
    email: string;
  }) {
    if (app.workspace === null) return;
    const confirmed = await askConfirm({
      title: t('settings.transferTitle', { name: member.name || member.email }),
      description: t('settings.transferBody'),
      confirmLabel: t('settings.transferConfirm'),
      destructive: true
    });
    if (confirmed) await app.transferOwnership(member.userId);
  }

  async function deleteWorkspace() {
    if (app.workspace === null) return;
    const confirmed = await askConfirm({
      title: t('settings.deleteTitle', { name: app.workspace.name }),
      description: t('settings.deleteBody'),
      confirmLabel: t('settings.deleteWorkspace'),
      destructive: true
    });
    if (confirmed) await app.deleteWorkspace();
  }

  async function leaveWorkspace() {
    if (app.workspace === null) return;
    const confirmed = await askConfirm({
      title: t('settings.leaveTitle', { name: app.workspace.name }),
      description: t('settings.leaveBody'),
      confirmLabel: t('settings.leaveConfirm'),
      destructive: true
    });
    if (confirmed) await app.leaveWorkspace();
  }

  const selectClass = 'select-field';
</script>

<svelte:head><title>{t('shell.settings')} · Neurelium</title></svelte:head>

<div class="mx-auto max-w-2xl space-y-5">
  <PageHeader title={t('shell.settings')} subtitle={t('settings.subtitle')} />

  <section class="surface p-4 sm:p-5">
    <div class="flex items-center gap-3">
      <span class="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
        <Building2 class="size-5" />
      </span>
      <div>
        <h2 class="text-sm font-semibold">{t('shell.workspace')}</h2>
        <p class="text-xs text-muted-foreground">
          {app.workspace?.name ?? t('settings.noWorkspace')}
        </p>
      </div>
    </div>

    <div class="mt-4 grid gap-4 sm:grid-cols-2">
      <div class="sm:col-span-2 space-y-2">
        <Label for="workspace-name">{t('field.name')}</Label>
        <Input
          id="workspace-name"
          bind:value={workspaceName}
          maxlength={80}
          disabled={app.workspaceRole !== 'owner'}
        />
      </div>
      <div class="space-y-2">
        <Label for="daily-target">{t('settings.dailyTarget')}</Label>
        <Input
          id="daily-target"
          type="number"
          min={1}
          max={100}
          step={1}
          inputmode="numeric"
          bind:value={dailyTargetPercent}
          disabled={app.workspaceRole !== 'owner'}
        />
        <p class="text-xs text-muted-foreground">
          {t('settings.dailyTargetHint')}
        </p>
      </div>
      <div class="sm:col-span-2">
        <p class="text-xs text-muted-foreground">{t('settings.weekStart')}</p>
      </div>
      <div class="sm:col-span-2 space-y-2">
        <Label for="override-mode">{t('settings.overrides')}</Label>
        <select
          id="override-mode"
          class={selectClass}
          bind:value={categoryOverrideMode}
          disabled={app.workspaceRole !== 'owner'}
        >
          <option value="any">{t('settings.overrideAny')}</option>
          <option value="done_only">{t('settings.overrideDone')}</option>
        </select>
      </div>
    </div>

    {#if workspaceSuccess}
      <p class="mt-4 rounded-xl bg-primary/10 px-3 py-2 text-sm text-primary" role="status">
        {workspaceSuccess}
      </p>
    {/if}

    <div class="mt-4 flex items-center justify-end gap-3">
      {#if app.workspaceRole !== 'owner'}
        <p class="text-xs text-muted-foreground">{t('settings.ownerOnly')}</p>
      {/if}
      <Button
        onclick={saveWorkspace}
        disabled={app.busy || app.workspace === null || app.workspaceRole !== 'owner'}
      >
        {t('settings.saveWorkspace')}
      </Button>
    </div>
  </section>

  <section class="surface p-4 sm:p-5">
    <div class="flex items-center gap-3">
      <span class="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
        <Users class="size-5" />
      </span>
      <div>
        <h2 class="text-sm font-semibold">{t('members.title')}</h2>
        <p class="text-xs text-muted-foreground">
          {t('members.hint')}
        </p>
      </div>
    </div>

    {#if memberSuccess}
      <p class="mt-3 rounded-xl bg-primary/10 px-3 py-2 text-sm text-primary" role="status">
        {memberSuccess}
      </p>
    {/if}

    <div class="mt-4 space-y-2">
      {#if app.membersLoading && app.members.length === 0}
        <p class="text-sm text-muted-foreground">{t('members.loading')}</p>
      {:else if app.members.length === 0}
        <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed px-3 py-2">
          <p class="text-sm text-muted-foreground">{t('members.empty')}</p>
          <Button variant="outline" size="sm" class="min-h-10" onclick={() => app.loadMembers()} disabled={app.membersLoading}>
            {t('common.retry')}
          </Button>
        </div>
      {:else}
        {#each app.members as member (member.membershipId)}
          <div
            class="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background px-3 py-2"
          >
            <div class="min-w-0">
              <p class="truncate text-sm font-medium">
                {member.name}
                {#if member.userId === app.user?.id}
                  <span class="text-muted-foreground">{t('members.you')}</span>
                {/if}
              </p>
              <p class="truncate text-xs text-muted-foreground">
                {member.email}
                {#if member.invited} · {t('members.pending')}{/if}
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              {#if app.canManageMembers && member.role !== 'owner'}
                <select
                  class="select-field-sm min-h-10 min-w-32 w-auto"
                  aria-label={t('field.role')}
                  disabled={app.busy}
                  value={member.role}
                  onchange={(event) =>
                    app.updateMemberRole(
                      member.membershipId,
                      (event.currentTarget as HTMLSelectElement).value as Exclude<
                        WorkspaceRole,
                        'owner'
                      >
                    )}
                >
                  <option value="admin">{t('role.admin')}</option>
                  <option value="member">{t('role.member')}</option>
                  <option value="learner">{t('role.learner')}</option>
                  <option value="viewer">{t('role.viewer')}</option>
                </select>
                {#if member.invited}
                  <Button
                    variant="ghost"
                    size="sm"
                    class="min-h-10"
                    disabled={app.busy}
                    onclick={() => resendInvite(member)}
                  >
                    {t('members.resend')}
                  </Button>
                {/if}
                {#if app.workspaceRole === 'owner' && member.userId !== app.user?.id && !member.invited}
                  <Button
                    variant="ghost"
                    size="sm"
                    class="min-h-10"
                    disabled={app.busy}
                    onclick={() => transferOwnership(member)}
                  >
                    {t('members.makeOwner')}
                  </Button>
                {/if}
                <Button
                  variant="ghost"
                  size="sm"
                  class="min-h-10"
                  disabled={app.busy}
                  onclick={() => removeMember(member)}
                >
                  {member.invited ? t('members.cancelInvite') : t('members.remove')}
                </Button>
              {:else}
                <span class="text-xs font-medium">{t(`role.${member.role}`)}</span>
              {/if}
            </div>
          </div>
        {/each}
      {/if}
    </div>

    {#if app.canManageMembers}
      <div class="mt-4 grid gap-3 rounded-xl bg-muted/50 p-3 sm:grid-cols-[1fr_auto_auto]">
        <div class="space-y-2">
          <Label for="invite-email">{t('members.inviteByEmail')}</Label>
          <Input
            id="invite-email"
            type="email"
            bind:value={inviteEmail}
            placeholder={t('members.invitePlaceholder')}
            oninput={() => (inviteSuccess = null)}
          />
        </div>
        <div class="space-y-2">
          <Label for="invite-role">{t('field.role')}</Label>
          <select id="invite-role" class={selectClass} bind:value={inviteRole}>
            <option value="admin">{t('role.admin')}</option>
            <option value="member">{t('role.member')}</option>
            <option value="learner">{t('members.learnerOption')}</option>
            <option value="viewer">{t('role.viewer')}</option>
          </select>
        </div>
        <div class="flex items-end">
          <Button onclick={invite} disabled={app.busy || inviteEmail.trim() === ''}>
            <UserPlus class="size-4" /> {t('members.invite')}
          </Button>
        </div>
      </div>
      {#if inviteSuccess}
        <p class="mt-3 rounded-xl bg-primary/10 px-3 py-2 text-sm text-primary" role="status">
          {inviteSuccess}
        </p>
      {/if}
    {:else}
      <p class="mt-4 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
        {t('members.inviteOwnerOnly')}
      </p>
    {/if}
  </section>

  <section class="surface p-4 sm:p-5">
    <div class="flex items-center gap-3">
      <span class="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
        <Bell class="size-5" />
      </span>
      <div>
        <h2 class="text-sm font-semibold">{t('notifications.title')}</h2>
        <p class="text-xs text-muted-foreground">{t('notifications.subtitle')}</p>
      </div>
    </div>

    <div class="mt-4 space-y-4">
      {#if !notifications.supported}
        <p class="rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          {t('notifications.unsupported')}
        </p>
      {/if}

      <p class="rounded-xl bg-shell-muted/60 px-3 py-2 text-xs text-shell-foreground dark:text-shell">
        {t('notifications.iosHint')}
      </p>

      {#if notifications.permission === 'denied'}
        <p class="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive" role="alert">
          {t('notifications.denied')}
        </p>
      {/if}

      <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background px-3 py-2.5">
        <div class="min-w-0">
          <p class="text-sm font-medium">
            {notifications.subscribed ? t('notifications.enabled') : t('notifications.disabled')}
          </p>
        </div>
        <Button
          type="button"
          variant={notifications.subscribed ? 'outline' : 'default'}
          class="min-h-10 shrink-0"
          disabled={notifications.loading || !notifications.supported || notifications.permission === 'denied'}
          onclick={toggleNotifications}
        >
          {notifications.subscribed ? t('notifications.disable') : t('notifications.enable')}
        </Button>
      </div>

      <div class="space-y-1.5">
        <Label for="evening-time">{t('notifications.eveningTime')}</Label>
        <div class="flex flex-wrap items-center gap-3">
          <Input
            id="evening-time"
            type="time"
            value={notifications.eveningTime}
            class="h-10 w-36"
            onchange={(event) => notifications.setEveningTime(event.currentTarget.value)}
          />
          <p class="text-xs text-muted-foreground">{t('notifications.eveningTimeHint')}</p>
        </div>
      </div>

      <fieldset class="space-y-2">
        <legend class="text-sm font-medium">{t('notifications.typesLabel')}</legend>
        <div class="divide-y rounded-xl border bg-background">
          {#each NOTIFICATION_TYPES as type (type)}
            <label class="flex min-h-12 cursor-pointer items-center justify-between gap-3 px-3 py-2.5">
              <span class="min-w-0 flex-1">
                <span class="block text-sm font-medium">{notificationTypeLabel(type)}</span>
                <span class="block text-xs text-muted-foreground">{notificationTypeHint(type)}</span>
              </span>
              <input
                type="checkbox"
                class="size-5 shrink-0 accent-[var(--primary)]"
                checked={notifications.types[type]}
                onchange={() => notifications.toggleType(type)}
              />
            </label>
          {/each}
        </div>
      </fieldset>

      {#if notifications.error}
        <p class="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive" role="alert">
          {notifications.error}
        </p>
      {/if}
      {#if testNotifSent}
        <p class="rounded-xl bg-primary/10 px-3 py-2 text-xs text-primary" role="status">
          {t('notifications.testSent')}
        </p>
      {/if}

      <div class="flex justify-end">
        <Button
          type="button"
          variant="outline"
          class="min-h-10"
          disabled={!notifications.supported || notifications.loading || sendingTestNotif}
          onclick={handleSendTestNotification}
        >
          <Send class="size-4" />
          {t('notifications.sendTest')}
        </Button>
      </div>
    </div>
  </section>

  <section class="surface p-4 sm:p-5">
    <div class="flex items-center gap-3">
      <span class="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
        <Palette class="size-5" />
      </span>
      <div>
        <h2 class="text-sm font-semibold">{t('settings.appearance')}</h2>
        <p class="text-xs text-muted-foreground">{t('settings.appearanceHint')}</p>
      </div>
    </div>
    <div class="mt-4 max-w-sm space-y-4">
      <ThemeToggle />
      <div class="space-y-2">
        <Label for="language">{t('settings.language')}</Label>
        <select
          id="language"
          class="select-field"
          value={i18n.locale}
          onchange={(event) => i18n.setLocale((event.currentTarget as HTMLSelectElement).value as Locale)}
        >
          {#each LOCALES as option (option.value)}
            <option value={option.value}>{option.label}</option>
          {/each}
        </select>
      </div>
    </div>
  </section>

  <a href="/account" class="flex items-center gap-3 surface p-4 hover:bg-muted/50 sm:p-5">
    <span class="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
      <UserRound class="size-5" />
    </span>
    <span class="min-w-0 flex-1">
      <span class="block text-sm font-semibold">{t('shell.account')}</span>
      <span class="block text-xs text-muted-foreground">{t('settings.accountHint')}</span>
    </span>
    <ChevronRight class="size-5 text-muted-foreground" />
  </a>


  <section class="surface p-4 sm:p-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-sm font-semibold">{t('settings.local')}</h2>
        <p class="mt-1 text-xs text-muted-foreground">{t('settings.localHint')}</p>
      </div>
      <Button variant="outline" onclick={resetPreferences}>
        <RotateCcw class="size-4" /> {t('common.reset')}
      </Button>
    </div>
  </section>

  {#if app.workspaceRole === 'owner' && app.workspace !== null}
    <section class="surface ring-1 ring-destructive/30 p-4 sm:p-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-sm font-semibold text-destructive">{t('settings.deleteWorkspace')}</h2>
          <p class="mt-1 text-xs text-muted-foreground">
            {t('settings.deleteHint')}
          </p>
        </div>
        <Button variant="destructive" class="min-h-10" onclick={deleteWorkspace} disabled={app.busy}>
          <Trash2 class="size-4" /> {t('common.delete')}
        </Button>
      </div>
    </section>
  {:else if app.workspace !== null}
    <section class="surface ring-1 ring-destructive/30 p-4 sm:p-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-sm font-semibold text-destructive">{t('settings.leaveWorkspace')}</h2>
          <p class="mt-1 text-xs text-muted-foreground">
            {t('settings.leaveHint')}
          </p>
        </div>
        <Button variant="destructive" class="min-h-10" onclick={leaveWorkspace} disabled={app.busy}>
          <LogOut class="size-4" /> {t('settings.leaveConfirm')}
        </Button>
      </div>
    </section>
  {/if}
</div>
