import { ref } from "vue";
import catalog from "./public-catalog.cjs";

export const userRole = ref("creator");

const base = new URL(".", document.baseURI);
const stores = ["assets", "templates", "jobs", "works", "favorites"];
const facets = { expression: "expression", view: "view_angle", scene: "scene" };
const uid = () => crypto.randomUUID();
const byId = rows => new Map(rows.map(row => [row.id, row]));
const newest = (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id);
const byName = (a, b) => a.name.localeCompare(b.name, "zh-CN");
const count = (rows, status) => rows.filter(row => row.status === status).length;
const clean = value => String(value ?? "").trim();

const publicDir = new URL("KES-Plus/public/", base);
const initialAssets = byId(catalog.assets);
const labelKeys = new Map(catalog.tags.map(t => [t.category + ":" + t.name, t.id]));
const tagsForAsset = new Map();
for (const link of catalog.asset_tags) {
  if (!tagsForAsset.has(link.asset_id)) tagsForAsset.set(link.asset_id, new Set());
  tagsForAsset.get(link.asset_id).add(link.tag_id);
}
function materialPath(value) {
  const source = clean(value);
  const old = /(?:^|\/)(art|bg)_(\d+)\.(?:png|jpg)$/.exec(source);
  if (old) return initialAssets.get("mf26_" + old[1] + "_" + old[2])?.image_path || source;
  return source.replace(/^(?:\.?\/)?materials\//, "materials/");
}

export function imageUrl(path) {
  const source = materialPath(path);
  if (!source) return "";
  if (/^data:image\/(?:png|jpeg|webp|gif|avif);base64,/i.test(source)) return source;
  try {
    const url = new URL(source, source.startsWith("materials/") ? publicDir : base);
    if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch { return ""; }
  return "";
}

function seed() {
  return {
    assets: catalog.assets, templates: catalog.templates, jobs: catalog.jobs,
    works: catalog.works, favorites: []
  };
}

function migrate(rows, tx) {
  const byTemplate = new Map(catalog.templates.map(t => [t.name + "\n" + t.version, t.id]));
  const byWork = new Map(catalog.works.map(w => [w.title, w]));
  const templateIds = new Map(), workIds = new Map(), jobIds = new Map();
  for (const t of rows.templates) {
    if (!/^scene-\d+-v\d+$/.test(t.id)) continue;
    const next = byTemplate.get(t.name + "\n" + t.version);
    if (next) templateIds.set(t.id, next);
  }
  for (const w of rows.works) {
    if (!/^example-\d+$/.test(w.id)) continue;
    const next = byWork.get(w.title);
    if (next) {
      workIds.set(w.id, next.id);
      jobIds.set(w.job_id, next.job_id);
    }
  }
  const merged = { templates: templateIds, works: workIds, jobs: jobIds };
  for (const [name, originals] of Object.entries(seed())) {
    const store = tx.objectStore(name);
    for (const item of originals) store.put(item);
    for (const row of rows[name]) {
      if (merged[name]?.has(row.id)) {
        store.delete(row.id);
        continue;
      }
      if (row.image_path) row.image_path = materialPath(row.image_path);
      if (row.parameters?.backgroundImage) row.parameters.backgroundImage = materialPath(row.parameters.backgroundImage);
      if (templateIds.has(row.template_id)) row.template_id = templateIds.get(row.template_id);
      if (workIds.has(row.parent_work_id)) row.parent_work_id = workIds.get(row.parent_work_id);
      if (jobIds.has(row.job_id)) row.job_id = jobIds.get(row.job_id);
      const original = name === "assets" && initialAssets.get(row.id);
      if (original) {
        row.created_at = original.created_at;
        if (["name", "description", "expression", "view_angle", "scene", "image_path"].every(k => row[k] === original[k]))
          continue;
      }
      store.put(row);
    }
  }
}

let connection;
function openStore() {
  if (!connection) connection = new Promise((resolve, reject) => {
    const request = indexedDB.open("milkyfrog:" + base.pathname, 2);
    request.onupgradeneeded = event => {
      if (!event.oldVersion) {
        for (const [name, rows] of Object.entries(seed())) {
          const store = request.result.createObjectStore(name, { keyPath: "id" });
          rows.forEach(row => store.add(row));
        }
        return;
      }
      const tx = request.transaction, previous = {};
      let remaining = stores.length;
      for (const name of stores) {
        const read = tx.objectStore(name).getAll();
        read.onsuccess = () => {
          previous[name] = read.result;
          if (!--remaining) migrate(previous, tx);
        };
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); connection = null; };
      resolve(db);
    };
    request.onblocked = () => reject(new Error("请关闭其他工作台标签页后重试"));
    request.onerror = () => reject(new Error("无法使用本站存储，请检查浏览器设置"));
  }).catch(error => { connection = null; throw error; });
  return connection;
}

async function transaction(names, callback, write = false) {
  const db = await openStore();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, write ? "readwrite" : "readonly");
    const tables = {};
    let remaining = names.length;
    let result, failure;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failure || (tx.error?.name === "QuotaExceededError"
      ? new Error("浏览器存储空间不足，无法保存本次修改")
      : tx.error || new Error("本次操作未保存，请重试")));
    for (const name of names) {
      const request = tx.objectStore(name).getAll();
      request.onsuccess = () => {
        tables[name] = request.result;
        if (--remaining) return;
        try {
          result = callback(tables, name => tx.objectStore(name));
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
    }
  });
}

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function statsFor(items, kind, jobs, favorites, creator) {
  const key = kind + "_id";
  const marked = new Set(favorites.map(f => f[key]));
  const grouped = new Map();
  for (const job of jobs) {
    if (!grouped.has(job[key])) grouped.set(job[key], []);
    grouped.get(job[key]).push(job);
  }
  return items.map(row => {
    const history = grouped.get(row.id) || [];
    const ok = count(history, "succeeded");
    const failed = count(history, "failed");
    const done = ok + failed;
    const seconds = history.reduce((sum, j) =>
      sum + (j.finished_at ? (Date.parse(j.finished_at) - Date.parse(j.started_at)) / 1000 : 0), 0);
    return {
      ...row, use_count: history.length, total_jobs: history.length, job_count: history.length,
      reuse_count: Math.max(0, history.length - 1), success_count: ok, succeeded_jobs: ok,
      failed_count: failed, failed_jobs: failed, pending_jobs: history.length - done,
      success_rate: done ? Math.round(10000 * ok / done) / 100 : null,
      avg_seconds: done ? seconds / done : null, favorite_count: Number(marked.has(row.id)),
      is_favorite: creator && marked.has(row.id)
    };
  });
}

