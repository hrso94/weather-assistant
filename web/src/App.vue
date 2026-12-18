<script setup lang="ts">
import { ref } from "vue";
import { ApiError, geocode, getRecommendations } from "./api";
import AdvicePanel from "./components/AdvicePanel.vue";
import LocationPicker from "./components/LocationPicker.vue";
import SearchForm from "./components/SearchForm.vue";
import WeatherPanel from "./components/WeatherPanel.vue";
import type { Location, RecommendationResponse, SearchInput } from "./types";

const loading = ref("");
const error = ref("");
const candidates = ref<Location[]>([]);
const result = ref<RecommendationResponse | null>(null);
let search: SearchInput | null = null;

async function onSearch(input: SearchInput) {
  search = input;
  error.value = "";
  candidates.value = [];
  result.value = null;
  await run("Finding the city…", async () => {
    const { locations } = await geocode(input.city);
    const [only] = locations;
    // One match: go straight on. Several: let the user choose instead of guessing.
    if (only && locations.length === 1) await loadRecommendations(only);
    else candidates.value = locations;
  });
}

async function loadRecommendations(location: Location) {
  if (!search) return;
  const { date, profile } = search;
  candidates.value = [];
  await run("Getting the forecast and asking the AI…", async () => {
    result.value = await getRecommendations(location, date, profile);
  });
}

async function run(message: string, task: () => Promise<void>) {
  loading.value = message;
  try {
    await task();
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : "Something went wrong. Please try again.";
  } finally {
    loading.value = "";
  }
}
</script>

<template>
  <main class="container">
    <header class="hero">
      <h1>⛅ Weather Assistant</h1>
      <p class="muted">Choose a city and a day. You get the forecast and AI advice on what to wear and what to do.</p>
    </header>

    <SearchForm :busy="loading !== ''" @search="onSearch" />

    <p v-if="loading" class="status" role="status"><span class="spinner" aria-hidden="true" />{{ loading }}</p>
    <p v-else-if="error" class="alert" role="alert">{{ error }}</p>

    <LocationPicker v-if="candidates.length > 1" :locations="candidates" @pick="loadRecommendations" />

    <template v-if="result">
      <WeatherPanel :location="result.location" :weather="result.weather" />
      <AdvicePanel :advice="result.advice" />
    </template>

    <footer class="footer muted">
      Weather data: OpenWeatherMap 5 day / 3 hour forecast. Recommendations: an LLM on Groq, written from those
      numbers. The numbers themselves never come from the AI.
    </footer>
  </main>
</template>
