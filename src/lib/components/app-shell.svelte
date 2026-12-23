<script lang="ts">
  import type { Snippet } from 'svelte';
  import { app } from '#lib/state/app.svelte.js';
  import { timer } from '#lib/state/timer.svelte.js';
  import { ui, SHEET_CLASS } from '#lib/state/ui.svelte.js';
  import { t } from '#lib/i18n/index.svelte.js';
  import NavLinks from './nav-links.svelte';
  import BottomTabs from './bottom-tabs.svelte';
  import QuickAddSheet from './quick-add-sheet.svelte';
  import FocusTimer from './focus-timer.svelte';
  import UndoToast from './undo-toast.svelte';
  import OfflineBanner from './offline-banner.svelte';
  import StreakBadge from './streak-badge.svelte';
  import ThemeToggle from './theme-toggle.svelte';
  import TurtleMascot from './turtle-mascot.svelte';
  import Modal from '#lib/components/ui/modal.svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import {
    Check,
    ChevronDown,
    LoaderCircle,
    LogOut,
    Plus,
    RefreshCw,
    Settings
  } from '@lucide/svelte';

  let { children }: { children: Snippet } = $props();
  let addingWorkspace = $state(false);
  let workspaceName = $state('');
  let workspaceFormError = $state<string | null>(null);

  let initials = $derived(
    (app.user?.name ?? app.user?.email ?? '?')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('')
  );

  let desktopWorkspaceOpen = $state(false);
  let desktopWorkspaceMenuEl = $state<HTMLDivElement | null>(null);
  let activeTimerTask = $derived(
    timer.taskId ? (app.tasks.find((item) => item.id === timer.taskId) ?? null) : null
  );
  let activeTimerStudyLinks = $derived(
    (activeTimerTask?.studyLinks ?? []).map((link) => ({
      id: link.id,
      label: link.title,
      url: link.url
    }))
  );

  $effect(() => {
    if (typeof window === 'undefined') return;
    function onKeydown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key === 'k' && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        if (app.canEditPlan) ui.quickAddOpen = true;
        window.dispatchEvent(new CustomEvent('neurelium:command-palette'));
      } else if (key === 'f' && event.shiftKey && !event.altKey) {
        event.preventDefault();
        if (timer.status === 'running' || timer.status === 'paused') {
          timer.restore();
        } else if (app.canRecordProgress) {
          timer.openQuick();
        }
      }
    }
    window.addEventListener('keydown', onKeydown);
    return () => window.removeEventListener('keydown', onKeydown);
  });

  $effect(() => {
    if (!desktopWorkspaceOpen || typeof window === 'undefined') return;
    function onPointerDown(event: PointerEvent) {
      if (desktopWorkspaceMenuEl && !desktopWorkspaceMenuEl.contains(event.target as Node)) {
        desktopWorkspaceOpen = false;
        addingWorkspace = false;
        workspaceFormError = null;
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        desktopWorkspaceOpen = false;
        addingWorkspace = false;
        workspaceFormError = null;
      }
    }
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  });

  async function switchWorkspace(id: string) {
    ui.workspaceSheetOpen = false;
    desktopWorkspaceOpen = false;
    addingWorkspace = false;
    workspaceFormError = null;
    if (id !== app.workspace?.id) await app.selectWorkspace(id);
  }

  function cancelAddWorkspace() {
    workspaceName = '';
    workspaceFormError = null;
    addingWorkspace = false;
  }

  async function addWorkspace(event: SubmitEvent) {
    event.preventDefault();
    workspaceFormError = null;
    if (workspaceName.trim() === '') {
      workspaceFormError = t('shell.workspaceNameRequired');
      return;
    }
    await app.createWorkspace(workspaceName.trim());
    if (app.error === null) {
      workspaceName = '';
      workspaceFormError = null;
      addingWorkspace = false;
      ui.workspaceSheetOpen = false;
      desktopWorkspaceOpen = false;
    } else {
      workspaceFormError = app.error;
      app.clearError();
    }
  }
</script>

