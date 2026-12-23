import { createApp, h, watch, ref } from 'vue'
import { createRouter, createWebHashHistory, RouterLink, RouterView, useRoute } from 'vue-router'
import { ElConfigProvider, ElMessage, ElLoading, ElAlert, ElButton, ElCheckbox, ElDatePicker, ElDialog,
  ElDrawer, ElEmpty, ElForm, ElFormItem, ElImage, ElInput, ElInputNumber, ElOption, ElOptionGroup,
  ElPagination, ElPopconfirm, ElProgress, ElSelect, ElTable, ElTableColumn, ElTag, ElTimeline, ElTimelineItem
} from 'element-plus'
import zhCN from 'element-plus/es/locale/lang/zh-cn.mjs'
import { userRole } from './browser-store.js'
import Home from './Home.vue'
import Studio from './StudioPage.vue'

const items = [
  ['/home', '工作台'], ['/studio/assets', '素材分类'], ['/studio/templates', '模板版本'],
  ['/studio/jobs', '创作任务'], ['/studio/works', '作品档案'], ['/studio/stats', '资源统计']
]
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    ...items.map(([path, title], i) => ({path, component: i ? Studio : Home, meta: {title}})),
    {path: '/:pathMatch(.*)*', redirect: '/home'}
  ],
  scrollBehavior: (to, from) => to.path === from.path ? false : { top: 0 }
})
router.afterEach(to => { document.title = to.meta.title + ' · 奶蛙创作' })
try {
  if (localStorage.getItem('milkyfrog.mode') === 'maintainer') userRole.value = 'maintainer'
} catch {}
async function switchRole(event) {
  const mode = event.target.value
  await router.replace('/home')
  userRole.value = mode
  try { localStorage.setItem('milkyfrog.mode', mode) } catch {}
  ElMessage.success(mode === 'maintainer' ? '已切换到素材维护者' : '已切换到二次创作者')
}
const app = createApp({
  setup() {
    const route = useRoute()
    const nav = ref()
    watch(() => route.path, () => {
      const current = nav.value?.querySelector('[aria-current="page"]')
      if (current && nav.value.scrollWidth > nav.value.clientWidth)
        nav.value.scrollLeft = current.offsetLeft - nav.value.clientWidth / 2 + current.offsetWidth / 2
    }, {flush:'post'})
    return () => h(ElConfigProvider, {locale:zhCN}, () => [
      h('header',{class:'top'},[h('div',{class:'bar'},[
        h(RouterLink,{class:'wordmark',to:'/home'},()=>[h('img',{src:'./KES-Plus/public/materials/core/milkyfrog-smile.webp',alt:''}), '奶蛙创作']),
        h('nav',{ref:nav,'aria-label':'工作台导航'},items.map(([path,title])=>h(RouterLink,{to:path,key:path},()=>title))),
        h('div',{class:'controls'},[
          h('span',{class:'local',title:'作品仅保存到当前设备的此浏览器'},'本机保存'),
          h('select',{value:userRole.value,onChange:switchRole,'aria-label':'切换工作身份'},[
            h('option',{value:'creator'},'二次创作者'),
            h('option',{value:'maintainer'},'素材维护者')
          ])
        ])
      ])]),
      h(RouterView, {key:userRole.value}),
      h('footer',{class:'site-footer'},[
        h('span','数据仅保存在当前浏览器，重要作品请及时下载。'),
        h('a',{href:'https://github.com/pppiamon/milkyfrog',target:'_blank',rel:'noopener noreferrer'},'GitHub ↗')
      ])
    ])
  }
})
for (const component of [ElLoading,ElAlert,ElButton,ElCheckbox,ElDatePicker,ElDialog,ElDrawer,ElEmpty,ElForm,
  ElFormItem,ElImage,ElInput,ElInputNumber,ElOption,ElOptionGroup,ElPagination,ElPopconfirm,ElProgress,ElSelect,
  ElTable,ElTableColumn,ElTag,ElTimeline,ElTimelineItem]) app.use(component)
app.use(router)
app.mount('#app')
