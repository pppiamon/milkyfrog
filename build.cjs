const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const sfc = require('@vue/compiler-sfc')
const sass = require('sass')
const crypto = require('node:crypto')
const read = f => fs.readFileSync(f, 'utf8')
const write = (f,s) => fs.writeFileSync(f,s,'utf8')
const styles = {}
const lookup = f => require.resolve(f)
const root = __dirname
const modules = path.dirname(path.dirname(lookup('vue/package.json')))
const loadVue = {
  name:'milkyfrog-vue',
  setup(build) {
    build.onResolve({filter:/studio-api\.mjs$/},()=>({path:path.resolve(root,'browser-store.js')}))
    build.onLoad({filter:/\.vue$/},async({path:filename})=>{
      let raw = read(filename)
      const id='data-v-'+crypto.createHash('sha256').update(path.basename(filename)).digest('hex').slice(0,8)
      const result = sfc.parse(raw, {filename})
      if(result.errors.length) throw result.errors[0]
      const d=result.descriptor
      const code=sfc.compileScript(d,{id,inlineTemplate:true,isProd:true,genDefaultAs:'page'})
      styles[filename]=d.styles.map(s=>{
        const style=sfc.compileStyle({source:s.content,filename,id,scoped:s.scoped,isProd:true})
        if(style.errors.length)throw style.errors[0]
        return style.code
      }).join('\n')
      return {contents:code.content+'\npage.__scopeId="'+id+'";export default page;', loader:'js'}
    })
  }
}
async function build() {
  const out=await esbuild.build({
    entryPoints:['main.js'],outfile:'site.js',bundle:true,minify:true,metafile:true,charset:'utf8',
    platform:'browser',target:'es2020',format:'iife',plugins:[loadVue],nodePaths:[modules],
    define:{'process.env.NODE_ENV':'"production"','__VUE_OPTIONS_API__':'true',
      '__VUE_PROD_DEVTOOLS__':'false','__VUE_PROD_HYDRATION_MISMATCH_DETAILS__':'false',
      'import.meta.env.BASE_URL':'"./"'}
  })
  if(process.env.MF_META) write(process.env.MF_META,JSON.stringify(out.metafile))
  const globalCss=sass.compile('global.scss').css
  const css=[read(lookup('element-plus/dist/index.css')),globalCss,...Object.keys(styles).sort().map(k=>styles[k]),read('pages.css')].join('\n')
  write('site.css',(await esbuild.transform(css,{loader:'css',charset:'utf8',minify:true})).code)
}
build().catch(e=>{console.error(e);process.exitCode=1})