{#snippet newWorkspace()}
  {#if addingWorkspace}
    <form class="space-y-2" onsubmit={addWorkspace} novalidate>
      <div class="flex gap-2">
        <Input
          bind:value={workspaceName}
          placeholder={t('shell.workspaceName')}
          class="h-11"
          aria-label={t('shell.workspaceName')}
          required
          oninput={() => (workspaceFormError = null)}
        />
        <Button
          type="submit"
          size="icon"
          class="size-11 shrink-0"
          aria-label={t('shell.createWorkspace')}
          disabled={app.busy}
        >
          <Plus class="size-4" />
        </Button>
      </div>
      {#if workspaceFormError}
        <p class="rounded-lg bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive" role="alert">
          {workspaceFormError}
        </p>
      {/if}
      <div class="flex justify-end">
        <Button type="button" variant="ghost" size="sm" onclick={cancelAddWorkspace}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  {:else}
    <Button variant="ghost" class="h-11 w-full justify-start" onclick={() => (addingWorkspace = true)}>
      <Plus class="size-4" />
      {t('shell.newWorkspace')}
    </Button>
  {/if}
{/snippet}

<div class="min-h-dvh bg-background md:flex">
  <header
    class="sticky top-0 z-30 flex items-center gap-2 border-b bg-background/90 px-3 pb-2 backdrop-blur md:hidden"
    style="padding-top: calc(0.5rem + env(safe-area-inset-top))"
  >
    <button
      type="button"
      class="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full border border-border/60 bg-card px-3 text-left transition-colors hover:bg-muted/60"
      aria-label={t('shell.switchWorkspace')}
      onclick={() => (ui.workspaceSheetOpen = true)}
    >
      <span
        class="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground"
        aria-hidden="true">{(app.workspace?.name ?? 'N').charAt(0).toUpperCase()}</span
      >
      <span class="truncate text-sm font-semibold">{app.workspace?.name ?? 'Neurelium'}</span>
      {#if app.workspaces.length > 1}
        <span class="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
          {app.workspaces.length}
        </span>
      {/if}
      {#if app.busy}
        <LoaderCircle class="ml-auto size-3.5 shrink-0 animate-spin text-muted-foreground" aria-label={t('shell.updating')} />
      {:else}
        <ChevronDown class="ml-auto size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      {/if}
    </button>
    <StreakBadge />
    <a
      href="/settings"
      aria-label={t('shell.settings')}
      class="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground hover:text-foreground"
    >
      <Settings class="size-[18px]" />
    </a>
    <a
      href="/account"
      aria-label={t('shell.account')}
      class="grid size-10 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
    >
      {initials}
    </a>
  </header>

  <aside
    class="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col overflow-y-auto border-r bg-sidebar px-4 py-4 text-sidebar-foreground md:flex"
    aria-label={t('shell.sidebar')}
  >
    <div class="mb-5 flex items-center justify-between gap-2">
      <a href="/" class="flex items-center gap-2">
        <TurtleMascot class="size-10" />
        <span class="font-heading text-lg font-bold">Neurelium</span>
      </a>
      {#if app.busy}
        <LoaderCircle class="size-4 shrink-0 animate-spin text-muted-foreground" aria-label={t('shell.updating')} />
      {:else}
        <StreakBadge />
      {/if}
    </div>

    <div class="relative mb-4" bind:this={desktopWorkspaceMenuEl}>
      <p class="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-sidebar-foreground/60">
        {t('shell.workspace')}
      </p>
      <button
        type="button"
        class="flex h-11 w-full items-center gap-2.5 rounded-xl border bg-card px-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-haspopup="listbox"
        aria-expanded={desktopWorkspaceOpen}
        aria-label={t('shell.switchWorkspace')}
        disabled={app.busy}
        onclick={() => (desktopWorkspaceOpen = !desktopWorkspaceOpen)}
      >
        <span
          class="grid size-7 shrink-0 place-items-center rounded-lg bg-primary text-xs font-bold text-primary-foreground"
          aria-hidden="true"
        >
          {(app.workspace?.name ?? 'N').charAt(0).toUpperCase()}
        </span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-semibold">{app.workspace?.name ?? 'Neurelium'}</span>
          <span class="block truncate text-[11px] text-muted-foreground">
            {app.workspaces.length} {t('shell.workspaces').toLowerCase()}
          </span>
        </span>
        <ChevronDown
          class="size-4 shrink-0 text-muted-foreground transition-transform {desktopWorkspaceOpen ? 'rotate-180' : ''}"
          aria-hidden="true"
        />
      </button>

      {#if desktopWorkspaceOpen}
        <div
          class="absolute left-0 right-0 top-[calc(100%+0.375rem)] z-40 rounded-2xl border bg-popover p-2 text-popover-foreground shadow-lg"
          role="listbox"
          aria-label={t('shell.workspaces')}
        >
          <div class="max-h-56 space-y-1 overflow-y-auto">
            {#each app.workspaces as workspace (workspace.id)}
              {@const isCurrent = workspace.id === app.workspace?.id}
              <button
                type="button"
                role="option"
                aria-selected={isCurrent}
                class="flex min-h-10 w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-sm transition-colors {isCurrent
                  ? 'bg-primary/10 font-semibold text-primary'
                  : 'hover:bg-muted'}"
                onclick={() => switchWorkspace(workspace.id)}
              >
                <span
                  class="grid size-6 shrink-0 place-items-center rounded-lg text-[11px] font-semibold {isCurrent
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground'}"
                  aria-hidden="true"
                >
                  {workspace.name.charAt(0).toUpperCase()}
                </span>
                <span class="min-w-0 flex-1 truncate">{workspace.name}</span>
                {#if isCurrent}
                  <Check class="size-4 shrink-0 text-primary" aria-label={t('shell.current')} />
                {/if}
              </button>
            {/each}
          </div>
          <div class="mt-2 border-t pt-2">
            {@render newWorkspace()}
          </div>
        </div>
      {/if}
    </div>

    {#if app.canEditPlan}
      <Button class="mb-3 h-10 w-full justify-start" onclick={() => (ui.quickAddOpen = true)}>
        <Plus class="size-4" />
        {t('quickAdd.open')}
      </Button>
    {/if}

    <NavLinks />

    <div class="mt-auto space-y-3 pt-6">
      <div class="space-y-2">
        <p class="text-xs font-medium text-sidebar-foreground/70">{t('shell.theme')}</p>
        <ThemeToggle />
      </div>
      {#if app.user}
        <div class="flex items-center gap-2 rounded-xl border bg-card p-2">
          <a href="/account" class="flex min-w-0 flex-1 items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span
              class="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
              aria-hidden="true"
            >
              {initials}
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-medium">{app.user.name ?? t('shell.student')}</span>
              <span class="block truncate text-xs text-muted-foreground">{t(`role.${app.workspaceRole}`)}</span>
            </span>
          </a>
          <a
            href="/settings"
            aria-label={t('shell.settings')}
            class="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Settings class="size-4" />
          </a>
        </div>
      {/if}
      <div class="grid grid-cols-2 gap-2">
        <Button variant="outline" class="h-10" onclick={() => app.refresh()} disabled={app.busy}>
          <RefreshCw class="size-4" />
          {t('shell.refresh')}
        </Button>
        <Button variant="ghost" class="h-10" onclick={() => app.signOut()}>
          <LogOut class="size-4" />
          {t('shell.signOut')}
        </Button>
      </div>
    </div>
  </aside>

  <main class="min-w-0 flex-1 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-10">
    <div class="mx-auto w-full max-w-5xl px-3 py-4 sm:px-6 md:py-8">
      <div class="mb-3 empty:hidden">
        <OfflineBanner
          pendingCount={app.offlinePendingCount}
          syncing={app.offlineSyncing}
          failedCount={app.offlineFailedCount}
        />
      </div>
      {#if app.workspaceRole === 'viewer'}
        <div
          class="mb-4 rounded-2xl bg-shell-muted px-3 py-2 text-sm text-shell-foreground dark:text-shell"
          role="status"
        >
          {t('shell.viewOnly')}
        </div>
      {/if}
      {#if app.error}
        <div
          class="mb-4 flex items-start justify-between gap-3 rounded-2xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
          role="alert"
        >
          <p>{app.error}</p>
          <button
            type="button"
            class="min-h-10 shrink-0 rounded-md px-2 text-xs font-medium underline-offset-2 hover:underline"
            onclick={() => app.clearError()}
          >
            {t('common.dismiss')}
          </button>
        </div>
      {/if}

      {#if app.workspace === null}
        <div class="grid min-h-[50dvh] place-items-center text-center">
          <div>
            <p class="text-sm text-muted-foreground">{t('shell.preparing')}</p>
            {#if app.error}
              <Button class="mt-4" onclick={() => app.refresh()}>{t('common.retry')}</Button>
            {/if}
          </div>
        </div>
      {:else}
        {@render children()}
      {/if}
    </div>
  </main>
  <BottomTabs />
</div>

<Modal
  bind:open={ui.workspaceSheetOpen}
  title={t('shell.workspaces')}
  description={t('shell.workspacesHint')}
  class={SHEET_CLASS}
  onOpenChange={(open) => {
    if (!open) {
      addingWorkspace = false;
      workspaceFormError = null;
    }
  }}
>
  <div class="mt-4 space-y-1">
    {#each app.workspaces as workspace (workspace.id)}
      {@const isCurrent = workspace.id === app.workspace?.id}
      <button
        type="button"
        class="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm transition-colors {isCurrent
          ? 'bg-primary/10 font-semibold text-primary'
          : 'hover:bg-muted'}"
        onclick={() => switchWorkspace(workspace.id)}
      >
        <span
          class="grid size-7 shrink-0 place-items-center rounded-lg text-xs font-semibold {isCurrent
            ? 'bg-primary text-primary-foreground'
            : 'bg-primary/10 text-primary'}"
          aria-hidden="true">{workspace.name.charAt(0).toUpperCase()}</span
        >
        <span class="min-w-0 flex-1 truncate font-medium">{workspace.name}</span>
        {#if isCurrent}
          <Check class="size-4 text-primary" aria-label={t('shell.current')} />
        {/if}
      </button>
    {/each}
  </div>
  <div class="mt-2 border-t pt-2">
    {@render newWorkspace()}
  </div>
  <div class="mt-3 grid grid-cols-2 gap-2 border-t pt-3">
    <Button variant="outline" class="h-11" onclick={() => app.refresh()} disabled={app.busy}>
      <RefreshCw class="size-4" />
      {t('shell.refresh')}
    </Button>
    <Button variant="ghost" class="h-11" onclick={() => app.signOut()}>
      <LogOut class="size-4" />
      {t('shell.signOut')}
    </Button>
  </div>
  <div class="mt-3 space-y-2 border-t pt-3">
    <p class="text-xs font-medium text-muted-foreground">{t('shell.theme')}</p>
    <ThemeToggle />
  </div>
</Modal>

<QuickAddSheet />
<FocusTimer
  subtasks={activeTimerTask?.subtasks ?? []}
  studyLinks={activeTimerStudyLinks}
  contextBookmark={activeTimerTask?.contextBookmark ?? null}
  onToggleSubtask={(stepId) => {
    if (activeTimerTask) void app.toggleTaskSubtask(activeTimerTask.id, stepId);
  }}
  onSaveBookmark={(text) => {
    if (activeTimerTask) {
      void app.setTaskBookmark(activeTimerTask.id, text.trim() === '' ? null : text);
    }
  }}
  onCompleteWithDifficulty={async (difficulty, bookmark) => {
    const entryId =
      timer.entryId ??
      (timer.taskId ? (app.weekEntries.find((entry) => entry.taskId === timer.taskId)?.id ?? null) : null);
    if (entryId) {
      const durationMinutes =
        timer.elapsedSeconds > 0 ? Math.max(1, Math.round(timer.elapsedSeconds / 60)) : undefined;
      await app.completeEntryWithDifficulty(entryId, difficulty, durationMinutes, bookmark);
    }
  }}
/>
<div
  class="pointer-events-none fixed inset-0 z-50 transition-transform {timer.open && timer.minimized
    ? '-translate-y-18 md:translate-y-0'
    : ''}"
>
  <UndoToast />
</div>
