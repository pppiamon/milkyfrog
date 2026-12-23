import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
const resolve = (file) => new URL("../" + file, import.meta.url);
const read = (file) => readFileSync(resolve(file), "utf8");
const json = (file) => JSON.parse(read(file));
const ui = read("src/components/StudioPage.vue");
const adapter = read("src/services/studio-api.mjs");
const endpoints = json("kesplus/rest-definitions.json");
const declared = new Set(endpoints.map((r) => r.method+" "+r.path));
assert.equal(declared.size, endpoints.length);
for (const {path, permission, method, sql} of endpoints) {
  assert.ok(path.startsWith("/studio/"));
  assert.ok(sql.trim().length);
  const maintain = ["/studio/asset-save","/studio/asset-delete","/studio/template-save"];
  const create = ["/studio/favorites","/studio/favorite-set","/studio/job-create","/studio/job-complete","/studio/job-fail"];
  const expected = maintain.includes(path) ? "studio:maintain" : create.includes(path) ? "studio:create" : "studio:use";
  assert.equal(permission, expected, path);
  if (expected === "studio:use") assert.equal(method, "GET");
}
for (const [,method,leaf] of adapter.matchAll(/\b(get|post)\("([a-z-]+)"/g)) {
  assert.ok(declared.has(method.toUpperCase()+" /studio/"+leaf), leaf);
}
assert.ok(ui.includes("<k-picker") && ui.includes('"/studio/template-options"'));
assert.ok(declared.has("GET /studio/template-options"));
for (const {component, code} of json("kesplus/access.json").menus) {
  assert.ok(existsSync(resolve(component.slice(1))), code);
}
for (const {file} of json("src/images/wallpaper-sources.json")) {
  assert.ok(existsSync(resolve("public/"+file)), file);
}
for (const name of ["install-kesplus.sql", "smoke-rollback.sql"]) {
  assert.ok(read("database/"+name).includes("studio."));
}
console.log("已核对菜单、REST 声明、接口权限、素材文件和 SQL 文件。");

assert.ok(read("database/install-kesplus.sql").includes('DO $studio_roles$'));
assert.ok(read("native-web/index.html").includes('/mfStudioBuild/static/'));
assert.ok(existsSync(resolve('scripts/Open-KES.ps1')));
assert.ok(!existsSync(resolve('demo/')));
