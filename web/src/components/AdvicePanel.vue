<script setup lang="ts">
import { computed } from "vue";
import type { Advice } from "../types";

const props = defineProps<{ advice: Advice }>();

const groups = computed(() => {
  if (props.advice.status !== "ok") return [];
  const { warnings, clothing, activities } = props.advice.recommendations;
  return [
    { title: "⚠️ Watch out", items: warnings, warning: true },
    { title: "👕 What to wear", items: clothing, warning: false },
    { title: "🗓️ What to do", items: activities, warning: false },
  ].filter((g) => g.items.length > 0);
});
</script>

<template>
  <section class="card advice">
    <div class="advice-head">
      <h2>AI recommendations</h2>
      <span v-if="advice.status === 'ok'" class="badge" title="Groq model">{{ advice.model }}</span>
    </div>

    <template v-if="advice.status === 'ok'">
      <p class="summary">{{ advice.recommendations.summary }}</p>
      <div v-for="group in groups" :key="group.title" class="group" :class="{ warning: group.warning }">
        <h3>{{ group.title }}</h3>
        <ul class="recs">
          <li v-for="(item, index) in group.items" :key="index">
            <strong>{{ item.title }}</strong>
            <span class="muted">{{ item.reason }}</span>
          </li>
        </ul>
      </div>
    </template>
    <p v-else class="note">{{ advice.message }}</p>
  </section>
</template>
