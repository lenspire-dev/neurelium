<script lang="ts" module>
  import type { Component } from 'svelte';

  export interface MenuAction {
    readonly label: string;
    readonly icon: Component<{ class?: string }>;
    readonly onSelect: () => void;
    readonly destructive?: boolean;
  }
</script>

<script lang="ts">
  import { DropdownMenu } from 'bits-ui';
  import { Ellipsis } from '@lucide/svelte';
  import { cn } from '#lib/utils.js';

  let { label, actions }: { label: string; actions: readonly MenuAction[] } = $props();
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger
    class="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted"
    aria-label={label}
  >
    <Ellipsis class="size-5" />
  </DropdownMenu.Trigger>
  <DropdownMenu.Portal>
    <DropdownMenu.Content align="end" sideOffset={4} class="z-50 min-w-48 surface p-1.5 shadow-xl outline-none">
      {#each actions as action (action.label)}
        <DropdownMenu.Item
          class={cn(
            'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-3 text-sm font-medium outline-none data-highlighted:bg-muted',
            action.destructive && 'text-destructive'
          )}
          onSelect={action.onSelect}
        >
          <action.icon class="size-4" />
          {action.label}
        </DropdownMenu.Item>
      {/each}
    </DropdownMenu.Content>
  </DropdownMenu.Portal>
</DropdownMenu.Root>
