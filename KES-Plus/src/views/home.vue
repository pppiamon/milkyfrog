<template>
  <main class="mf-page" v-loading="loading">
    <header class="mf-heading">
      <div class="mf-home-heading">
        <h1>奶蛙工作台</h1>
        <span class="mf-role">{{ roleLabel }}</span>
      </div>
      <el-button @click="load" :disabled="loading">刷新工作台</el-button>
    </header>
    <el-alert v-if="error" class="mf-error" :title="error" type="error" show-icon :closable="false" />

    <section class="mf-home-hero" aria-label="工作台操作">
      <div class="mf-actions">
        <el-button
          v-for="(action, index) in actions"
          :key="action.title"
          :type="index === 0 ? 'primary' : 'default'"
          size="large"
          @click="go(action)"
        >{{ action.title }}</el-button>
      </div>
      <img :src="smileFrog" alt="" />
    </section>

    <section class="mf-stat-grid" aria-label="数据概览">
      <button
        v-for="metric in metrics"
        :key="metric.title"
        class="mf-stat mf-home-metric"
        type="button"
        @click="go(metric)"
      >
        <span>{{ metric.title }}</span>
        <strong>{{ metric.count ?? '—' }}</strong>
      </button>
    </section>

    <section class="mf-home-columns">
      <div class="mf-panel" v-if="canCreate">
        <div class="mf-panel-head">
          <h2>最近的个人任务</h2>
          <el-button link type="primary" @click="open('jobs', { scope: 'mine' })">我的任务 →</el-button>
        </div>
        <el-table :data="recentJobs" class="mf-table" empty-text="暂无个人任务" style="width: 100%">
          <el-table-column label="任务名称" min-width="140" show-overflow-tooltip>
            <template #default="{ row }">
              <button class="mf-row-link" type="button" @click="open('jobs', { job: row.id, scope: 'mine' })">
                {{ row.title }}
              </button>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="94">
            <template #default="{ row }">
              <el-tag :type="statusType(row.status)" effect="light">{{ statusLabels[row.status] || row.status }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="创建时间" width="135">
            <template #default="{ row }">{{ formatTime(row.created_at) }}</template>
          </el-table-column>
          <template #empty>
            <el-button type="primary" plain @click="open('jobs', { action: 'create' })">创建第一件作品</el-button>
          </template>
        </el-table>
      </div>
      <div class="mf-panel" v-else>
        <div class="mf-panel-head">
          <h2>最近入库的素材</h2>
          <el-button link type="primary" @click="open('assets')">全部素材 →</el-button>
        </div>
        <el-table :data="recentAssets" class="mf-table" empty-text="暂无素材" style="width: 100%">
          <el-table-column label="素材" min-width="150">
            <template #default="{ row }">
              <div class="mf-resource">
                <img loading="lazy" :src="imageUrl(row.image_path)" alt="" />
                <strong :title="row.name">{{ row.name }}</strong>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="使用次数" width="96" align="right">
            <template #default="{ row }">{{ row.use_count ?? 0 }}</template>
          </el-table-column>
          <el-table-column label="收藏次数" width="96" align="right">
            <template #default="{ row }">{{ row.favorite_count ?? 0 }}</template>
          </el-table-column>
        </el-table>
      </div>
      <div class="mf-panel">
        <div class="mf-panel-head"><h2>快捷入口</h2></div>
        <button
          v-for="item in shortcuts"
          :key="item.title"
          type="button"
          class="mf-quick-link"
          @click="go(item)"
        >
          <strong>{{ item.title }}</strong>
          <span v-if="item.count != null" class="mf-count">{{ item.count }}</span>
          <span aria-hidden="true">→</span>
        </button>
      </div>
    </section>

    <section v-for="gallery in galleries" :key="gallery.scope" class="mf-panel mf-home-works">
      <div class="mf-panel-head">
        <h2>{{ gallery.title }}</h2>
        <el-button link type="primary" @click="open('works', { scope: gallery.scope })">
          {{ gallery.scope === 'mine' ? '我的作品' : '全部示例' }} →
        </el-button>
      </div>
      <div class="mf-home-gallery" v-if="gallery.rows.length">
        <button
          v-for="work in gallery.rows"
          :key="work.id"
          type="button"
          @click="open('works', { work: work.id, scope: gallery.scope })"
        >
          <img loading="lazy" :src="imageUrl(work.image_path)" :alt="work.title" />
          <strong :title="work.title">{{ work.title }}</strong>
        </button>
      </div>
      <el-empty v-else description="暂无共享示例" :image-size="72" />
    </section>
  </main>
</template>

<script setup>
import { computed, ref, watch, onBeforeUnmount } from "vue";
import { useRouter } from "vue-router";
import smileFrog from "../images/milkyfrog-smile.webp?url";
import {
  studioApi, userRole, imageUrl, formatTime, statusLabels, statusType, errorText,
} from "../services/studio-api.mjs";

defineOptions({ name: "MilkyFrogHome" });
const router = useRouter();
const loading = ref(false);
const error = ref("");
const dashboard = ref({});
const jobs = ref([]);
const works = ref([]);
const assets = ref([]);
const canCreate = computed(() => ["creator", "admin"].includes(userRole.value));
const canMaintain = computed(() => ["maintainer", "admin"].includes(userRole.value));
const roleLabel = computed(() => ({
  creator: "二次创作者",
  maintainer: "素材维护者",
  admin: "应用管理员",
}[userRole.value] || "只读用户"));

const mine = { scope: "mine" };
const examples = { scope: "examples" };
const favorites = { favorites: "1" };
const actions = computed(() => {
  const list = [];
  if (canCreate.value) {
    list.push({ title: "开始创作", tab: "jobs", query: { action: "create" } });
    list.push({ title: "我的作品", tab: "works", query: mine });
  }
  if (canMaintain.value) {
    list.push({ title: "新增素材", tab: "assets", query: { action: "add" } });
    list.push({ title: "新增模板版本", tab: "templates", query: { action: "add" } });
  }
  if (canMaintain.value && !canCreate.value) list.push({ title: "创作预览", tab: "jobs", query: { action: "create" } });
  if (!list.length) list.push({ title: "浏览素材", tab: "assets" }, { title: "查看共享示例", tab: "works", query: examples });
  return list;
});

function isExample(row) {
  return [true, 1, "1", "true", "t"].includes(row.is_example);
}
function newest(rows, limit) {
  return [...rows].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, limit);
}
const ownJobs = computed(() => canCreate.value ? jobs.value.filter(row => !isExample(row)) : []);
const ownWorks = computed(() => canCreate.value ? works.value.filter(row => !isExample(row)) : []);
const sharedWorks = computed(() => works.value.filter(isExample));
const recentJobs = computed(() => newest(ownJobs.value, 5));
const recentAssets = computed(() => newest(assets.value, 4));
const galleries = computed(() => {
  const list = [];
  if (ownWorks.value.length) {
    list.push({ title: "最近的个人作品", scope: "mine", rows: newest(ownWorks.value, 4) });
  }
  list.push({ title: "共享示例", scope: "examples", rows: newest(sharedWorks.value, 4) });
  return list;
});
const metrics = computed(() => {
  const summary = dashboard.value;
  const list = [
    { title: "公共素材", tab: "assets", count: summary.assets_count ?? assets.value.length },
    { title: "模板版本", tab: "templates", count: summary.templates_count },
  ];
  if (canCreate.value) {
    list.push(
      { title: "我的任务", tab: "jobs", query: mine, count: summary.jobs_count ?? ownJobs.value.length },
      { title: "我的作品", tab: "works", query: mine, count: summary.works_count ?? ownWorks.value.length },
    );
  } else {
    list.push(
      { title: "共享示例", tab: "works", query: examples, count: summary.examples_count ?? sharedWorks.value.length },
      { title: "素材使用次数", tab: "stats", count: assets.value.reduce((total, row) => total + Number(row.use_count || 0), 0) },
    );
  }
  return list;
});
const shortcuts = computed(() => {
  const list = [];
  if (canCreate.value) {
    list.push(
      { title: "收藏的素材", tab: "assets", query: favorites, count: dashboard.value.favorite_assets_count ?? 0 },
      { title: "收藏的模板", tab: "templates", query: favorites, count: dashboard.value.favorite_templates_count ?? 0 },
    );
  } else {
    list.push(
      { title: canMaintain.value ? "管理素材" : "素材分类", tab: "assets" },
      { title: canMaintain.value ? "管理模板" : "浏览模板", tab: "templates" },
    );
  }
  list.push(
    { title: "番剧名场面", tab: "assets", query: { collection: "anime" } },
    { title: "资源统计", tab: "stats" },
  );
  return list;
});
function open(tab, query = {}) {
  router.push({ path: "/studio/" + tab, query });
}
function go(item) {
  open(item.tab, item.query);
}
let revision = 0;
async function load() {
  const request = ++revision;
  loading.value = true;
  error.value = "";
  try {
    const [summary, taskRows, workRows, assetRows] = await Promise.all([
      studioApi.dashboard(),
      canCreate.value ? studioApi.jobs() : [],
      studioApi.works(),
      canCreate.value ? [] : studioApi.assets(),
    ]);
    if (request !== revision) return;
    dashboard.value = Array.isArray(summary) ? summary[0] || {} : summary || {};
    jobs.value = taskRows;
    works.value = workRows;
    assets.value = assetRows;
  } catch (cause) {
    if (request === revision) error.value = errorText(cause);
  } finally {
    if (request === revision) loading.value = false;
  }
}
watch(userRole, () => {
  dashboard.value = {};
  jobs.value = [];
  works.value = [];
  assets.value = [];
  load();
}, { immediate: true });
onBeforeUnmount(() => { ++revision; });
</script>

