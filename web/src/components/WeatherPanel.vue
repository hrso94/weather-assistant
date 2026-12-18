<script setup lang="ts">
import { computed } from "vue";
import type { DaySummary, Location, PeriodName, WeatherStats } from "../types";

const props = defineProps<{ location: Location; weather: DaySummary }>();

const PERIODS: { key: PeriodName; label: string }[] = [
  { key: "morning", label: "Morning" },
  { key: "afternoon", label: "Afternoon" },
  { key: "evening", label: "Evening" },
];

const place = computed(() => [props.location.name, props.location.state, props.location.country].filter(Boolean).join(", "));
const longDate = computed(() =>
  new Date(`${props.weather.date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }),
);
const periods = computed(() => PERIODS.map((p) => ({ ...p, stats: props.weather.periods[p.key] })));

// Always the daytime variant: the worst condition of a day may come from a night slot.
const iconUrl = (icon: string) => `https://openweathermap.org/img/wn/${icon.slice(0, 2)}d@2x.png`;
const range = ({ minC, maxC }: { minC: number; maxC: number }) => (minC === maxC ? `${minC}°` : `${minC}° to ${maxC}°`);

function precipitation({ precipitation: p }: WeatherStats): string {
  const parts = [`${p.maxProbabilityPct}%`];
  if (p.rainMm > 0) parts.push(`${p.rainMm} mm rain`);
  if (p.snowMm > 0) parts.push(`${p.snowMm} mm snow`);
  return parts.join(" · ");
}

function wind({ wind: w }: WeatherStats): string {
  return w.maxGustKmh === null ? `${w.maxSpeedKmh} km/h` : `${w.maxSpeedKmh} km/h · gusts ${w.maxGustKmh}`;
}
</script>

<template>
  <section class="card">
    <div class="weather-head">
      <img :src="iconUrl(weather.condition.icon)" :alt="weather.condition.description" width="64" height="64" />
      <div>
        <h2>{{ place }}</h2>
        <p class="muted">
          {{ longDate }} · <span class="capitalize">{{ weather.condition.description }}</span>
        </p>
      </div>
    </div>

    <p v-if="weather.coverage.isPartial" class="note">
      For this day the forecast covers only {{ weather.coverage.fromLocalTime }} to
      {{ weather.coverage.toLocalTime }} (local time).
    </p>

    <dl class="stats">
      <div class="stat">
        <dt>Temperature</dt>
        <dd>{{ range(weather.temperature) }}</dd>
      </div>
      <div class="stat">
        <dt>Feels like</dt>
        <dd>{{ range(weather.feelsLike) }}</dd>
      </div>
      <div class="stat">
        <dt>Precipitation</dt>
        <dd>{{ precipitation(weather) }}</dd>
      </div>
      <div class="stat">
        <dt>Wind</dt>
        <dd>{{ wind(weather) }}</dd>
      </div>
    </dl>

    <div class="periods">
      <div v-for="period in periods" :key="period.key" class="period">
        <h3>{{ period.label }}</h3>
        <template v-if="period.stats">
          <img
            :src="iconUrl(period.stats.condition.icon)"
            :alt="period.stats.condition.description"
            width="48"
            height="48"
          />
          <p class="period-temp">{{ range(period.stats.temperature) }}</p>
          <p class="muted small">{{ precipitation(period.stats) }}</p>
        </template>
        <p v-else class="muted small">Not covered by the forecast</p>
      </div>
    </div>

    <p class="source muted small">Source: OpenWeatherMap. Times are local to {{ location.name }}.</p>
  </section>
</template>
