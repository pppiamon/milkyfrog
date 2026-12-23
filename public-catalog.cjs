const data = require('./catalog.json')
const assets = new Map(data.assets.map(a => [a.id, a]))
const templates = new Map(data.templates.map(t => [t.name + '/' + t.version, t]))
const now = Date.now()
const at = i => new Date(now - (data.prints.length + data.assets.length + 15 - i) * 3000).toISOString()
const examples = [], jobs = [], works = []
const previous = new Map()
function add(name, version, assetId, file, options, group, title) {
  const template = templates.get(name + '/' + version)
  const asset = assets.get(assetId)
  if (!template || !asset) throw Error('缺少示例素材或模板 ' + name + '/' + version + '/' + assetId)
  const i = examples.length + 1
  const code = String(i).padStart(4, '0')
  const parent = group && previous.get(group) || null
  const params = { ...template.parameters, ...options, previewAssetId: assetId }
  if (params.backgroundAssetId) params.backgroundImage = assets.get(params.backgroundAssetId).image_path
  const label = title || name + ' · ' + (params.caption || asset.name)
  const jobId = 'demo-j-' + code, workId = 'demo-w-' + code
  const created = at(i)
  jobs.push({id:jobId, title:label, asset_id:assetId, template_id:template.id, status:'succeeded',
    parent_work_id:parent, parameters:params, created_at:created, started_at:created, finished_at:created, is_example:true})
  works.push({id:workId, title:label, job_id:jobId, parent_work_id:parent, image_path:file, created_at:created})
  examples.push(code)
  if (group) previous.set(group, workId)
}
for (const [file,name,version,subject,bg,caption,scale,x,y,outline,overlay,color,size,cutout,base] of data.prints) {
  const background = assets.get(bg)
  add(name,version,subject,'materials/scene/' + file,
    {caption,subjectScale:scale,subjectX:x,subjectY:y,outline,overlay,textColor:color,
     captionSize:size,cutout,background:base,backgroundMode:'library',backgroundAssetId:bg,backgroundName:background.name},
    file.replace(/_\d+\.png$/, ''))
}
for (const a of data.assets.filter(a => a.image_path.startsWith('materials/anime/pear/'))) {
  add('番剧原画',1,a.id,a.image_path,{},null,a.name)
}
for (const a of data.assets.filter(a => a.image_path.startsWith('materials/core/'))) {
  add('柔光贴纸',1,a.id,a.image_path,{caption:'',outline:0},null,a.name)
}
for (const version of [1,2]) {
  const name = '奶蛙晚安贴纸'
  const t = templates.get(name + '/' + version)
  add(name,version,t.parameters.previewAssetId,'materials/examples/goodnight-v'+version+'.png',{},name,name+' · '+version)
}
const standing = assets.get('asset_wp_ca678e9d4c18e77269a9')
add('柔光贴纸',2,standing.id,standing.image_path,{caption:'',cutout:true},null,standing.name)
const stamp = rows => rows.map((item,i) => ({...item,created_at:at(i)}))
module.exports = { assets:stamp(data.assets), templates:stamp(data.templates), tags:data.tags, asset_tags:data.asset_tags, jobs, works }
