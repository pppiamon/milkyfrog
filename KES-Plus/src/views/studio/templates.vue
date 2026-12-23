<template>
  <StudioPage />
</template>

<script setup>
import StudioPage from "../../components/StudioPage.vue";
</script>

<script>
import { defineRouteMeta } from "@kesplus/kesplus";
defineRouteMeta({
  name: "studio_templates",
  title: "模板版本",
  studioTab: "templates",
  "keep-alive": false,
  icon: "Collection",
  rank: 2,
});
</script>
