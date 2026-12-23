<script lang="ts">
  import { i18n } from '#lib/i18n/index.svelte.js';
  import type { Category, Task, Topic } from '#lib/domain/models/hierarchy.js';
  import Modal from '#lib/components/ui/modal.svelte';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Compass, Inbox, Plus, Search, Timer } from '@lucide/svelte';

  let {
    open,
    tasks,
    topics,
    categories,
    onClose,
    onQuickCapture,
    onSelectTask,
    onOpenFocus,
    onNavigate
  }: {
    open: boolean;
    tasks: readonly Task[];
    topics: readonly Topic[];
    categories: readonly Category[];
    onClose: () => void;
    onQuickCapture: (title: string) => Promise<void>;
    onSelectTask: (taskId: string) => void;
    onOpenFocus: () => void;
    onNavigate: (path: string) => void;
  } = $props();

  const tr = (trText: string, enText: string) => (i18n.locale === 'en' ? enText : trText);

  let query = $state('');
  let activeIndex = $state(0);
  let capturing = $state(false);
  let inputEl = $state<HTMLInputElement | null>(null);

  type PaletteItem =
    | { readonly kind: 'task'; readonly id: string; readonly title: string; readonly subtitle: string; readonly icon: string | null }
    | { readonly kind: 'nav'; readonly id: string; readonly title: string; readonly path: string }
    | { readonly kind: 'focus'; readonly id: string; readonly title: string }
    | { readonly kind: 'capture'; readonly id: string; readonly title: string; readonly captureText: string };

  let topicById = $derived(new Map(topics.map((topic) => [topic.id, topic])));
  let categoryById = $derived(new Map(categories.map((cat) => [cat.id, cat])));

  let navActions = $derived<readonly PaletteItem[]>([
    { kind: 'focus', id: 'action:focus', title: tr('Odak Modunu Aç', 'Open Focus Mode') },
    { kind: 'nav', id: 'nav:/', title: tr('Bugün', 'Today'), path: '/' },
    { kind: 'nav', id: 'nav:/tasks', title: tr('Plan & Gelen Kutusu', 'Plan & Inbox'), path: '/tasks' },
    { kind: 'nav', id: 'nav:/milestones', title: tr('Hedefler', 'Milestones'), path: '/milestones' },
    { kind: 'nav', id: 'nav:/dashboard', title: tr('İlerleme', 'Progress'), path: '/dashboard' },
    { kind: 'nav', id: 'nav:/settings', title: tr('Ayarlar', 'Settings'), path: '/settings' }
  ]);

  let trimmedQuery = $derived(query.trim());
  let normalizedQuery = $derived(trimmedQuery.toLocaleLowerCase(i18n.tag));

  let matchedTasks = $derived.by<readonly PaletteItem[]>(() => {
    const filtered =
      normalizedQuery === ''
        ? tasks.filter((task) => task.status !== 'done').slice(0, 6)
        : tasks
            .filter((task) => {
              const topic = topicById.get(task.topicId);
              const cat = topic ? categoryById.get(topic.categoryId) : undefined;
              const haystack = `${task.title} ${topic?.name ?? ''} ${cat?.name ?? ''}`.toLocaleLowerCase(i18n.tag);
              return haystack.includes(normalizedQuery);
            })
            .slice(0, 8);

    return filtered.map((task) => {
      const topic = topicById.get(task.topicId);
      const cat = topic ? categoryById.get(topic.categoryId) : undefined;
      const parts = [cat?.name, topic?.name].filter((p): p is string => Boolean(p));
      return {
        kind: 'task',
        id: `task:${task.id}`,
        title: task.title,
        subtitle: parts.join(' › '),
        icon: task.icon
      };
    });
  });

  let matchedNavs = $derived.by<readonly PaletteItem[]>(() => {
    if (normalizedQuery === '') return navActions;
    return navActions.filter((item) => item.title.toLocaleLowerCase(i18n.tag).includes(normalizedQuery));
  });

  let allItems = $derived.by<readonly PaletteItem[]>(() => {
    const items: PaletteItem[] = [...matchedTasks, ...matchedNavs];
    if (trimmedQuery.length > 0) {
      const captureItem: PaletteItem = {
        kind: 'capture',
        id: 'action:capture',
        title: tr(`"${trimmedQuery}" — Gelen Kutusuna Ekle`, `Add "${trimmedQuery}" to Inbox`),
        captureText: trimmedQuery
      };
      // If there are no matches, put capture first so Enter immediately captures to Inbox.
      if (items.length === 0) {
        return [captureItem];
      }
      return [...items, captureItem];
    }
    return items;
  });

  $effect(() => {
    if (open) {
      query = '';
      activeIndex = 0;
      queueMicrotask(() => inputEl?.focus());
    }
  });

  $effect(() => {
    if (activeIndex >= allItems.length) {
      activeIndex = Math.max(0, allItems.length - 1);
    }
  });

  async function runItem(item: PaletteItem) {
    if (item.kind === 'task') {
      const taskId = item.id.slice('task:'.length);
      onSelectTask(taskId);
      onClose();
      return;
    }
    if (item.kind === 'nav') {
      onNavigate(item.path);
      onClose();
      return;
    }
    if (item.kind === 'focus') {
      onOpenFocus();
      onClose();
      return;
    }
    if (item.kind === 'capture') {
      if (capturing) return;
      capturing = true;
      try {
        await onQuickCapture(item.captureText);
        query = '';
        onClose();
      } finally {
        capturing = false;
      }
    }
  }

  async function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (allItems.length > 0) {
        activeIndex = (activeIndex + 1) % allItems.length;
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (allItems.length > 0) {
        activeIndex = (activeIndex - 1 + allItems.length) % allItems.length;
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const chosen = allItems[activeIndex];
      if (chosen) {
        await runItem(chosen);
      } else if (trimmedQuery.length > 0) {
        await runItem({
          kind: 'capture',
          id: 'action:capture',
          title: trimmedQuery,
          captureText: trimmedQuery
        });
      }
    }
  }
