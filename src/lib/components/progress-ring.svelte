<script lang="ts">
  let {
    value,
    size = 64,
    label
  }: { value: number; size?: number; label: string } = $props();

  const stroke = 7;
  let radius = $derived(size / 2 - stroke / 2);
  let circumference = $derived(2 * Math.PI * radius);
  let clamped = $derived(Math.max(0, Math.min(100, value)));
</script>

<div class="relative shrink-0" style:width={`${size}px`} style:height={`${size}px`} role="img" aria-label={label}>
  <svg viewBox="0 0 {size} {size}" class="size-full -rotate-90">
    <circle cx={size / 2} cy={size / 2} r={radius} class="fill-none stroke-muted" stroke-width={stroke} />
    <circle
      cx={size / 2}
      cy={size / 2}
      r={radius}
      class="fill-none stroke-primary transition-[stroke-dashoffset] duration-500"
      stroke-width={stroke}
      stroke-linecap="round"
      stroke-dasharray={circumference}
      stroke-dashoffset={circumference * (1 - clamped / 100)}
    />
  </svg>
  <span class="absolute inset-0 grid place-items-center text-sm font-semibold tabular-nums">{Math.round(clamped)}%</span>
</div>