function view(tables, creator) {
  const { favorites } = tables;
  const own = tables.jobs.filter(row => !row.is_example);
  const assets = statsFor(tables.assets, "asset", own, favorites, creator).sort(newest);
  const templates = statsFor(tables.templates, "template", own, favorites, creator)
    .sort((a, b) => byName(a, b) || b.version - a.version);
  const assetById = byId(assets);
  const templateById = byId(templates);
  const jobs = tables.jobs.filter(j => creator || j.is_example).map(j => {
    const t = templateById.get(j.template_id);
    return { ...j, asset_name: assetById.get(j.asset_id)?.name, template_name: t?.name,
      template_version: t?.version, style: t?.style };
  }).sort(newest);
  const jobById = byId(jobs);
  const works = tables.works.filter(w => jobById.has(w.job_id)).map(w => ({
    ...jobById.get(w.job_id), ...w
  })).sort(newest);
  const tags = [...catalog.tags];
  for (const [category, field] of Object.entries(facets)) {
    for (const name of new Set(assets.map(a => a[field]).filter(Boolean))) {
      const key = category + ":" + name;
      if (!labelKeys.has(key)) tags.push({ id: key, category, name });
    }
  }
  tags.sort(byName);
  const mine = creator ? own : [];
  const stars = creator ? favorites.sort(newest) : [];
  const dashboard = {
    assets_count: assets.length, templates_count: templates.length, jobs_count: mine.length,
    works_count: works.filter(w => !w.is_example).length, examples_count: works.filter(w => w.is_example).length,
    pending_count: count(mine, "pending"), success_count: count(mine, "succeeded"), failed_count: count(mine, "failed"),
    favorite_assets_count: stars.filter(f => f.asset_id).length,
    favorite_templates_count: stars.filter(f => f.template_id).length
  };
  return { assets, tags, templates, jobs, works, favorites: stars, dashboard };
}

let pending;
function read(select) {
  const creator = userRole.value === "creator";
  if (!pending || pending.creator !== creator) {
    const result = transaction(stores, tables => view(tables, creator));
    pending = { result, creator };
    const clear = () => { if (pending?.result === result) pending = null; };
    result.then(clear, clear);
  }
  return pending.result.then(select);
}

function change(role, names, data, action) {
  pending = null;
  const snapshot = JSON.parse(JSON.stringify(data));
  return transaction(names, (tables, store) => {
    check(role === userRole.value, "当前角色无法进行此操作");
    const id = action(tables, store, snapshot, new Date().toISOString());
    return { id };
  }, true);
}

