<script lang="ts" generics="T extends string">
  import type { Component } from 'svelte';
  import { cn } from '#lib/utils.js';

  type Option = {
    value: T;
    label: string;
    count?: number;
    icon?: Component<{ class?: string }>;
    controls?: string;
  };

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

  let buttonEls = $state<(HTMLButtonElement | null)[]>([]);

  function pick(next: T) {
    value = next;
    onselect?.(next);
  }

  function handleKeydown(event: KeyboardEvent, index: number) {
    if (!tabs || options.length === 0) return;
    let nextIndex = -1;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % options.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + options.length) % options.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = options.length - 1;
    } else {
      return;
    }
    const nextOption = options[nextIndex];
    if (nextOption === undefined) return;
    event.preventDefault();
    pick(nextOption.value);
    buttonEls[nextIndex]?.focus();
  }
</script>

<div
  class={cn('grid gap-1 rounded-full bg-muted p-1', className)}
  style:grid-template-columns={`repeat(${options.length}, minmax(0, 1fr))`}
  role={tabs ? 'tablist' : 'group'}
  aria-label={label}
>
  {#each options as option, index (option.value)}
    <button
      bind:this={buttonEls[index]}
      type="button"
      role={tabs ? 'tab' : undefined}
      tabindex={tabs ? (value === option.value ? 0 : -1) : undefined}
      aria-selected={tabs ? value === option.value : undefined}
      aria-controls={tabs ? option.controls : undefined}
      aria-pressed={tabs ? undefined : value === option.value}
      class={cn(
        'inline-flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-bold transition-colors',
        value === option.value
          ? 'bg-card text-foreground shadow-sm'
          : 'text-muted-foreground hover:text-foreground'
      )}
      onclick={() => pick(option.value)}
      onkeydown={(event) => handleKeydown(event, index)}
    >
      {#if option.icon}<option.icon class="size-4 shrink-0" />{/if}
      <span class="truncate">{option.label}</span>
      {#if option.count !== undefined}
        <span class="text-xs tabular-nums text-muted-foreground">{option.count}</span>
      {/if}
    </button>
  {/each}
</div>
