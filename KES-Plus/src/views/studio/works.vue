<template>
  <StudioPage />
</template>

<script setup>
import StudioPage from "../../components/StudioPage.vue";
</script>

<script>
import { defineRouteMeta } from "@kesplus/kesplus";
defineRouteMeta({
  name: "studio_works",
  title: "作品档案",
  studioTab: "works",
  "keep-alive": false,
  icon: "FolderOpened",
  rank: 4,
});
</script>