function query(input) {
  const keyword = clean(input.keyword).toLowerCase();
  const start = input.date_from ? Date.parse(input.date_from + "T00:00:00+08:00") : -Infinity;
  const end = input.date_to ? Date.parse(input.date_to + "T00:00:00+08:00") + 86400000 : Infinity;
  check(start < end, "请检查起止日期");
  return (row, text) => {
    const time = Date.parse(row.created_at);
    return time >= start && time < end && text.toLowerCase().includes(keyword);
  };
}

function searchAssets(params = {}) {
  return read(({ assets, tags }) => {
    const match = query(params);
    let ids = params.tag_ids || [];
    if (typeof ids === "string") ids = JSON.parse(ids);
    check(Array.isArray(ids), "请选择有效标签");
    const selected = new Set(ids);
    if (params.tag_id) selected.add(params.tag_id);
    const groups = new Map();
    for (const tag of tags) {
      if (!selected.has(tag.id)) continue;
      if (!groups.has(tag.category)) groups.set(tag.category, []);
      groups.get(tag.category).push(tag);
      selected.delete(tag.id);
    }
    if (selected.size) return [];
    return assets.filter(row => match(row, [row.name, row.description, row.expression, row.view_angle, row.scene].join(" "))
      && [...groups].every(([category, options]) => {
        const key = facets[category];
        const initial = initialAssets.get(row.id);
        return options.some(tag => (key && row[key] === tag.name) ||
          ((!key || row[key] === initial?.[key]) && tagsForAsset.get(row.id)?.has(tag.id)));
      }));
  });
}

function searchJobs(params = {}) {
  return read(({ jobs }) => {
    const match = query(params);
    return jobs.filter(j => (!params.status || j.status === params.status)
      && (!params.template_id || j.template_id === params.template_id)
      && match(j, [j.title, j.asset_name, j.template_name].join(" ")));
  });
}

function lineage(id) {
  return read(({ works }) => {
    const records = byId(works);
    const chain = [];
    let node = records.get(id);
    while (node) {
      records.delete(node.id);
      chain.push({ ...node, depth: chain.length });
      node = records.get(node.parent_work_id);
    }
    return chain.reverse();
  });
}

function events(id) {
  return read(({ jobs }) => {
    const task = jobs.find(j => j.id === id);
    if (!task) return [];
    const rows = [{ id: id + "-start", job_id: id, created_at: task.created_at,
      event_type: "pending", message: "任务已建立，模板参数已保存" }];
    if (task.finished_at) rows.push({ id: id + "-end", job_id: id, created_at: task.finished_at,
      event_type: task.status, message: task.note || (task.status === "failed" ? "转换失败" : "作品已生成") });
    return rows;
  });
}

function saveAsset(data) {
  return change("maintainer", ["assets"], data, ({ assets }, store, d, now) => {
    const old = assets.find(a => a.id === d.id);
    check(!d.id || old, "素材不存在，请刷新");
    const item = {
      id: old?.id || uid(), created_at: old?.created_at || now,
      name: clean(d.name), description: clean(d.description), image_path: clean(d.image_path),
      expression: clean(d.expression), view_angle: clean(d.view_angle), scene: clean(d.scene)
    };
    check(item.name && [...item.name].length <= 120 && imageUrl(item.image_path), "请填写有效的素材名称与图片");
    for (const field of Object.values(facets)) {
      check(item[field] && [...item[field]].length <= 40, "请填写表情、视角和场景，每项限 40 个字符");
    }
    store("assets").put(item);
    return item.id;
  });
}

function deleteAsset(data) {
  return change("maintainer", ["assets", "jobs", "favorites", "templates"], data, (t, store, { id }) => {
    check(t.assets.some(a => a.id === id), "该素材已删除");
    check(!t.jobs.some(j => j.asset_id === id || j.parameters?.backgroundAssetId === id), "已有任务引用该素材");
    check(!t.templates.some(r => [r.parameters?.previewAssetId, r.parameters?.backgroundAssetId].includes(id)),
      "已有模板引用该素材");
    store("assets").delete(id);
    for (const f of t.favorites) if (f.asset_id === id) store("favorites").delete(f.id);
    return id;
  });
}