</script>

<Modal
  {open}
  title={tr('Hızlı Arama & Yakalama', 'Quick Search & Capture')}
  description={tr(
    'Görev ara, sayfaya geç veya eşleşmeyen metinde Enter’a basıp Gelen Kutusuna ekle.',
    'Search tasks, jump to a view, or press Enter on new text to capture straight to Inbox.'
  )}
  onOpenChange={(value) => {
    if (!value) onClose();
  }}
>
  <div class="space-y-3" onkeydown={handleKeydown} role="presentation">
    <div class="relative">
      <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        bind:ref={inputEl}
        bind:value={query}
        type="search"
        placeholder={tr('Görev ara veya yeni fikir yaz…', 'Search tasks or type a quick task…')}
        aria-label={tr('Komut ve görev ara', 'Search commands and tasks')}
        class="h-11 pl-9"
        oninput={() => (activeIndex = 0)}
      />
    </div>

    <div class="max-h-72 space-y-1 overflow-y-auto pr-0.5" role="listbox">
      {#each allItems as item, idx (item.id)}
        {@const active = idx === activeIndex}
        <button
          type="button"
          role="option"
          aria-selected={active}
          disabled={capturing}
          class="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm transition-colors {active
            ? 'bg-primary/12 text-foreground'
            : 'hover:bg-muted/70'}"
          onmouseenter={() => (activeIndex = idx)}
          onclick={() => runItem(item)}
        >
          {#if item.kind === 'task'}
            <span class="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-sm" aria-hidden="true">
              {item.icon ?? '📌'}
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate font-medium">{item.title}</span>
              {#if item.subtitle}
                <span class="block truncate text-xs text-muted-foreground">{item.subtitle}</span>
              {/if}
            </span>
          {:else if item.kind === 'focus'}
            <span class="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary" aria-hidden="true">
              <Timer class="size-4" />
            </span>
            <span class="min-w-0 flex-1 truncate font-medium">{item.title}</span>
          {:else if item.kind === 'nav'}
            <span class="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground" aria-hidden="true">
              <Compass class="size-4" />
            </span>
            <span class="min-w-0 flex-1 truncate font-medium">{item.title}</span>
          {:else}
            <span class="grid size-7 shrink-0 place-items-center rounded-lg bg-moss/15 text-moss" aria-hidden="true">
              <Plus class="size-4" />
            </span>
            <span class="min-w-0 flex-1 truncate font-medium text-moss">{item.title}</span>
            <span class="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
              <Inbox class="size-3" />
              Enter
            </span>
          {/if}
        </button>
      {/each}
    </div>
  </div>
</Modal>
