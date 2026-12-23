const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const modules = path.dirname(path.dirname(require.resolve('vue/package.json')))
const bundle = require(path.join(modules,'esbuild')).buildSync({
  entryPoints: [path.resolve(__dirname,'browser-store.js')],
  nodePaths: [modules], bundle: true, platform: 'node', format: 'cjs', write: false
}).outputFiles[0].text
global.document = {baseURI:'https://example.org/milky-frog/#/home',createElement:()=>({})}
const database = {}
let opened = false, chain = Promise.resolve()
const db = {
  createObjectStore(name){
    const table=database[name]=new Map()
    return {add(item){ table.set(item.id,structuredClone(item)) }}
  },
  transaction(names,mode){
    let aborted=false
    const buffer={}
    const reads=[]
    const tx={
      abort(){aborted=true},
      objectStore(name){
        assert.ok(names.includes(name))
        return {
          getAll(){const request={};reads.push([name,request]);return request},
          put(item){buffer[name].set(item.id,structuredClone(item))},
          add(item){assert.ok(!buffer[name].has(item.id));this.put(item)},
          delete(id){buffer[name].delete(id)}
        }
      }
    }
    chain=chain.then(()=>{
      for (const name of names) buffer[name]=structuredClone(database[name])
      for (const [name,req] of reads){
        req.result=structuredClone([...buffer[name].values()])
        req.onsuccess()
      }
      if(aborted){tx.onabort();return}
      if(mode==='readwrite') Object.assign(database,buffer)
      tx.oncomplete()
    })
    return tx
  }
}
let previous = 0
global.indexedDB = {open(name,version){
  assert.equal(name,'milkyfrog:/milky-frog/')
  assert.equal(version,2)
  const req={result:db}
  queueMicrotask(()=>{
    if (!opened) {
      if (previous === 1) {
        const tx = req.transaction = db.transaction(Object.keys(database), 'readwrite')
        tx.oncomplete = () => {opened=true;req.onsuccess()}
        req.onupgradeneeded({oldVersion:previous})
        return
      }
      req.onupgradeneeded({oldVersion:previous})
    }
    opened=true
    req.onsuccess()
  })
  return req
}}
function start(){
  const mod={exports:{}}
  new Function('module','exports','require',bundle)(mod,mod.exports,require)
  return mod.exports
}
;(async()=>{
  const {studioApi: api, userRole: role, imageUrl} = start()
  const catalog=require('./public-catalog.cjs')
  const [assets,templates,works,jobs,stats,tags]=await Promise.all([
    api.assets(),api.templates(),api.works(),api.jobs(),api.templateStats(),api.tags()
  ])
  assert.equal(assets.length,catalog.assets.length)
  assert.equal(templates.length,catalog.templates.length)
  assert.equal(jobs.length,catalog.jobs.length)
  assert.equal(works.length,catalog.works.length)
  assert.ok(stats.every(t=>t.use_count===0))
  assert.equal(imageUrl('/materials/sample.jpg'),'https://example.org/milky-frog/KES-Plus/public/materials/sample.jpg')
  assert.equal(imageUrl('materials/sample.jpg'),'https://example.org/milky-frog/KES-Plus/public/materials/sample.jpg')
  assert.equal(imageUrl('javascript:void(0)'),'')
  assert.ok(tags.length)
  const asset=assets.find(a=>a.id==='mf_anime_012')
  assert.equal(tags.length,catalog.tags.length)
  assert.equal(assets.filter(a=>a.scene==='番剧名场面').length,catalog.assets.filter(a=>a.scene==='番剧名场面').length)
  assert.ok((await api.searchAssets({keyword:'JOJO'})).some(a=>a.id===asset.id))
  assert.equal((await api.events(jobs[0].id)).length,2)
  assert.ok(works.every(w=>w.asset_name && w.template_name))
  for (const row of [...assets,...templates,...jobs,...works]) {
    for (const src of [row.image_path,row.parameters?.backgroundImage].filter(Boolean)) {
      assert.ok(imageUrl(src).startsWith('https://example.org/milky-frog/KES-Plus/public/materials/') || imageUrl(src).startsWith('data:image/'))
    }
  }
  const chosen=tags.filter(tag=>[asset.expression,asset.scene].includes(tag.name))
  assert.ok((await api.searchAssets({tag_ids:JSON.stringify(chosen.map(t=>t.id))})).some(a=>a.id===asset.id))
  const star={kind:'asset',target_id:asset.id,active:true}
  await Promise.all([api.setFavorite(star),api.setFavorite(star)])
  assert.equal((await api.favorites()).length,1)
  await api.setFavorite({...star,active:false})
  assert.equal((await api.favorites()).length,0)
  await assert.rejects(api.saveAsset({}))
  role.value='maintainer'
  await assert.rejects(api.createJob({}))
  const {id:aid}=await api.saveAsset({...asset,id:null,name:'test',image_path:'data:image/png;base64,QQ=='})
  await api.saveAsset({...asset,id:aid,name:'test-modified'})
  assert.equal((await api.searchAssets({keyword:'modified'})).length,1)
  await api.deleteAsset({id:aid})
  await assert.rejects(api.deleteAsset({id:asset.id}))
  const draft={name:'test',version:1,parameters:{background:'#ffeedd'}}
  const {id:tid}=await api.saveTemplate(draft)
  await assert.rejects(api.saveTemplate(draft))
  assert.ok((await api.templateOptions()).some(t=>t.id===tid))
  role.value='creator'
  const j={title:'hello',asset_id:asset.id,template_id:tid,parent_work_id:works.find(w=>!w.parent_work_id).id,parameters:{caption:'hi'}}
  const {id:jid}=await api.createJob(j)
  await assert.rejects(api.completeJob({job_id:jid,output_path:'javascript:void(0)'}))
  assert.equal((await api.events(jid)).length,1)
  const {id:wid}=await api.completeJob({job_id:jid,output_path:'data:image/png;base64,QQ=='})
  await assert.rejects(api.completeJob({job_id:jid}))
  assert.equal((await api.events(jid)).length,2)
  const lineage=await api.lineage(wid)
  assert.equal(lineage.length,2)
  assert.deepEqual(lineage[1].parameters,{background:'#ffeedd',caption:'hi'})
  const {id:failed}=await api.createJob(j)
  await api.failJob({job_id:failed,note:'retry'})
  assert.equal((await api.searchJobs({keyword:'hello',status:'failed',template_id:tid})).length,1)
  const summary=(await api.templateStats()).find(t=>t.id===tid)
  assert.equal(summary.success_rate,50)
  assert.equal(summary.reuse_count,1)
  role.value='maintainer'
  assert.equal((await api.lineage(wid)).length,0)
  assert.equal((await api.jobs()).length,jobs.length)
  assert.equal((await api.works()).length,works.length)
  assert.equal((await api.events(jid)).length,0)
  const refreshed=start()
  assert.equal((await refreshed.studioApi.dashboard()).works_count,1)
  previous=1
  opened=false
  const legacyTemplate = templates.find(t=>t.name==='花园来信' && t.version===1)
  const legacyWork = works.find(w=>w.template_id===legacyTemplate.id && !w.parent_work_id)
  const old = {
    assets:[{id:'mf26_art_0',name:'我改的名字',image_path:'art_0.png',created_at:'2026-12-20T07:30:00.000Z'},
      {...asset,id:'uploaded',image_path:'data:image/webp;base64,QQ=='}],
    templates:[{id:'scene-0-v1',name:legacyTemplate.name,version:1}, {id:'created',name:'个人模板',version:1,parameters:{backgroundImage:'/milky-frog/bg_0.jpg'}}],
    jobs:[{id:'job-example-0',is_example:true},{id:'personal-job',asset_id:'uploaded',template_id:'scene-0-v1',is_example:false,status:'succeeded',parent_work_id:'example-0',created_at:'2026-12-22T00:00:00Z',parameters:{caption:'hi'}}],
    works:[{id:'example-0',title:legacyWork.title,job_id:'job-example-0'},{id:'personal-work',image_path:'data:image/webp;base64,QQ==',job_id:'personal-job',parent_work_id:'example-0',created_at:'2026-12-22T00:00:00Z'}],
    favorites:[{id:'collected',template_id:'scene-0-v1',created_at:'2026-12-22T00:00:00Z'}]
  }
  for(const [name,rows] of Object.entries(old)) database[name]=new Map(rows.map(r=>[r.id,r]))
  const updated=start().studioApi
  const info=await updated.dashboard()
  assert.equal(info.works_count,1)
  assert.equal(info.assets_count,catalog.assets.length+1)
  assert.equal(info.templates_count,catalog.templates.length+1)
  assert.equal(info.examples_count,catalog.works.length)
  assert.equal((await updated.favorites())[0].template_id,legacyTemplate.id)
  const migrated=(await updated.works()).find(w=>w.id==='personal-work')
  assert.equal(migrated.template_id,legacyTemplate.id)
  assert.equal(migrated.parent_work_id,legacyWork.id)
  assert.equal(migrated.image_path,'data:image/webp;base64,QQ==')
  assert.equal((await updated.assets()).find(a=>a.id==='mf26_art_0').name,'我改的名字')
  assert.equal((await updated.templates()).find(t=>t.id==='created').parameters.backgroundImage,'materials/scene/bg_0.jpg')
  console.log('PASS: catalog, image paths, tags, tasks, lineage, roles, favorites and migration from v1 (simulated IndexedDB)')
})().catch(err=>{console.error(err);process.exitCode=1})
