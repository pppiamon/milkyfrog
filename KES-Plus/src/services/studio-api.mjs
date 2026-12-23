import { computed } from "vue";
import { request, access } from "@kesplus/kesplus";
import smileFrog from "../images/milkyfrog-smile.webp?url";
import laughFrog from "../images/milkyfrog-laugh.webp?url";
import thinkFrog from "../images/milkyfrog-think.webp?url";
import officialFrog from "../images/milkyfrog-official.jpg?url";
import peaceFrog from "../images/milkyfrog-peace.webp?url";
import mintFrog from "../images/milkyfrog-mint.webp?url";
import materialSources from "../images/material-sources.json";
import wallpaperSources from "../images/wallpaper-sources.json";

export function unwrap(value) {
  let result = value;
  for (let i = 0; i < 4; i += 1) {
    if (!result || Array.isArray(result) || typeof result !== "object") break;
    if (Object.prototype.hasOwnProperty.call(result, "data"))
      result = result.data;
    else break;
  }
  return result;
}

export function rows(value) {
  const result = unwrap(value);
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.content)) return result.content;
  if (Array.isArray(result?.rows)) return result.rows;
  if (Array.isArray(result?.records)) return result.records;
  if (Array.isArray(result?.list)) return result.list;
  return [];
}

async function get(path, params) {
  return unwrap(
    await request.get(`/studio/${path}`, { params, appPrefix: true })
  );
}

async function post(path, data) {
  return unwrap(
    await request.post(`/studio/${path}`, data, { appPrefix: true })
  );
}

export const userRole = computed(() => {
  const canCreate = access.hasAccess("studio:create");
  const canMaintain = access.hasAccess("studio:maintain");
  if (canCreate && canMaintain) return "admin";
  return canCreate ? "creator" : canMaintain ? "maintainer" : "viewer";
});

export const studioApi = {
  dashboard: () => get("dashboard"),
  assets: async () => rows(await get("assets")),
  tags: async () => rows(await get("tags")),
  searchAssets: async (params) => rows(await get("asset-search", params)),
  searchJobs: async (params) => rows(await get("job-search", params)),
  deleteAsset: (data) => post("asset-delete", data),
  saveAsset: (data) => post("asset-save", data),
  templates: async () => rows(await get("templates")),
  saveTemplate: (data) => post("template-save", data),
  jobs: async () => rows(await get("jobs")),
  createJob: (data) => post("job-create", data),
  completeJob: (data) => post("job-complete", data),
  failJob: (data) => post("job-fail", data),
  works: async () => rows(await get("works")),
  lineage: async (id) => rows(await get("lineage", { work_id: id })),
  events: async (id) => rows(await get("events", { job_id: id })),
  favorites: async () => rows(await get("favorites")),
  setFavorite: (data) => post("favorite-set", data),
  templateStats: async () => rows(await get("template-stats")),
};

const sourceImageUrls = {smile: smileFrog, laugh: laughFrog, think: thinkFrog, official: officialFrog, peace: peaceFrog, mint: mintFrog};
export const sampleImages = [
  ...materialSources.map((item) => ({...item, url: sourceImageUrls[item.value.split(":")[1]]})),
  ...wallpaperSources.map((item) => ({...item, url: `${import.meta.env.BASE_URL}${item.file}`})),
];
const imageSourcesByValue = new Map(sampleImages.map((item) => [item.value, item]));
const legacyImageValues = {"demo:happy": "milkyfrog:smile", "demo:calm": "milkyfrog:think", "demo:wink": "milkyfrog:peace"};

export function imageSource(path) {
  return imageSourcesByValue.get(legacyImageValues[path] || path);
}

export function imageUrl(path) {
  if (!path) return smileFrog;
  const source = imageSource(path);
  if (source) return source.url;
  if (/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(path)) return path;
  return `${import.meta.env.BASE_URL}${path}`;
}

export function formatTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime()))
    return String(value).replace("T", " ").slice(0, 19);
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function parametersText(value) {
  if (value == null || value === "") return "{}";
  try {
    return JSON.stringify(
      typeof value === "string" ? JSON.parse(value) : value,
      null,
      2
    );
  } catch {
    return String(value);
  }
}

export const statusLabels = {
  pending: "待处理",
  queued: "待处理",
  running: "处理中",
  processing: "处理中",
  completed: "已完成",
  succeeded: "已完成",
  success: "已完成",
  failed: "失败",
};
export const statusType = (status) =>
  ["completed", "succeeded", "success"].includes(status)
    ? "success"
    : status === "failed"
      ? "danger"
      : "warning";
export const isFinished = (status) =>
  ["completed", "succeeded", "success", "failed"].includes(status);
export const errorText = (error) =>
  error?.response?.data?.message || error?.message || "操作未完成，请重试";
