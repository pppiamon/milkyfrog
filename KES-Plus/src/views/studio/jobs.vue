<template>
  <StudioPage />
</template>

<script setup>
import StudioPage from "../../components/StudioPage.vue";
</script>

<script>
import { defineRouteMeta } from "@kesplus/kesplus";
defineRouteMeta({
  name: "studio_jobs",
  title: "创作任务",
  studioTab: "jobs",
  "keep-alive": false,
  icon: "Edit",
  rank: 3,
});
</script>
