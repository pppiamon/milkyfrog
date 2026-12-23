<template>
  <StudioPage />
</template>

<script setup>
import StudioPage from "../../components/StudioPage.vue";
</script>

<script>
import { defineRouteMeta } from "@kesplus/kesplus";
defineRouteMeta({
  name: "studio_assets",
  title: "素材分类",
  studioTab: "assets",
  "keep-alive": false,
  icon: "Picture",
  rank: 1,
});
</script>
