<script lang="ts" generics="T extends string">
  import type { Component } from 'svelte';
  import { cn } from '#lib/utils.js';

  type Option = { value: T; label: string; count?: number; icon?: Component<{ class?: string }> };

  let {
    options,
    value = $bindable(),
    label,
    tabs = false,
    onselect,
    class: className
  }: {
    options: readonly Option[];
    value: T;
    label: string;
    /** Renders as a tab list (for switching views) instead of a button group. */
    tabs?: boolean;
    onselect?: (value: T) => void;
    class?: string;
  } = $props();

  function pick(next: T) {
    value = next;
    onselect?.(next);
  }
</script>

<div
  class={cn('grid gap-1 rounded-full bg-muted p-1', className)}
  style:grid-template-columns={`repeat(${options.length}, minmax(0, 1fr))`}
  role={tabs ? 'tablist' : 'group'}
  aria-label={label}
>
  {#each options as option (option.value)}
    <button
      type="button"
      role={tabs ? 'tab' : undefined}
      aria-selected={tabs ? value === option.value : undefined}
      aria-pressed={tabs ? undefined : value === option.value}
      class={cn(
        'inline-flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-bold transition-colors',
        value === option.value
          ? 'bg-card text-foreground shadow-sm'
          : 'text-muted-foreground hover:text-foreground'
      )}
      onclick={() => pick(option.value)}
    >
      {#if option.icon}<option.icon class="size-4 shrink-0" />{/if}
      <span class="truncate">{option.label}</span>
      {#if option.count !== undefined}
        <span class="text-xs tabular-nums text-muted-foreground">{option.count}</span>
      {/if}
    </button>
  {/each}
</div>
