<script lang="ts">
  import { i18n, LOCALES, t, type Locale } from '#lib/i18n/index.svelte.js';
  import { app } from '#lib/state/app.svelte.js';
  import { askConfirm } from '#lib/state/confirm.svelte.js';
  import { theme } from '#lib/state/theme.svelte.js';
  import ThemeToggle from '#lib/components/theme-toggle.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import {
    ChevronRight,
    RotateCcw,
    Settings,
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

  $effect(() => {
    const workspace = app.workspace;
    if (workspace === null || workspace.id === loadedWorkspaceId) return;
    loadedWorkspaceId = workspace.id;
    workspaceName = workspace.name;
    categoryOverrideMode = workspace.categoryOverrideMode ?? 'any';
    dailyTargetPercent = workspace.dailyTargetPercent ?? 15;
  });

  $effect(() => {
    const workspace = app.workspace;
    if (workspace === null || workspace.id === membersLoadedFor) return;
    membersLoadedFor = workspace.id;
    void app.loadMembers();
  });

  async function saveWorkspace() {
    await app.updateWorkspaceSettings({
      name: workspaceName,
      categoryOverrideMode,
      dailyTargetPercent
    });
  }

  async function invite() {
    if (inviteEmail.trim() === '') return;
    await app.inviteMember(inviteEmail, inviteRole);
    inviteEmail = '';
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
    const ok = await askConfirm({
      title: t('members.removeTitle', { name: member.name || member.email }),
      description: t('members.removeDescription'),
      confirmLabel: t('members.remove'),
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

  const selectClass =
    'h-10 w-full rounded-xl border bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-ring';
</script>

<svelte:head><title>{t('shell.settings')} · Neurelium</title></svelte:head>

<div class="mx-auto max-w-2xl space-y-5">
  <header>
    <h1 class="text-3xl font-bold tracking-tight">{t('shell.settings')}</h1>
    <p class="mt-1 text-sm text-muted-foreground">{t('settings.subtitle')}</p>
  </header>

  <section class="surface p-4 sm:p-5">
    <div class="flex items-center gap-3">
      <span class="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
        <Settings class="size-5" />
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

    <div class="mt-4 space-y-2">
      {#if app.membersLoading && app.members.length === 0}
        <p class="text-sm text-muted-foreground">{t('members.loading')}</p>
      {:else if app.members.length === 0}
        <p class="text-sm text-muted-foreground">{t('members.empty')}</p>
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
            <div class="flex items-center gap-2">
              {#if app.workspaceRole === 'owner' && member.role !== 'owner'}
                <select
                  class={selectClass + ' h-9 w-32'}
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
                {#if member.userId !== app.user?.id}
                  <Button
                    variant="ghost"
                    size="sm"
                    onclick={() => transferOwnership(member)}
                  >
                    {t('members.makeOwner')}
                  </Button>
                {/if}
                <Button
                  variant="ghost"
                  size="sm"
                  onclick={() => removeMember(member)}
                >
                  {t('members.remove')}
                </Button>
              {:else}
                <span class="text-xs font-medium">{t(`role.${member.role}`)}</span>
              {/if}
            </div>
          </div>
        {/each}
      {/if}
    </div>

    {#if app.workspaceRole === 'owner'}
      <div class="mt-4 grid gap-3 rounded-xl bg-muted/50 p-3 sm:grid-cols-[1fr_auto_auto]">
        <div class="space-y-2">
          <Label for="invite-email">{t('members.inviteByEmail')}</Label>
          <Input
            id="invite-email"
            type="email"
            bind:value={inviteEmail}
            placeholder={t('members.invitePlaceholder')}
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
    {:else}
      <p class="mt-4 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
        {t('members.inviteOwnerOnly')}
      </p>
    {/if}
  </section>

  <section class="surface p-4 sm:p-5">
    <div class="flex items-center gap-3">
      <span class="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
        <Settings class="size-5" />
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
          class="h-11 w-full rounded-xl border bg-card px-3 text-sm"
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

  <section class="surface p-4 sm:p-5">
    <div class="flex items-center justify-between gap-3">
      <div>
        <h2 class="text-sm font-semibold">{t('shell.account')}</h2>
        <p class="mt-1 text-xs text-muted-foreground">{t('settings.accountHint')}</p>
      </div>
      <a
        href="/account"
        class="inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium hover:bg-muted"
      >
        <UserRound class="size-4" /> {t('shell.account')}
        <ChevronRight class="size-4" />
      </a>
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
        <Button variant="destructive" onclick={deleteWorkspace} disabled={app.busy}>
          <Trash2 class="size-4" /> {t('common.delete')}
        </Button>
      </div>
    </section>
  {/if}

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
</div>
