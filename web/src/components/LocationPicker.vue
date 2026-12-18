<script setup lang="ts">
import type { Location } from "../types";

defineProps<{ locations: Location[] }>();
const emit = defineEmits<{ pick: [location: Location] }>();

const label = (l: Location) => [l.name, l.state, l.country].filter(Boolean).join(", ");
</script>

<template>
  <section class="card">
    <h2>Which one did you mean?</h2>
    <p class="muted">Several places share that name.</p>
    <ul class="candidates">
      <li v-for="location in locations" :key="`${location.lat},${location.lon}`">
        <button type="button" class="secondary" @click="emit('pick', location)">{{ label(location) }}</button>
      </li>
    </ul>
  </section>
</template>
