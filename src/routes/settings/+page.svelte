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
  import { toast } from '#lib/state/toast.svelte.js';
  import {
    v3Prefs,
    type RecommendationStrategyPref
  } from '#lib/state/v3-preferences.svelte.js';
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
    Sparkles,
    Trash2,
    UserRound,
    UserPlus,
    Users
  } from '@lucide/svelte';
  import type { CategoryOverrideMode } from '#lib/domain/models/category-status.js';
  import type { Weekday } from '#lib/domain/models/hierarchy.js';
  import type { WorkspaceRole } from '#lib/domain/models/workspace-member.js';

  const STRATEGY_OPTIONS: readonly {
    readonly value: RecommendationStrategyPref;
    readonly label: string;
    readonly hint: string;
  }[] = [
    {
      value: 'balanced',
      label: 'Dengeli',
      hint: 'Tüm dersler arasında dengeli ilerleme önerir.'
    },
    {
      value: 'deadline',
      label: 'Acil Hedef',
      hint: 'Yaklaşan hedef tarihlerine ve tekrarlara öncelik verir.'
    },
    {
      value: 'focus-category',
      label: 'Tek Ders',
      hint: 'Seçtiğin tek bir derse odaklanan görevleri öne çıkarır.'
    }
  ];

  const REST_DAY_OPTIONS: readonly { readonly day: Weekday; readonly label: string }[] = [
    { day: 1, label: 'Pzt' },
    { day: 2, label: 'Sal' },
    { day: 3, label: 'Çar' },
    { day: 4, label: 'Per' },
    { day: 5, label: 'Cum' },
    { day: 6, label: 'Cmt' },
    { day: 0, label: 'Paz' }
  ];

  let loadedWorkspaceId = $state<string | null>(null);
  let workspaceName = $state('');
  let categoryOverrideMode = $state<CategoryOverrideMode>('any');
  let dailyTargetPercent = $state(15);
  let dailyCapacityWeekday = $state(120);
  let dailyCapacityWeekend = $state(240);
  let membersLoadedFor = $state<string | null>(null);
  let inviteEmail = $state('');
  let inviteRole = $state<Exclude<WorkspaceRole, 'owner'>>('member');
  let workspaceSuccess = $state<string | null>(null);
  let memberSuccess = $state<string | null>(null);
  let inviteSuccess = $state<string | null>(null);
  let testNotifSent = $state(false);
  let sendingTestNotif = $state(false);

  const rootCategories = $derived(app.categories.filter((category) => category.parentId === null));
  const restDays = $derived(app.workspace?.restDays ?? []);
  const activeStrategyHint = $derived(
    STRATEGY_OPTIONS.find((option) => option.value === v3Prefs.recommendationStrategy)?.hint ?? ''
  );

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
    dailyCapacityWeekday = workspace.dailyCapacityWeekday ?? 120;
    dailyCapacityWeekend = workspace.dailyCapacityWeekend ?? 240;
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

  function selectStrategy(strategy: RecommendationStrategyPref) {
    if (strategy === 'focus-category') {
      const nextFocusId = v3Prefs.focusCategoryId ?? rootCategories[0]?.id ?? null;
      v3Prefs.setRecommendationStrategy(strategy, nextFocusId);
    } else {
      v3Prefs.setRecommendationStrategy(strategy);
    }
  }

  async function saveDailyCapacity() {
    const weekday = Math.max(15, Math.min(720, Math.round(Number(dailyCapacityWeekday) || 120)));
    const weekend = Math.max(15, Math.min(720, Math.round(Number(dailyCapacityWeekend) || 240)));
    dailyCapacityWeekday = weekday;
    dailyCapacityWeekend = weekend;
    const ok = await app.updateWorkspaceSettings({
      dailyCapacityWeekday: weekday,
      dailyCapacityWeekend: weekend
    });
    if (ok && app.error === null) {
      toast.show('Günlük çalışma kapasitesi kaydedildi.', 'success');
    }
  }

  async function handleToggleRestDay(day: Weekday) {
    await app.toggleRestDay(day);
    if (app.error === null) {
      toast.show('Dinlenme günleri güncellendi.', 'success');
    }
  }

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
        <Sparkles class="size-5" />
      </span>
      <div>
        <h2 class="text-sm font-semibold">Bireysel Çalışma & Planlama</h2>
        <p class="text-xs text-muted-foreground">
          Arayüz yoğunluğu, öneri stratejisi, günlük çalışma kapasitesi ve dinlenme günleri.
        </p>
      </div>
    </div>

    <div class="mt-4 space-y-5">
      <!-- Sade Mod / Gelişmiş Mod -->
      <div class="space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background p-3">
          <div class="min-w-0 flex-1">
            <p class="text-sm font-medium">Arayüz Modu</p>
            <p class="text-xs text-muted-foreground">
              Sade Mod, ağırlık puanlarını ve ek hiyerarşi kalabalığını gizleyerek odaklanmanı kolaylaştırır.
            </p>
          </div>
          <div class="inline-flex shrink-0 rounded-xl bg-muted/70 p-1" role="group" aria-label="Arayüz Modu">
            <button
              type="button"
              class="min-h-9 rounded-lg px-3 text-xs font-medium transition-colors {v3Prefs.simpleMode
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'}"
              aria-pressed={v3Prefs.simpleMode}
              onclick={() => v3Prefs.setSimpleMode(true)}
            >
              Sade Mod
            </button>
            <button
              type="button"
              class="min-h-9 rounded-lg px-3 text-xs font-medium transition-colors {!v3Prefs.simpleMode
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'}"
              aria-pressed={!v3Prefs.simpleMode}
              onclick={() => v3Prefs.setSimpleMode(false)}
            >
              Gelişmiş Mod
            </button>
          </div>
        </div>
      </div>

      <!-- Öneri Stratejisi -->
      <div class="space-y-2">
        <p class="text-sm font-medium">Öneri Stratejisi</p>
        <div class="grid grid-cols-3 gap-2" role="group" aria-label="Öneri Stratejisi">
          {#each STRATEGY_OPTIONS as option (option.value)}
            {@const active = v3Prefs.recommendationStrategy === option.value}
            <button
              type="button"
              class="min-h-10 rounded-xl border px-3 py-2 text-xs font-medium transition-colors sm:text-sm {active
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border bg-background text-muted-foreground hover:bg-muted/50 hover:text-foreground'}"
              aria-pressed={active}
              onclick={() => selectStrategy(option.value)}
            >
              {option.label}
            </button>
          {/each}
        </div>
        {#if activeStrategyHint}
          <p class="text-xs text-muted-foreground">{activeStrategyHint}</p>
        {/if}

        {#if v3Prefs.recommendationStrategy === 'focus-category'}
          <div class="pt-1 space-y-1.5">
            <Label for="focus-category">Odaklanılacak Ders</Label>
            {#if rootCategories.length === 0}
              <p class="rounded-xl border border-dashed px-3 py-2 text-xs text-muted-foreground">
                Henüz bir ders (kök kategori) eklenmemiş.
              </p>
            {:else}
              <select
                id="focus-category"
                class={selectClass}
                value={v3Prefs.focusCategoryId ?? ''}
                onchange={(event) => {
                  const value = (event.currentTarget as HTMLSelectElement).value;
                  v3Prefs.setFocusCategoryId(value === '' ? null : value);
                }}
              >
                <option value="">Ders seç…</option>
                {#each rootCategories as category (category.id)}
                  <option value={category.id}>
                    {category.icon ? `${category.icon} ` : ''}{category.name}
                  </option>
                {/each}
              </select>
            {/if}
          </div>
        {/if}
      </div>

      <!-- Günlük Çalışma Kapasitesi -->
      <div class="space-y-2.5 border-t pt-4">
        <div>
          <p class="text-sm font-medium">Günlük Çalışma Kapasitesi (dk)</p>
          <p class="text-xs text-muted-foreground">
            Günlük öneri listesi bu dakika bütçesine göre şekillenir.
          </p>
        </div>
        <div class="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div class="space-y-1.5">
            <Label for="capacity-weekday">Hafta İçi (dk)</Label>
            <Input
              id="capacity-weekday"
              type="number"
              min={15}
              max={720}
              step={15}
              inputmode="numeric"
              bind:value={dailyCapacityWeekday}
              disabled={app.workspaceRole !== 'owner' || app.workspace === null}
            />
          </div>
          <div class="space-y-1.5">
            <Label for="capacity-weekend">Hafta Sonu (dk)</Label>
            <Input
              id="capacity-weekend"
              type="number"
              min={15}
              max={720}
              step={15}
              inputmode="numeric"
              bind:value={dailyCapacityWeekend}
              disabled={app.workspaceRole !== 'owner' || app.workspace === null}
            />
          </div>
          <Button
            type="button"
            class="min-h-10"
            onclick={saveDailyCapacity}
            disabled={app.busy || app.workspace === null || app.workspaceRole !== 'owner'}
          >
            Kaydet
          </Button>
        </div>
      </div>

      <!-- Dinlenme Günleri -->
      <div class="space-y-2.5 border-t pt-4">
        <div>
          <p class="text-sm font-medium">Dinlenme Günleri (Seriyi Korumak İçin)</p>
          <p class="text-xs text-muted-foreground">
            Seçili günlerde çalışmasan bile serin bozulmaz.
          </p>
        </div>
        <div class="grid grid-cols-7 gap-1.5" role="group" aria-label="Dinlenme Günleri">
          {#each REST_DAY_OPTIONS as option (option.day)}
            {@const active = restDays.includes(option.day)}
            <button
              type="button"
              class="min-h-10 rounded-xl border text-xs font-medium transition-colors disabled:opacity-50 {active
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-background text-muted-foreground hover:bg-muted/50 hover:text-foreground'}"
              aria-pressed={active}
              disabled={app.busy || app.workspace === null || app.workspaceRole !== 'owner'}
              onclick={() => handleToggleRestDay(option.day)}
            >
              {option.label}
            </button>
          {/each}
        </div>
      </div>
    </div>
  </section>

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

  <details open={app.members.length > 1} class="surface group p-4 sm:p-5">
    <summary
      class="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden"
    >
      <div class="flex items-center gap-3">
        <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <Users class="size-5" />
        </span>
        <div>
          <h2 class="text-sm font-semibold">Paylaşım & Koçluk (İsteğe Bağlı)</h2>
          <p class="text-xs text-muted-foreground">
            {t('members.hint')}
          </p>
        </div>
      </div>
      <ChevronRight
        class="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90"
      />
    </summary>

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
  </details>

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