<script>
import { defineRouteMeta } from "@kesplus/kesplus";
defineRouteMeta({
  name: "home",
  title: "工作台",
  "keep-alive": false,
  icon: "House",
  isAffix: true,
});
</script>

<style scoped>
.mf-home-heading, .mf-home-hero, .mf-quick-link, .mf-resource {
  display: flex;
  align-items: center;
  gap: 12px;
}
.mf-role, .mf-count {
  border-radius: 20px;
  background: #e5f1e8;
  color: #285d42;
  padding: 4px 11px;
  font-size: 13px;
  font-weight: 600;
}
.mf-home-hero {
  justify-content: space-between;
  background: linear-gradient(110deg, #edf6e9 35%, #dcecdf);
  overflow: hidden;
  padding: 0 34px;
  border: 1px solid #dce8d4;
  border-radius: 17px;
  margin-bottom: 22px;
}
.mf-home-hero .mf-actions { padding: 22px 0; gap: 12px; }
.mf-home-hero img {
  width: 160px;
  height: 150px;
  object-fit: contain;
  align-self: flex-end;
}
.mf-home-metric, .mf-quick-link, .mf-home-gallery button, .mf-row-link {
  font: inherit;
  color: var(--mf-ink);
  cursor: pointer;
  text-align: left;
}
.mf-home-metric:hover { border-color: #8eb09d; }
.mf-home-metric span { color: #536d5d; font-size: 14px; }
.mf-home-columns {
  display: grid;
  grid-template-columns: minmax(0, 1.75fr) minmax(250px, 1fr);
  gap: 22px;
}
.mf-home-columns > .mf-panel { min-width: 0; }
.mf-quick-link, .mf-home-gallery button, .mf-row-link {
  padding: 0;
  border: 0;
  background: transparent;
}
.mf-quick-link {
  width: 100%;
  padding: 15px 0;
  font-size: 14px;
  border-bottom: 1px solid #edf0e8;
}
.mf-quick-link:last-child { border-bottom: 0; }
.mf-quick-link strong { flex: 1; }
.mf-quick-link:hover, .mf-row-link:hover, .mf-home-gallery button:hover {
  color: var(--mf-green);
}
.mf-resource img {
  width: 42px;
  height: 42px;
  border-radius: 6px;
  background: #f4f6f1;
  object-fit: contain;
}
.mf-resource strong, .mf-row-link, .mf-home-gallery strong {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}
.mf-row-link { font-weight: 600; }
.mf-home-works { margin-top: 22px; }
.mf-home-gallery {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 18px;
}
.mf-home-gallery button { min-width: 0; }
.mf-home-gallery img {
  width: 100%;
  height: 155px;
  object-fit: contain;
  background: #f4f6f1;
  border-radius: 10px;
}
.mf-home-gallery strong { margin-top: 10px; font-size: 14px; }
@media (max-width: 1000px) {
  .mf-home-columns { grid-template-columns: 1fr; }
}
@media (max-width: 700px) {
  .mf-home-hero { padding: 0 16px; }
  .mf-home-hero img { width: 95px; height: 115px; }
  .mf-home-gallery { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 450px) {
  .mf-home-hero img { display: none; }
}
</style>
