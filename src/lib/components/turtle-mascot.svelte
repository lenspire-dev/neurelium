<script lang="ts">
  import { cn } from '#lib/utils.js';

  let {
    mood = 'happy',
    class: className
  }: { mood?: 'happy' | 'calm' | 'cheer'; class?: string } = $props();
</script>

<svg viewBox="0 0 96 84" class={cn('shrink-0', className)} aria-hidden="true">
  <ellipse cx="54" cy="76" rx="30" ry="4" class="fill-foreground/10" />
  <ellipse cx="32" cy="70" rx="8" ry="5" class="fill-[#a6d27d]" />
  <ellipse cx="72" cy="70" rx="8" ry="5" class="fill-[#a6d27d]" />
  <path d="M24 60 C24 32 84 32 84 60 Z" class="fill-[#4f8a2b]" />
  <path d="M32 58 C33 40 75 40 76 58 Z" class="fill-[#7bb247]" />
  <path d="M54 41 L54 58 M42 46 L48 58 M66 46 L60 58" class="stroke-[#4f8a2b]" stroke-width="2" fill="none" stroke-linecap="round" />
  <rect x="22" y="56" width="64" height="8" rx="4" class="fill-[#e9c98f]" />
  <circle cx="22" cy="36" r="16" class="fill-[#a6d27d]" />
  {#if mood === 'cheer'}
    <path d="M14 32 Q17 28 20 32 M24 32 Q27 28 30 32" class="stroke-[#173404]" stroke-width="2.2" fill="none" stroke-linecap="round" />
  {:else}
    <circle cx="16" cy="33" r="2.6" class="fill-[#173404]" />
    <circle cx="27" cy="33" r="2.6" class="fill-[#173404]" />
  {/if}
  <circle cx="12" cy="39" r="2.4" class="fill-[#f3a8a0]" opacity="0.7" />
  <circle cx="31" cy="39" r="2.4" class="fill-[#f3a8a0]" opacity="0.7" />
  {#if mood === 'calm'}
    <path d="M18 42 L25 42" class="stroke-[#173404]" stroke-width="1.8" stroke-linecap="round" />
  {:else}
    <path d="M17 41 Q21.5 45 26 41" class="stroke-[#173404]" stroke-width="1.8" fill="none" stroke-linecap="round" />
  {/if}
</svg>