function saveTemplate(data) {
  return change("maintainer", ["templates"], data, ({ templates }, store, d, now) => {
    const name = clean(d.name);
    const style = clean(d.style);
    const version = Number(d.version);
    check(name && [...name].length <= 120 && [...style].length <= 60, "请检查模板名称和风格");
    check(Number.isSafeInteger(version) && version > 0, "请输入有效版本号");
    check(!templates.some(t => t.name === name && t.version === version), "同名模板已有这个版本，请更改版本号");
    const id = uid();
    store("templates").add({ id, name, style, version, parameters: d.parameters || {}, created_at: now });
    return id;
  });
}

function setFavorite(data) {
  return change("creator", ["assets", "templates", "favorites"], data, (t, store, d, now) => {
    const { kind, target_id, active } = d;
    check(["asset", "template"].includes(kind) && typeof active === "boolean", "请选择有效的收藏类型");
    check(t[kind + "s"].some(item => item.id === target_id), "收藏对象不存在");
    const field = kind + "_id";
    const old = t.favorites.find(f => f[field] === target_id);
    if (active && !old) store("favorites").add({ id: uid(), [field]: target_id, created_at: now });
    if (!active && old) store("favorites").delete(old.id);
    return target_id;
  });
}

function createJob(data) {
  return change("creator", ["assets", "templates", "jobs", "works"], data, (t, store, d, now) => {
    const title = clean(d.title);
    const template = t.templates.find(r => r.id === d.template_id);
    check(title && [...title].length <= 160, "请检查任务名称");
    check(template && t.assets.some(a => a.id === d.asset_id), "请选择有效的素材和模板");
    check(!d.parent_work_id || t.works.some(w => w.id === d.parent_work_id), "父作品不存在");
    const id = uid();
    store("jobs").add({
      id, title, asset_id: d.asset_id, template_id: template.id, parent_work_id: d.parent_work_id || null,
      parameters: { ...template.parameters, ...d.parameters }, is_example: false, status: "pending",
      created_at: now, started_at: now, finished_at: null
    });
    return id;
  });
}

function finish(data, status) {
  return change("creator", ["jobs", "works", "assets"], data, (t, store, d, now) => {
    const job = t.jobs.find(j => !j.is_example && j.id === d.job_id);
    check(job, "请选择自己的创作任务");
    check(job.status === "pending", "任务已经结束，不能重复处理");
    const note = clean(d.note);
    if (status === "failed") check(note, "请填写失败原因");
    store("jobs").put({ ...job, status, note, finished_at: now });
    if (status === "failed") return job.id;
    const image_path = clean(d.output_path) || t.assets.find(a => a.id === job.asset_id)?.image_path;
    check(imageUrl(image_path), "请填写有效的成品图片地址");
    const id = uid();
    store("works").add({ id, job_id: job.id, parent_work_id: job.parent_work_id,
      title: job.title, image_path, created_at: now });
    return id;
  });
}

export const studioApi = {
  dashboard: () => read(t => t.dashboard),
  assets: () => read(t => t.assets),
  tags: () => read(t => t.tags),
  templates: () => read(t => t.templates),
  templateStats: () => read(t => [...t.templates].sort((a, b) => byName(a, b) || a.version - b.version)),
  templateOptions: () => read(t => t.templates.map(r => ({ id: r.id, name: r.name + " · v" + r.version }))),
  jobs: () => read(t => t.jobs),
  works: () => read(t => t.works),
  favorites: () => read(t => t.favorites),
  completeJob: data => finish(data, "succeeded"),
  failJob: data => finish(data, "failed"),
  searchAssets, searchJobs, lineage, events, saveAsset, deleteAsset, saveTemplate, setFavorite, createJob
};

export function unwrap(value) {
  let result = value;
  for (let i = 0; i < 4 && result && !Array.isArray(result) && Object.hasOwn(result, "data"); i++) {
    result = result.data;
  }
  return result;
}

export function rows(value) {
  const r = unwrap(value);
  return [r, r?.content, r?.rows, r?.records, r?.list].find(Array.isArray) || [];
}

export function formatTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false
  }).format(date);
}

export function parametersText(value) {
  try { return JSON.stringify(typeof value === "string" ? JSON.parse(value) : value ?? {}, null, 2); }
  catch { return String(value); }
}

export const statusLabels = {
  pending: "待处理", queued: "待处理", running: "处理中", processing: "处理中",
  completed: "已完成", succeeded: "已完成", success: "已完成", failed: "失败"
};
export const statusType = value => ["completed", "succeeded", "success"].includes(value)
  ? "success" : value === "failed" ? "danger" : "warning";
export const isFinished = value => statusType(value) !== "warning";
export const errorText = error => error?.response?.data?.message || error?.message || "操作未完成，请重试";
