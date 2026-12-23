function __vite__mapDeps(indexes) {
  if (!__vite__mapDeps.viteFileDeps) {
    __vite__mapDeps.viteFileDeps = ["static/header-BhMLEC4i.js","static/index-DpEpeN-A.js","static/vendor-DGw17YLR.js","static/vendor-Dg5nisOl.css","static/index-CmLVhJ9S.css","static/tagsView-BZR_ZJY-.js","static/tagsView-Cd-psDqU.css","static/header-BziF8LEV.css","static/main-DI0gVpK0.js"]
  }
  return indexes.map((i) => __vite__mapDeps.viteFileDeps[i])
}
import{r as m,e as d,aM as v,w as r,j as y,k as R,l as b,n as k,t as a,v as t,bW as M,W as s,x as c,_ as l}from"./vendor-DGw17YLR.js";import{u as T}from"./index-DpEpeN-A.js";const S=Object.assign({name:"LayoutTransverse"},{__name:"transverse",setup(h){const u=c(()=>l(()=>import("./header-BhMLEC4i.js"),__vite__mapDeps([0,1,2,3,4,5,6,7]))),i=c(()=>l(()=>import("./main-DI0gVpK0.js"),__vite__mapDeps([8,2,3,1,4]))),e=m(),{config:_}=T(),f=d(),o=()=>{e.value&&e.value.layoutMainScrollbarRef.update()},n=()=>{s(()=>{setTimeout(()=>{o(),e.value&&(e.value.layoutMainScrollbarRef.wrapRef.scrollTop=0)},500)})};return v(()=>{n()}),r(()=>f.path,()=>{n()}),r(()=>_.value.isTagsview,()=>{s(()=>{o()})},{deep:!0}),(x,L)=>{const p=y("el-container");return R(),b(p,{class:"layout-container flex-center layout-backtop"},{default:k(()=>[a(t(u)),a(t(i),{ref_key:"layoutMainRef",ref:e},null,512),a(t(M))]),_:1})}}});export{S as default};
