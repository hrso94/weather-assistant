<script setup lang="ts">
import { reactive } from "vue";
import type { ProfileTag, SearchInput } from "../types";

defineProps<{ busy: boolean }>();
const emit = defineEmits<{ search: [input: SearchInput] }>();

const MAX_DAYS_AHEAD = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

// The picker limits dates in the browser's time zone; the server checks again
// against the city's own date, which can differ by a day.
const today = localIsoDate(new Date());
const maxDate = localIsoDate(new Date(Date.now() + MAX_DAYS_AHEAD * DAY_MS));

const PROFILE_OPTIONS: { tag: ProfileTag; label: string }[] = [
  { tag: "cold-sensitive", label: "🧣 I get cold easily" },
  { tag: "running", label: "🏃 Running" },
  { tag: "cycling", label: "🚲 Cycling" },
  { tag: "kids", label: "🧒 With kids" },
  { tag: "dog", label: "🐕 Walking a dog" },
];

const form = reactive({ city: "", date: today, tags: [] as ProfileTag[], note: "" });

function submit() {
  emit("search", {
    city: form.city.trim(),
    date: form.date,
    profile: { tags: [...form.tags], note: form.note.trim() },
  });
}

/** "YYYY-MM-DD" in the browser's time zone (toISOString would give the UTC date). */
function localIsoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
</script>

<template>
  <form class="card search" @submit.prevent="submit">
    <div class="row">
      <label class="field grow">
        <span class="label">City</span>
        <input
          v-model="form.city"
          type="text"
          placeholder="e.g. Zagreb or Paris, FR"
          maxlength="100"
          autocomplete="off"
          required
        />
      </label>
      <label class="field">
        <span class="label">Date</span>
        <input v-model="form.date" type="date" :min="today" :max="maxDate" required />
      </label>
    </div>

    <fieldset class="field">
      <legend class="label">About you <span class="muted">(optional)</span></legend>
      <div class="chips">
        <label v-for="option in PROFILE_OPTIONS" :key="option.tag" class="chip">
          <input v-model="form.tags" type="checkbox" :value="option.tag" />
          <span>{{ option.label }}</span>
        </label>
      </div>
    </fieldset>

    <label class="field">
      <span class="label">Plans <span class="muted">(optional)</span></span>
      <input v-model="form.note" type="text" maxlength="200" placeholder="e.g. picnic in the park at 3 pm" />
    </label>

    <button type="submit" class="primary" :disabled="busy">Get recommendations</button>
  </form>
</template>
