<script lang="ts">
  import { app } from '#lib/state/app.svelte.js';
  import { i18n, t } from '#lib/i18n/index.svelte.js';
  import { addDays, startOfWeek } from '#lib/domain/algorithms/week.js';
  import type { DayOutcome } from '#lib/domain/algorithms/streak.js';

  let { size = 120 }: { size?: number } = $props();

  const R = 20;
  const W = Math.sqrt(3) * R;
  // Pointy-top hexes in a 2-3-2 honeycomb: Mon Tue / Wed Thu Fri / Sat Sun.
  const X = W / 2 + 1;
  const Y = R + 1;
  const centers: [number, number][] = [
    [X + W / 2, Y],
    [X + 1.5 * W, Y],
    [X, Y + 1.5 * R],
    [X + W, Y + 1.5 * R],
    [X + 2 * W, Y + 1.5 * R],
    [X + W / 2, Y + 3 * R],
    [X + 1.5 * W, Y + 3 * R]
  ];
  const width = 3 * W + 2;
  const height = 5 * R + 2;

  function hex(cx: number, cy: number): string {
    const r = R - 1.5;
    return Array.from({ length: 6 }, (_, k) => {
      const angle = (Math.PI / 180) * (60 * k - 90);
      return `${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`;
    }).join(' ');
  }

  let days = $derived.by(() => {
    const start = startOfWeek(app.today);
    const outcomes = new Map(app.dayResults(1).map((day) => [day.date, day.outcome]));
    return centers.map((center, index) => {
      const date = addDays(start, index);
      return {
        date,
        center,
        outcome: (outcomes.get(date) ?? 'future') as DayOutcome | 'future',
        isToday: date === app.today
      };
    });
  });

  let met = $derived(days.filter((day) => day.outcome === 'met').length);

  const fill: Record<DayOutcome | 'future', string> = {
    met: 'fill-shell',
    pending: 'fill-card',
    missed: 'fill-muted',
    skip: 'fill-muted',
    rest: 'fill-primary/20',
    frozen: 'fill-sky-500/30',
    future: 'fill-transparent'
  };
</script>

<svg
  viewBox="0 0 {width.toFixed(1)} {height.toFixed(1)}"
  style:width={`${size}px`}
  class="shrink-0"
  role="img"
  aria-label={t('weekShell.label', { n: met })}
>
  {#each days as day (day.date)}
    <polygon
      points={hex(day.center[0], day.center[1])}
      class="{fill[day.outcome]} {day.isToday
        ? 'stroke-primary'
        : day.outcome === 'future'
          ? 'stroke-border'
          : 'stroke-transparent'}"
      stroke-width={day.isToday ? 3 : 1.5}
      stroke-dasharray={day.outcome === 'future' ? '3 3' : undefined}
    >
      <title>
        {i18n.date(day.date, { weekday: 'long' })}: {t(`streak.outcome.${day.outcome}`)}
      </title>
    </polygon>
  {/each}
</svg>
