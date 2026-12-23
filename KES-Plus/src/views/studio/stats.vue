<template>
  <StudioPage />
</template>

<script setup>
import StudioPage from "../../components/StudioPage.vue";
</script>

<script>
import { defineRouteMeta } from "@kesplus/kesplus";
defineRouteMeta({
  name: "studio_stats",
  title: "资源统计",
  studioTab: "stats",
  "keep-alive": false,
  icon: "DataAnalysis",
  rank: 5,
});
</script>
