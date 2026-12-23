<template>
  <main
    ref="studioRoot"
    class="mf-page"
    v-loading="loading"
  >
    <header class="mf-heading">
      <div>
        <h1>{{ pageTitles[tab] }}</h1>
      </div>
      <div class="mf-actions">
        <el-button @click="loadAll">刷新数据</el-button
        ><el-button
          type="primary"
          v-if="canCompose"
          @click="openJob()"
          >{{ canCreate ? "＋ 新建创作" : "试用模板" }}</el-button
        >
      </div>
    </header>
    <el-alert
      v-if="error"
      class="mf-error"
      :title="error"
      type="error"
      show-icon
      :closable="false"
    />
    <section class="mf-panel">
        <section v-if="tab === 'assets'">
          <div class="mf-toolbar mf-query">
            <el-input v-model="filters.keyword" placeholder="搜索素材名称或描述"
              clearable maxlength="120" @keyup.enter="searchAssets()" />
            <el-select v-model="filters.tagIds" placeholder="筛选分类标签" multiple
              collapse-tags collapse-tags-tooltip filterable clearable>
              <el-option-group v-for="group in tagGroups" :key="group.key" :label="group.name">
                <el-option v-for="item in group.items" :key="item.id" :label="item.name" :value="item.id" />
              </el-option-group>
            </el-select>
            <el-date-picker v-model="filters.dates" type="daterange" value-format="YYYY-MM-DD"
              range-separator="至" start-placeholder="入库开始日期" end-placeholder="入库结束日期" clearable />
            <el-button type="primary" plain :loading="assetSearching" @click="searchAssets()">查询</el-button>
            <el-button link @click="clearFilters">重置</el-button>
            <span class="mf-spacer"></span>
            <span class="mf-muted">{{ filteredAssets.length }} 个素材</span>
            <el-button v-if="canMaintain" type="primary" @click="openAsset()">新增素材</el-button>
          </div>
          <div class="mf-quick-search" role="group" aria-label="常用素材关键词">
            <button v-if="canCreate" type="button" :aria-pressed="assetFavoritesOnly"
              @click="assetFavoritesOnly = !assetFavoritesOnly">只看收藏 · {{ favoriteAssets.length }}</button>
            <button type="button" :aria-pressed="backgroundsOnly" @click="toggleCollection">背景库</button>
            <button v-for="word in ['开心', '正面', '奶蛙']" type="button" :key="word"
              :aria-pressed="filters.keyword === word" @click="toggleKeyword(word)">{{ word }}</button>
          </div>
          <div class="mf-card-grid">
            <article
              class="mf-card"
              v-for="asset in pagedAssets"
              :key="asset.id"
              :class="{ 'mf-located': sameId(locatedId, asset.id) }"
            >
              <el-image
                class="mf-card-image"
                :src="imageUrl(asset.image_path)"
                loading="lazy"
                fit="contain"
                :preview-src-list="[imageUrl(asset.image_path)]"
                preview-teleported
                :alt="asset.name"
                ><template #error
                  ><div class="mf-image-error">图片未载入</div></template
                ></el-image
              >
              <div class="mf-card-body">
                <div class="mf-card-title">
                  <h3>{{ asset.name }}</h3>
                  <div v-if="canMaintain" class="mf-edit-controls">
                    <el-button link type="primary" @click="openAsset(asset)">编辑</el-button>
                    <el-popconfirm :title="'确认删除素材“' + asset.name + '”？'"
                      width="245" confirm-button-text="删除" confirm-button-type="danger"
                      cancel-button-text="取消" @confirm="removeAsset(asset)">
                      <template #reference>
                        <el-button link type="danger" :disabled="saving">删除</el-button>
                      </template>
                    </el-popconfirm>
                  </div>
                </div>
                <div class="mf-tags">
                  <el-tag
                    v-if="asset.expression"
                    type="success"
                    effect="plain"
                    >{{ asset.expression }}</el-tag
                  ><el-tag
                    v-if="asset.view_angle"
                    type="info"
                    effect="plain"
                    >{{ asset.view_angle }}</el-tag
                  ><el-tag
                    v-if="asset.scene"
                    type="warning"
                    effect="plain"
                    >{{ asset.scene }}</el-tag
                  >
                </div>
                <div class="mf-resource-meta">
                  <span>使用 {{ asset.use_count || 0 }} 次 · {{ asset.favorite_count || 0 }} 人收藏</span>
                  <button v-if="canCreate" type="button" class="mf-favorite"
                    :aria-pressed="flag(asset.is_favorite)" :disabled="saving || loading"
                    :aria-label="(flag(asset.is_favorite) ? '取消收藏 ' : '收藏 ') + asset.name"
                    @click="toggleFavorite('asset', asset)">
                    {{ flag(asset.is_favorite) ? "★ 已收藏" : "☆ 收藏" }}
                  </button>
                </div>
                <div class="mf-card-footer">
                  <small>{{ formatTime(asset.created_at) }}</small>
                  <el-button v-if="canCompose" type="primary" plain size="small" @click="openJob(asset)">
                    {{ canCreate ? "用它创作" : "试用素材" }}
                  </el-button>
                </div>
              </div>
            </article>
            <el-empty
              v-if="!filteredAssets.length"
              class="mf-empty"
              :description="assetEmptyText"
            />
          </div>
          <el-pagination
            v-if="filteredAssets.length > pageSize"
            class="mf-pagination"
            v-model:current-page="assetPage"
            :page-size="pageSize"
            layout="prev, pager, next"
            :total="filteredAssets.length"
          />
        </section>
        <section v-if="tab === 'templates'">
          <div class="mf-toolbar mf-query">
            <el-input v-model="templateKeyword" clearable maxlength="120" class="mf-template-search"
              placeholder="搜索模板名称、风格、文案或背景" />
            <el-button :type="backgroundsOnly ? 'primary' : 'default'" plain @click="toggleCollection" v-if="frameTemplates.length">原比例</el-button>
            <el-button v-if="canCreate" :type="templateFavoritesOnly ? 'primary' : 'default'"
              :aria-pressed="templateFavoritesOnly" plain @click="templateFavoritesOnly = !templateFavoritesOnly">
              只看收藏 · {{ favoriteTemplates.length }}
            </el-button>
            <span class="mf-spacer"></span>
            <span class="mf-muted">{{ filteredTemplates.length }} 个模板版本</span>
            <el-button v-if="canMaintain" type="primary" @click="openTemplate()">新增模板版本</el-button>
          </div>
          <div class="mf-card-grid">
            <article
              class="mf-card"
              v-for="template in templateCards"
              :key="template.id"
              :class="{ 'mf-located': sameId(locatedId, template.id) }"
            >
              <div class="mf-version-cover" :style="{backgroundColor: template.settings.layout === 'frame' ? '#f3f6ef' : template.settings.background}">
                <img v-if="templateImages[template.id] || template.settings.backgroundImage"
                  :src="templateImages[template.id] || template.settings.backgroundImage"
                  :alt="template.name + '预览'" loading="lazy" />
                <span v-else :style="{color: template.settings.textColor}">{{ template.settings.caption }}</span>
              </div>
              <div class="mf-card-body">
                <div class="mf-card-title">
                  <h3>{{ template.name }}</h3>
                  <el-tag type="success">v{{ template.version }}</el-tag>
                </div>
                <div class="mf-version-meta">
                  <span>{{ describeBackground(template.settings) }}</span>
                  <span>{{ layoutLabels[template.settings.layout] }} · {{ template.settings.subjectScale }}%</span>
                </div>
                <div class="mf-resource-meta">
                  <span>使用 {{ template.use_count || 0 }} 次 · {{ template.favorite_count || 0 }} 人收藏</span>
                  <button v-if="canCreate" type="button" class="mf-favorite"
                    :aria-pressed="flag(template.is_favorite)" :disabled="saving || loading"
                    :aria-label="(flag(template.is_favorite) ? '取消收藏 ' : '收藏 ') + template.name + ' v' + template.version"
                    @click="toggleFavorite('template', template)">
                    {{ flag(template.is_favorite) ? "★ 已收藏" : "☆ 收藏" }}
                  </button>
                </div>
                <div class="mf-card-footer" v-if="canCompose">
                  <el-button v-if="canMaintain" link @click="openTemplate(template)">以此创建新版</el-button>
                  <el-button type="primary" plain size="small" @click="openJob(null, template)">
                    {{ canCreate ? "使用此版本" : "试用模板" }}
                  </el-button>
                </div>
              </div>
            </article>
            <el-empty
              v-if="!filteredTemplates.length"
              class="mf-empty"
              :description="templateFavoritesOnly && !favoriteTemplates.length ? '还没有收藏模板版本' : templates.length ? '没有符合条件的模板版本' : '暂无模板版本'"
            />
          </div>
          <el-pagination v-if="filteredTemplates.length > pageSize" class="mf-pagination"
            v-model:current-page="templatePage" :page-size="pageSize"
            layout="prev, pager, next" :total="filteredTemplates.length" />
        </section>
        <section v-if="tab === 'jobs'">
          <div v-if="canCreate" class="mf-scopes" role="group" aria-label="任务范围">
            <button v-for="s in scopes" :key="s.value" type="button" :aria-pressed="jobScope === s.value"
              @click="jobScope = s.value">{{ s.label }}</button>
          </div>
          <div class="mf-toolbar mf-query">
            <el-input v-model="jobFilters.keyword" placeholder="搜索任务、素材或模板" clearable
              maxlength="160" @keyup.enter="searchJobs()" />
            <div class="mf-template-picker">
              <el-select v-model="jobFilters.templateId" placeholder="模板版本" clearable filterable>
                <el-option v-for="t in templates" :key="t.id" :value="t.id" :label="t.name + ' · v' + t.version" />
              </el-select>
            </div>
            <el-select class="mf-status-picker" v-model="jobFilters.status" placeholder="全部状态" clearable>
              <el-option label="待处理" value="pending" />
              <el-option label="已完成" value="succeeded" />
              <el-option label="失败" value="failed" />
            </el-select>
            <el-date-picker v-model="jobFilters.dates" type="daterange" value-format="YYYY-MM-DD"
              range-separator="至" start-placeholder="创建开始日期" end-placeholder="创建结束日期" clearable />
            <el-button type="primary" plain :loading="jobSearching" @click="searchJobs()">查询</el-button>
            <el-button link @click="clearJobFilters">重置</el-button>
            <span class="mf-spacer"></span><span class="mf-muted">{{ filteredJobs.length }} 个任务</span>
          </div>
          <el-table
            :data="filteredJobs"
            class="mf-table"
            empty-text="暂无符合条件的任务"
            row-key="id"
            ><el-table-column
              label="任务"
              prop="title"
              min-width="180"
              ><template #default="{ row }"
                ><strong :class="{ 'mf-located': sameId(locatedId, row.id) }">{{ row.title }}</strong>
                <span class="mf-scope-label" :class="{ 'is-example': flag(row.is_example) }">
                  {{ flag(row.is_example) ? "示例" : "我的" }}
                </span>
              </template></el-table-column
            ><el-table-column
              label="创建时间"
              min-width="140"
              ><template #default="{ row }">{{ formatTime(row.created_at) }}</template
              ></el-table-column
            ><el-table-column
              prop="asset_name"
              label="素材"
              min-width="140"
            /><el-table-column
              label="模板版本"
              min-width="150"
              ><template #default="{ row }"
                >{{ row.template_name }} v{{ row.template_version }}</template
              ></el-table-column
            ><el-table-column
              label="状态"
              width="100"
              ><template #default="{ row }"
                ><el-tag :type="statusType(row.status)">{{
                  statusLabels[row.status] || row.status
                }}</el-tag></template
              ></el-table-column
            ><el-table-column
              label="操作"
              :width="canCreate ? 295 : 180"
              fixed="right"
              ><template #default="{ row }"
                ><el-button
                  link
                  type="primary"
                  @click="openJobDetail(row)"
                  >过程记录</el-button
                ><template v-if="canProcess(row)"
                  ><el-button
                    link
                    type="primary"
                    :disabled="saving"
                    @click="generatePendingJob(row)"
                    >生成作品</el-button
                  ><el-button
                    link
                    type="success"
                    @click="openResult(row, 'complete')"
                    >登记作品</el-button
                  ><el-button
                    link
                    type="danger"
                    @click="openResult(row, 'fail')"
                    >记为失败</el-button
                  ></template
                ><el-button
                  v-else-if="canCompose && (flag(row.is_example) || row.status === 'failed')"
                  link
                  @click="retryJob(row)"
                  >{{ !canCreate ? "试用参数" : flag(row.is_example) ? "使用参数" : "重新创作" }}</el-button
                ></template
              ></el-table-column
            ></el-table
          >
        </section>
        <section v-if="tab === 'works'">
          <div v-if="canCreate" class="mf-scopes" role="group" aria-label="作品范围">
            <button v-for="s in scopes" :key="s.value" type="button" :aria-pressed="workScope === s.value"
              @click="workScope = s.value">{{ s.label }}</button>
          </div>
          <div class="mf-toolbar">
            <el-input
              v-model="workKeyword"
              placeholder="搜索作品名称或模板"
              clearable
            /><span class="mf-spacer"></span
            ><span class="mf-muted">{{ filteredWorks.length }} 份档案</span>
          </div>
          <div class="mf-card-grid">
            <article
              v-for="work in pagedWorks"
              :key="work.id"
              class="mf-card"
              :class="{ 'mf-located': sameId(locatedId, work.id) }"
            >
              <el-image
                class="mf-card-image"
                :src="imageUrl(work.image_path)"
                fit="contain"
                loading="lazy"
                :preview-src-list="[imageUrl(work.image_path)]"
                preview-teleported
                :alt="work.title"
                ><template #error
                  ><div class="mf-image-error">图片未载入</div></template
                ></el-image
              >
              <div class="mf-card-body">
                <div class="mf-card-title">
                  <h3>{{ work.title }}</h3>
                  <el-tag
                    :type="flag(work.is_example) ? 'info' : 'success'"
                    effect="plain"
                    >{{ flag(work.is_example) ? "示例" : "我的作品" }}</el-tag
                  >
                </div>
                <div class="mf-card-footer">
                  <el-button
                    link
                    type="primary"
                    @click="openWork(work)"
                    >打开创作档案 →</el-button
                  ><el-button
                    size="small"
                    v-if="canCompose"
                    @click="deriveWork(work)"
                    >{{ canCreate ? "继续创作" : "试用参数" }}</el-button
                  >
                </div>
              </div>
            </article>
            <el-empty
              v-if="!filteredWorks.length"
              class="mf-empty"
              :description="workScope === 'mine' && !workKeyword && !backgroundsOnly ? '完成创作后，作品会保存在这里' : '暂无符合条件的作品'"
            />
          </div>
          <el-pagination
            v-if="filteredWorks.length > pageSize"
            class="mf-pagination"
            v-model:current-page="workPage"
            :page-size="pageSize"
            layout="prev, pager, next"
            :total="filteredWorks.length"
          />
        </section>
        <section v-if="tab === 'stats'">
          <p class="mf-stat-note">使用与复用次数不含公共示例。同一用户再次使用同一模板版本，每次计为一次复用。</p>
          <section class="mf-stat-grid">
            <article class="mf-stat"><label>公共素材</label><strong>{{ assets.length }}</strong></article>
            <article class="mf-stat"><label>模板版本</label><strong>{{ stats.length }}</strong></article>
            <article class="mf-stat"><label>累计复用次数</label><strong>{{ sumStats("reuse_count") }}</strong></article>
            <article class="mf-stat"><label>资源收藏总数</label><strong>{{ totalFavorites }}</strong></article>
          </section>
          <section class="mf-ranking-panel">
            <div class="mf-toolbar">
              <h3>资源排行</h3>
              <div class="mf-scopes" role="group" aria-label="排行依据">
                <button type="button" :aria-pressed="rankingMetric === 'use_count'" @click="rankingMetric = 'use_count'">使用次数</button>
                <button type="button" :aria-pressed="rankingMetric === 'favorite_count'" @click="rankingMetric = 'favorite_count'">收藏人数</button>
              </div>
            </div>
            <div class="mf-rankings">
              <figure v-for="r in rankings" :key="r.title" class="mf-chart">
                <figcaption><strong>{{ r.title }}</strong><span class="mf-muted">{{ rankingMetric === "use_count" ? "次" : "人" }}</span></figcaption>
                <div v-for="(entry, index) in r.rows" :key="entry.id" class="mf-rank">
                  <span class="mf-rank-num">{{ index + 1 }}</span>
                  <div class="mf-rank-main">
                    <div class="mf-rank-name" :title="entry.name">{{ entry.name }}</div>
                    <div class="mf-bar"><span :style="{ width: (entry.value / r.max * 100) + '%' }"></span></div>
                  </div>
                  <strong>{{ entry.value }}</strong>
                </div>
                <el-empty v-if="!r.rows.length" :image-size="60"
                  :description="rankingMetric === 'use_count' ? '暂无使用记录' : '暂无收藏记录'" />
              </figure>
            </div>
          </section>
          <figure v-if="sumStats('job_count')" class="mf-chart">
            <figcaption>
              <strong>任务量最高的模板版本</strong>
              <span class="mf-legend" v-for="series in chartSeries" :key="series.key">
                <i :style="{backgroundColor: series.color}"></i>{{ series.label }} {{ sumStats(series.key) }}
              </span>
            </figcaption>
            <div v-for="row in chartRows.filter(item => Number(item.job_count) > 0).slice(0, 8)" :key="row.id" class="mf-chart-row" :title="row.summary">
              <span class="mf-chart-name">{{ row.name }} v{{ row.version }}</span>
              <div class="mf-bar" role="img" :aria-label="row.summary">
                <span v-for="series in chartSeries" :key="series.key"
                  :style="{backgroundColor: series.color, width: (row[series.key] / chartMax * 100) + '%'}"></span>
              </div>
              <strong>{{ row.job_count }}</strong>
            </div>
          </figure>
          <el-table
            :data="stats"
            class="mf-table"
            empty-text="暂无模板使用记录"
            ><el-table-column
              label="模板 / 版本"
              min-width="180"
              ><template #default="{ row }"
                ><strong>{{ row.name }}</strong> v{{ row.version }}</template
              ></el-table-column
            ><el-table-column
              prop="job_count"
              label="任务数"
              width="85"
            /><el-table-column
              prop="success_count"
              label="成功"
              width="75"
            /><el-table-column
              prop="failed_count"
              label="失败"
              width="75"
            /><el-table-column
              label="成功率"
              min-width="170"
              ><template #default="{ row }"
                ><el-progress
                  v-if="
                    Number(row.success_count) + Number(row.failed_count) > 0
                  "
                  :percentage="percent(row.success_rate)"
                  color="#4d8b64"
                  :stroke-width="7"
                /><span
                  v-else
                  class="mf-muted"
                  >暂无已结束任务</span
                ></template
              ></el-table-column
            ><el-table-column
              label="平均用时"
              width="110"
              ><template #default="{ row }">{{
                row.avg_seconds == null
                  ? "—"
                  : `${Number(row.avg_seconds).toFixed(1)} 秒`
              }}</template></el-table-column
            ><el-table-column label="复用次数" width="108" prop="reuse_count" sortable
              :sort-method="(a, b) => Number(a.reuse_count || 0) - Number(b.reuse_count || 0)">
              <template #default="{ row }">{{ row.reuse_count || 0 }}</template>
            </el-table-column><el-table-column label="收藏人数" width="108" prop="favorite_count" sortable
              :sort-method="(a, b) => Number(a.favorite_count || 0) - Number(b.favorite_count || 0)">
              <template #default="{ row }">{{ row.favorite_count || 0 }}</template>
            </el-table-column
            ></el-table
          >
        </section>
    </section>


    <el-dialog
      v-model="assetDialog"
      :title="assetForm.id ? '编辑素材' : '新增奶蛙素材'"
      width="610px"
      class="mf-dialog"
      :close-on-click-modal="false"
    >
      <el-form
        label-position="top"
        @submit.prevent
        ><el-form-item
          label="素材名称"
          required
          ><el-input
            v-model="assetForm.name"
            maxlength="120"
            placeholder="例如：开心奶蛙正面" /></el-form-item
        ><el-form-item label="素材说明"
          ><el-input
            v-model="assetForm.description"
            type="textarea"
            :rows="2"
            placeholder="描述适用场景或画面特点"
        /></el-form-item>
        <div class="mf-form-row">
          <el-form-item
            label="表情"
            required
            ><el-select
              v-model="assetForm.expression"
              filterable
              allow-create
              default-first-option
              ><el-option
                v-for="item in expressionChoices"
                :key="item"
                :label="item"
                :value="item" /></el-select></el-form-item
          ><el-form-item
            label="视角"
            required
            ><el-select
              v-model="assetForm.view_angle"
              filterable
              allow-create
              default-first-option
              ><el-option
                v-for="item in viewChoices"
                :key="item"
                :label="item"
                :value="item" /></el-select
          ></el-form-item>
        </div>
        <el-form-item
          label="场景"
          required
          ><el-select
            v-model="assetForm.scene"
            filterable
            allow-create
            default-first-option
            ><el-option
              v-for="item in sceneChoices"
              :key="item"
              :label="item"
              :value="item" /></el-select></el-form-item
        ><el-form-item
          label="素材图片"
          required
          ><el-select
            v-model="assetForm.image_path"
            @change="applyImageSelection"
            filterable
            allow-create
            default-first-option
            placeholder="搜索素材库或输入图片地址"
            ><el-option v-if="assetForm.image_path?.startsWith('data:') && !imageChoices.some(it=>it.value===assetForm.image_path)"
              label="本地图片" :value="assetForm.image_path" /><el-option
              v-for="item in imageChoices"
              :key="item.value"
              :label="item.label"
              :value="item.value"
          /></el-select>
          <input type="file" ref="filePicker" accept="image/png,image/jpeg,image/webp" hidden @change="importAsset" />
          <el-button plain style="margin-top:10px" :loading="importing" @click="filePicker?.click()">上传本地素材</el-button>
          <img
            v-if="assetForm.image_path"
            class="mf-form-preview"
            :src="imageUrl(assetForm.image_path)"
            alt="素材预览" /></el-form-item>


        </el-form
      ><template #footer
        ><el-button @click="assetDialog = false">取消</el-button
        ><el-button
          type="primary"
          :loading="saving"
          @click="saveAsset"
          >保存素材</el-button
        ></template
      >
    </el-dialog>
    <el-dialog v-model="editorOpen"
      :title="templateDialog ? '新增模板版本' : !canCreate ? '试用模板' : jobForm.parent_work_id ? '继续创作' : '新建创作任务'"
      class="mf-dialog mf-editor" width="min(1040px, 96vw)" top="3vh" destroy-on-close
      :close-on-click-modal="false" :close-on-press-escape="!saving" :show-close="!saving">
      <div class="mf-composer">
        <section class="mf-editor-left">
          <div class="mf-preview" :class="{'mf-frame-preview': creative.layout === 'frame'}"
            :style="{backgroundColor: creative.layout === 'frame' ? 'transparent' : creative.background}">
            <img v-if="previewImage" :src="previewImage" alt="实时预览" />
            <span v-else-if="previewError || !previewing" class="mf-preview-message">
              {{ previewError || "请选择主体素材" }}
            </span>
            <span v-if="previewing" class="mf-preview-badge">预览更新中</span>
          </div>
          <div class="mf-editor-fields">
            <template v-if="templateDialog">
              <div class="mf-name-version">
                <label>模板名称
                  <el-input v-model="templateForm.name" maxlength="120" placeholder="如：雨后小径" />
                </label>
                <label>版本号
                  <el-input-number v-model="templateForm.version" :min="1" :max="9999"
                    :precision="0" controls-position="right" />
                </label>
              </div>
              <label>示例主体
                <el-select v-model="templateAssetId" filterable placeholder="选择示例素材">
                  <el-option v-for="item in assets" :key="item.id" :label="item.name" :value="item.id" />
                </el-select>
              </label>
              <label>风格
                <el-input v-model="templateForm.style" maxlength="60" placeholder="可选，如清新、暖调" />
              </label>
            </template>
            <template v-else>
              <label v-if="canCreate">任务名称
                <el-input v-model="jobForm.title" maxlength="160" placeholder="留空按文案或素材命名" />
              </label>
              <label>主体素材
                <el-select v-model="jobForm.asset_id" filterable placeholder="选择素材" @change="onSubjectChange">
                  <el-option v-for="item in orderedAssets" :key="item.id"
                    :label="(canCreate && flag(item.is_favorite) ? '★ ' : '') + item.name" :value="item.id" />
                </el-select>
              </label>
              <label>模板版本
                <el-select v-model="jobForm.template_id" filterable placeholder="选择模板"
                  @change="onTemplateChange">
                  <el-option v-for="item in orderedTemplates" :key="item.id"
                    :label="(canCreate && flag(item.is_favorite) ? '★ ' : '') + item.name + ' · v' + item.version + (frameTemplateIds.has(item.id) ? ' · 原比例' : '')" :value="item.id" />
                </el-select>
              </label>
              <label v-if="canCreate">前序作品
                <el-select v-model="jobForm.parent_work_id" filterable clearable placeholder="首次创作可留空">
                  <el-option v-for="item in works" :key="item.id" :label="(flag(item.is_example) ? '示例 · ' : '') + item.title" :value="item.id" />
                </el-select>
              </label>
            </template>
          </div>
        </section>
        <section class="mf-editor-controls">
          <div class="mf-control-header">
            <h3>画面样式</h3>
            <div class="mf-segments" role="group" aria-label="画面样式">
              <button v-for="(label, key) in layoutLabels" :key="key" type="button"
                :aria-pressed="creative.layout === key" @click="changeLayout(key)">{{ label }}</button>
            </div>
          </div>
          <div class="mf-control-header">
            <h3>背景</h3>
            <div class="mf-segments" role="group" aria-label="背景类型">
              <button type="button" v-for="mode in backgroundModes" :key="mode.key"
                :aria-pressed="creative.backgroundMode === mode.key" @click="setBackgroundMode(mode.key)">
                {{ mode.label }}
              </button>
            </div>
          </div>
          <div v-if="creative.backgroundMode === 'library'" class="mf-picker">
            <el-input v-model="backgroundQuery" placeholder="搜索名称、场景或表情" clearable />
            <div class="mf-thumbs">
              <button type="button" v-for="item in backgroundChoices" :key="item.id"
                :aria-pressed="sameId(item.id, creative.backgroundAssetId)" :title="item.name"
                @click="selectBackground(item)">
                <img :src="imageUrl(item.image_path)" alt="" loading="lazy" />
                <span>{{ item.name }}</span>
              </button>
              <p v-if="!backgroundChoices.length">没有匹配的图片</p>
            </div>
          </div>
          <div v-if="creative.backgroundMode !== 'color'" class="mf-background-chip">
            <img v-if="creative.backgroundImage" :src="creative.backgroundImage" alt="当前背景" />
            <span>{{ creative.backgroundName || (creative.backgroundMode === "upload" ? "请选择本地图片" : "请选择背景图") }}</span>
            <template v-if="creative.backgroundMode === 'upload'">
              <input ref="uploadInput" type="file" accept="image/png,image/jpeg,image/webp"
                hidden @change="uploadBackground" />
              <el-button type="primary" plain :loading="uploading" @click="uploadInput?.click()">
                {{ creative.backgroundImage ? "更换图片" : "选择图片" }}
              </el-button>
            </template>
          </div>
          <div class="mf-color-row">
            <label class="mf-color">{{ creative.backgroundMode === "color" ? "背景色" : "遮罩色" }}
              <input v-model="creative.background" type="color" aria-label="背景颜色" />
            </label>
            <template v-if="creative.backgroundMode === 'color'">
              <button v-for="color in palette" :key="color" type="button" class="mf-swatch"
                :style="{backgroundColor:color}" :aria-label="'设置背景色 ' + color"
                :aria-pressed="creative.background === color" @click="creative.background = color"></button>
            </template>
            <label v-else class="mf-range">遮罩
              <input v-model.number="creative.overlay" type="range" min="0" max="80" />
              <output>{{ creative.overlay }}%</output>
            </label>
          </div>
          <div class="mf-control-header">
            <h3>主体</h3>
            <el-checkbox v-model="creative.cutout">去除单色底</el-checkbox>
            <el-button link type="primary" @click="centerSubject">位置复原</el-button>
          </div>
          <label class="mf-range" v-for="control in subjectControls" :key="control.key">
            {{ control.label }}
            <input v-model.number="creative[control.key]" type="range" :min="control.min" :max="control.max" />
            <output>{{ creative[control.key] }}%</output>
          </label>
          <div class="mf-control-header"><h3>文案</h3></div>
          <div class="mf-color-row">
            <el-input v-model="creative.caption" maxlength="28" show-word-limit clearable
              placeholder="输入文案，留空则不显示" @input="updateCaptionPosition" />
            <label class="mf-color">字色
              <input v-model="creative.textColor" type="color" aria-label="文字颜色" />
            </label>
          </div>
          <label class="mf-range">字号
            <input v-model.number="creative.captionSize" type="range" min="24" max="108" />
            <output>{{ creative.captionSize }}</output>
          </label>
          <label class="mf-range" v-if="creative.layout === 'frame'">位置
            <input v-model.number="creative.captionY" type="range" min="6" max="94" aria-label="文案垂直位置" />
            <output>{{ creative.captionY }}%</output>
          </label>
          <label class="mf-range">描边
            <input v-model.number="creative.outline" type="range" min="0" max="12" />
            <output>{{ creative.outline }}</output>
          </label>
          <details class="mf-advanced" v-if="templateDialog">
            <summary>高级参数（JSON）</summary>
            <el-input type="textarea" :rows="7" v-model="advancedText" @input="advancedDirty = true"
              spellcheck="false" aria-label="高级模板参数" />
            <el-button size="small" @click="resetAdvanced">还原参数</el-button>
            <el-button size="small" type="primary" plain @click="applyAdvanced">应用参数</el-button>
          </details>
        </section>
      </div>
      <template #footer>
        <el-button :disabled="saving" @click="editorOpen = false">关闭</el-button>
        <el-button v-if="canCompose" :disabled="saving || uploading || previewing || !previewImage"
          :type="!canCreate && !templateDialog ? 'primary' : 'default'" @click="downloadPreview">下载图片</el-button>
        <el-button v-if="templateDialog && canMaintain" type="primary" :loading="saving" :disabled="uploading"
          @click="saveTemplate">保存新版本</el-button>
        <template v-else-if="canCreate && !templateDialog">
          <el-button :disabled="saving || uploading" @click="saveJob">仅创建任务</el-button>
          <el-button type="primary" :loading="saving" :disabled="uploading" @click="generateNewJob">生成并保存</el-button>
        </template>
      </template>
    </el-dialog>
    <el-dialog
      v-model="resultDialog"
      :title="resultMode === 'complete' ? '登记创作作品' : '记录任务失败原因'"
      width="570px"
      class="mf-dialog"
      :close-on-click-modal="false"
    >
      <p class="mf-result-title">{{ resultJob?.title }}</p>
      <el-form
        label-position="top"
        @submit.prevent
        ><el-form-item
          v-if="resultMode === 'complete'"
          label="作品图片地址"
          required
          ><el-select
            v-model="resultForm.output_path"
            filterable
            allow-create
            default-first-option
            placeholder="输入图片地址或选择奶蛙素材"
            ><el-option
              v-for="item in imageChoices"
              :key="item.value"
              :label="item.label"
              :value="item.value"
          /></el-select>
          </el-form-item
        ><el-form-item
          :label="resultMode === 'complete' ? '创作说明' : '失败原因'"
          :required="resultMode === 'fail'"
          ><el-input
            v-model="resultForm.note"
            type="textarea"
            :rows="4"
            maxlength="1000"
            :placeholder="
              resultMode === 'complete'
                ? '记录这次创作的调整和结果'
                : '记录未完成的原因，方便下次调整'
            " /></el-form-item></el-form
      ><template #footer
        ><el-button @click="resultDialog = false">取消</el-button
        ><el-button
          :type="resultMode === 'complete' ? 'primary' : 'danger'"
          :loading="saving"
          @click="saveResult"
          >{{
            resultMode === "complete" ? "保存作品档案" : "保存失败记录"
          }}</el-button
        ></template
      >
    </el-dialog>

    <el-drawer
      v-model="jobDrawer"
      title="创作过程记录"
      size="min(620px, 96vw)"
      ><div
        class="mf-drawer-body"
        v-loading="detailLoading"
        v-if="selectedJob"
      >
        <h2>{{ selectedJob.title }}</h2>
        <div class="mf-details">
          <div>
            <span class="mf-detail-label">当前状态</span
            ><strong>{{
              statusLabels[selectedJob.status] || selectedJob.status
            }}</strong>
          </div>
          <div>
            <span class="mf-detail-label">模板版本</span
            ><strong
              >{{ selectedJob.template_name }} v{{
                selectedJob.template_version
              }}</strong
            >
          </div>
        </div>
        <h3>创建时的参数快照</h3>
        <pre class="mf-json">{{ snapshotText(selectedJob.parameters) }}</pre>
        <h3>处理时间线</h3>
        <el-timeline v-if="jobEvents.length"
          ><el-timeline-item
            v-for="event in jobEvents"
            :key="event.id"
            :timestamp="formatTime(event.created_at)"
            placement="top"
            color="#6d9a72"
            ><strong>{{ eventLabel(event.event_type) }}</strong>
            <p class="mf-event-message">
              {{ event.message }}
            </p></el-timeline-item
          ></el-timeline
        ><el-empty
          v-else
          description="暂无过程记录"
          :image-size="70"
        /></div
    ></el-drawer>
    <el-drawer
      v-model="workDrawer"
      title="作品创作档案"
      size="min(720px, 96vw)"
      ><div
        class="mf-drawer-body"
        v-loading="detailLoading"
        v-if="selectedWork"
      >
        <el-image
          class="mf-drawer-cover"
          :src="imageUrl(selectedWork.image_path)"
          fit="contain"
          :preview-src-list="[imageUrl(selectedWork.image_path)]"
          preview-teleported
        />
        <div class="mf-panel-head mf-work-heading">
          <h2>{{ selectedWork.title }}</h2>
          <div class="mf-actions">
            <a
              v-if="isLocalWorkImage(selectedWork)"
              class="el-button"
              :href="imageUrl(selectedWork.image_path)"
              :download="workImageFilename(selectedWork)"
            >下载图片</a>
            <el-button type="primary" plain v-if="canCompose" @click="deriveWork(selectedWork)">
              {{ canCreate ? "继续创作" : "试用参数" }}
            </el-button>
          </div>
        </div>
        <div class="mf-details">
          <div>
            <span class="mf-detail-label">初始素材</span
            ><strong>{{ selectedWork.asset_name }}</strong>
          </div>

          <div>
            <span class="mf-detail-label">使用模板</span
            ><strong
              >{{ selectedWork.template_name }} v{{
                selectedWork.template_version
              }}</strong
            >
          </div>
          <div>
            <span class="mf-detail-label">作品时间</span
            ><strong>{{ formatTime(selectedWork.created_at) }}</strong>
          </div>
          <div>
            <span class="mf-detail-label">作品归属</span>
            <strong>{{ flag(selectedWork.is_example) ? "公共示例" : "我的作品" }}</strong>
          </div>
        </div>
        <h3>完整创作谱系</h3>
        <el-timeline v-if="lineage.length"
          ><el-timeline-item
            v-for="(node, index) in orderedLineage"
            :key="node.id"
            color="#6d9a72"
            ><div class="mf-step">
              <div class="mf-step-header">
                <strong>{{ index + 1 }}. {{ node.title }}</strong
                ><el-tag
                  v-if="sameId(node.id, selectedWork.id)"
                  size="small"
                  type="success"
                  >当前作品</el-tag
                >
              </div>
              <p>
                {{ node.template_name }} · v{{ node.template_version }} ·
                {{ formatTime(node.created_at) }}
              </p>
              <details>
                <summary>查看这一步的参数快照</summary>
                <pre class="mf-json">{{ snapshotText(node.parameters) }}</pre>
              </details>
            </div></el-timeline-item
          ></el-timeline
        ><el-empty
          v-else
          description="暂无谱系记录"
          :image-size="70"
        />
      </div
    ></el-drawer>
  </main>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { prepareBackground, renderSticker, stickerSettings } from "./render-sticker.mjs";
import {
  studioApi,
  userRole,
  imageUrl,
  formatTime,
  statusLabels,
  statusType,
  isFinished,
  errorText,
} from "./browser-store.js";

defineOptions({ name: "MilkyFrogStudio" });
const route = useRoute();
const router = useRouter();
const pageTitles = { assets: "素材分类", templates: "模板版本", jobs: "创作任务", works: "作品档案", stats: "资源统计" };
const tab = computed(() => {
  const key = route.meta?.studioTab || route.path.split("/").filter(Boolean).at(-1) || route.query.tab;
  return Object.hasOwn(pageTitles, key) ? key : "assets";
});
const layoutLabels = { sticker: "贴纸", line: "线稿", frame: "原比例" };
const backgroundsOnly = computed(() => route.query.collection === "backgrounds");
const isBackdrop = asset => asset?.expression === "背景";
const canCreate = computed(() => ["creator", "admin"].includes(userRole.value));
const canMaintain = computed(() => ["maintainer", "admin"].includes(userRole.value));
const canCompose = computed(() => canCreate.value || canMaintain.value);
const flag = value => value === true || value === 1 || ["1", "t", "true"].includes(String(value).toLowerCase());
const canProcess = job => canCreate.value && job && !flag(job.is_example) && !isFinished(job.status);
const scopes = [
  { value: "all", label: "全部" },
  { value: "mine", label: "我的" },
  { value: "examples", label: "公共示例" },
];
const assetFavoritesOnly = ref(false);
const templateFavoritesOnly = ref(false);
const jobScope = ref("all");
const workScope = ref("all");
function inScope(item, scope) {
  if (!canCreate.value) return flag(item.is_example);
  return scope === "all" || flag(item.is_example) === (scope === "examples");
}
const loading = ref(false),
  saving = ref(false),
  detailLoading = ref(false),
  error = ref("");
const assets = ref([]),

  templates = ref([]),
  jobs = ref([]),
  works = ref([]),
  stats = ref([]);
const favoriteAssets = computed(() => assets.value.filter(item => flag(item.is_favorite)));
const favoriteTemplates = computed(() => templates.value.filter(item => flag(item.is_favorite)));
const favoritesFirst = list => canCreate.value
  ? [...list].sort((a, b) => Number(flag(b.is_favorite)) - Number(flag(a.is_favorite)))
  : list;
const orderedAssets = computed(() => favoritesFirst(assets.value));
const orderedTemplates = computed(() => favoritesFirst(templates.value));
const frameNumber = asset => /^mf_anime_(\d{3})$/.exec(String(asset?.id))?.[1] || "";
const compareFrames = (a, b) => (frameNumber(a) || "9999").localeCompare(frameNumber(b) || "9999");
const tags = ref([]);
const tagCategories = { expression: "表情", view: "视角", view_angle: "视角", scene: "场景", action: "动作" };
const tagGroups = computed(() => {
  const groups = new Map();
  for (const tag of tags.value) {
    const key = tag.category;
    if (!groups.has(key)) groups.set(key, { key, name: tagCategories[key] || key || "其他", items: [] });
    groups.get(key).items.push(tag);
  }
  return [...groups.values()];
});
const filters = reactive({ keyword: "", tagIds: [], dates: [] });
const jobFilters = reactive({ keyword: "", templateId: "", status: "", dates: [] });
const workKeyword = ref("");
const studioRoot = ref(null);
const locatedId = ref(null);
const assetPage = ref(1),
  workPage = ref(1),
  pageSize = 12;
const assetDialog = ref(false),
  templateDialog = ref(false),
  jobDialog = ref(false),
  resultDialog = ref(false);
const jobDrawer = ref(false),
  workDrawer = ref(false),

  resultMode = ref("complete");
const assetForm = reactive({}),
  templateForm = reactive({}),
  jobForm = reactive({}),
  resultForm = reactive({});
const selectedJob = ref(null),
  selectedWork = ref(null),
  resultJob = ref(null);
const jobEvents = ref([]),
  lineage = ref([]);
const creative = ref(stickerSettings(null));
const previewImage = ref("");
const previewing = ref(false);
const sameId = (a, b) => String(a) === String(b);
const contains = (text, search) =>
  String(text || "")
    .toLowerCase()
    .includes(search.trim().toLowerCase());
const expressionChoices = computed(() => facetOptions("expression"));
const viewChoices = computed(() => facetOptions("view_angle"));
const sceneChoices = computed(() => facetOptions("scene"));
const imageChoices = computed(() => {
  const images = new Map();
  for (const asset of assets.value) {
    if (asset.image_path && !images.has(asset.image_path))
      images.set(asset.image_path, { value: asset.image_path, label: asset.name });
  }
  return [...images.values()];
});
function facetOptions(key) {
  return Array.from(
    new Set(assets.value.map((item) => item[key]).filter(Boolean))
  ).sort();
}
const assetEmptyText = computed(() => {
  if (assetFavoritesOnly.value && !favoriteAssets.value.length) return "还没有收藏素材";
  return assets.value.length ? "没有符合组合条件的素材" : "暂无公共素材";
});
function useLookup(source, criteria, query, resetPage) {
  const result = ref(null);
  const busy = ref(false);
  let requestId = 0;
  let timer;
  function cancel() {
    clearTimeout(timer);
    requestId++;
    busy.value = false;
  }
  async function search() {
    cancel();
    const params = query();
    if (!params) {
      result.value = null;
      return;
    }
    const current = requestId;
    busy.value = true;
    try {
      const rows = await params();
      if (current === requestId) result.value = rows;
    } catch (cause) {
      if (current === requestId) {
        result.value = [];
        ElMessage.error(errorText(cause));
      }
    } finally {
      if (current === requestId) busy.value = false;
    }
  }
  watch(criteria, () => {
    cancel();
    resetPage?.();
    timer = setTimeout(search, 260);
  }, { deep: true });
  onBeforeUnmount(cancel);
  const rows = computed(() => {
    if (result.value === null) return source.value;
    const byId = new Map(source.value.map(row => [String(row.id), row]));
    return result.value.map(row => ({ ...byId.get(String(row.id)), ...row }));
  });
  return { search, busy, rows, reset: () => { cancel(); result.value = null; } };
}
const { rows: assetMatches, busy: assetSearching, search: searchAssets } =
  useLookup(assets, filters, () => {
    const { keyword, dates, tagIds } = filters;
    if (!keyword.trim() && !dates?.length && !tagIds?.length) return null;
    const data = {
      keyword: keyword.trim(), tag_ids: JSON.stringify(tagIds || []),
      date_from: dates?.[0] || "", date_to: dates?.[1] || "",
    };
    return () => studioApi.searchAssets(data);
  }, () => { assetPage.value = 1; });
watch(assetFavoritesOnly, () => { assetPage.value = 1; });
const filteredAssets = computed(() => {
  const rows = assetFavoritesOnly.value ? assetMatches.value.filter(row => flag(row.is_favorite)) : assetMatches.value;
  return tab.value === "assets" && backgroundsOnly.value ? rows.filter(isBackdrop).sort(compareFrames) : rows;
});
const pagedAssets = computed(() =>
  filteredAssets.value.slice(
    (assetPage.value - 1) * pageSize,
    assetPage.value * pageSize
  )
);
const { rows: jobMatches, busy: jobSearching, search: searchJobs, reset: resetJobSearch } =
  useLookup(jobs, jobFilters, () => {
    const { keyword, dates, templateId, status } = jobFilters;
    if (!keyword.trim() && !dates?.length && !templateId && !status) return null;
    const data = {
      keyword: keyword.trim(), template_id: templateId || "", status: status || "",
      date_from: dates?.[0] || "", date_to: dates?.[1] || "",
    };
    return () => studioApi.searchJobs(data);
  });
const filteredJobs = computed(() => jobMatches.value.filter(row => inScope(row, jobScope.value)));
const backgroundJobIds = computed(() => {
  const ids = new Set(assets.value.filter(isBackdrop).map(a => String(a.id)));
  return new Set(jobs.value.filter(j => ids.has(String(j.asset_id))).map(j => String(j.id)));
});
const filteredWorks = computed(() =>
  works.value.filter(
    (item) => inScope(item, workScope.value) &&
      (!backgroundsOnly.value || tab.value !== "works" || item.title?.startsWith("名场面") ||
        backgroundJobIds.value.has(String(item.job_id))) &&
      (!workKeyword.value || contains(
        [item.title, item.template_name, item.asset_name].join(" "), workKeyword.value))
  )
);
const pagedWorks = computed(() =>
  filteredWorks.value.slice(
    (workPage.value - 1) * pageSize,
    workPage.value * pageSize
  )
);
const selectedTemplate = computed(() =>
  templates.value.find((item) => sameId(item.id, jobForm.template_id))
);
const selectedAsset = computed(() =>
  assets.value.find((item) => sameId(item.id, jobForm.asset_id))
);
const editorOpen = computed({
  get: () => templateDialog.value || jobDialog.value,
  set: (value) => {
    if (!value) {
      templateDialog.value = jobDialog.value = false;
      stopUpload();
    }
  },
});
const templateAssetId = ref("");
const previewSubject = computed(() => templateDialog.value
  ? assets.value.find(item => sameId(templateAssetId.value, item.id))
  : selectedAsset.value);
const backgroundModes = [
  { key: "color", label: "纯色" },
  { key: "library", label: "素材库" },
  { key: "upload", label: "本地上传" },
];
const palette = ["#f2f6e5", "#cdeee0", "#cfe3ff", "#e6ddf6", "#f9d7d5", "#ffe6be", "#fffdf4", "#244039"];
const subjectControls = [
  { key: "subjectScale", label: "缩放", min: 30, max: 175 },
  { key: "subjectX", label: "水平", min: 0, max: 100 },
  { key: "subjectY", label: "垂直", min: 0, max: 100 },
];
function centerSubject() {
  const subjectY = creative.value.layout === "frame" ? 50 : creative.value.caption?.trim() ? 66 : 54;
  Object.assign(creative.value, { subjectScale: 100, subjectX: 50, subjectY });
}
function changeLayout(layout) {
  const previous = creative.value.layout;
  if (layout === previous) return;
  creative.value.layout = layout;
  if (layout === "frame" || previous === "frame") {
    const defaults = stickerSettings({ layout, background: creative.value.background });
    Object.assign(creative.value, {
      captionSize: defaults.captionSize, outline: defaults.outline, textColor: defaults.textColor,
      cutout: false,
    });
    if (layout === "frame") creative.value.captionY = defaults.captionY;
    else delete creative.value.captionY;
    centerSubject();
  }
}
function updateCaptionPosition(value) {
  if (creative.value.layout === "frame") return;
  if (value?.trim() && creative.value.subjectY === 54) creative.value.subjectY = 66;
  else if (!value?.trim() && creative.value.subjectY === 66) creative.value.subjectY = 54;
}
function describeBackground(settings) {
  if (settings.layout === "frame" && settings.backgroundMode === "color" && settings.subjectScale === 100)
    return "原图背景";
  return settings.backgroundMode === "color" ? "纯色背景" : settings.backgroundName || "图片背景";
}
function libraryPath(path) {
  if (!path) return "";
  const source = imageUrl(path);
  if (/^data:image\/(?:png|jpeg|webp);base64,/i.test(source)) return source;
  if (/^\/(?!\/)/.test(source)) return source;
  try {
    const url = new URL(source, location.href);
    return url.origin === location.origin ? url.pathname + url.search : "";
  } catch { return ""; }
}
function restoreScene(parameters, style) {
  const settings = stickerSettings(parameters, style);
  if (settings.backgroundMode === "library" && settings.backgroundAssetId &&
      !/^(?:data:|\/?materials\/)/i.test(settings.backgroundImage)) {
    const record = assets.value.find(item => sameId(item.id, settings.backgroundAssetId));
    const path = record?.image_path || settings.backgroundAssetId;
    if (record?.image_path) settings.backgroundImage = libraryPath(path) || settings.backgroundImage;
  }
  return settings;
}
const backgroundQuery = ref("");
const backgroundChoices = computed(() => [...assets.value].sort((a,b) => Number(isBackdrop(b)) - Number(isBackdrop(a))).filter(item =>
  libraryPath(item.image_path) && contains(
    [item.name, item.scene, item.expression, item.view_angle, item.description].join(" "),
    backgroundQuery.value
  )
));
const uploadInput = ref(null);
const uploading = ref(false);
let uploadGeneration = 0;
function stopUpload() {
  uploadGeneration++;
  uploading.value = false;
}
let backgroundCache = {};
function currentPicture() {
  const { backgroundImage, backgroundAssetId, backgroundName } = creative.value;
  return { backgroundImage, backgroundAssetId, backgroundName };
}
function setBackgroundMode(mode) {
  if (creative.value.backgroundMode === mode) return;
  stopUpload();
  backgroundCache[creative.value.backgroundMode] = currentPicture();
  Object.assign(creative.value, {
    backgroundMode: mode, backgroundName: "", backgroundAssetId: "", backgroundImage: "",
  }, backgroundCache[mode] || {});
  if (mode === "library" && !creative.value.backgroundImage) {
    const first = backgroundChoices.value.find(item => !sameId(item.id, previewSubject.value?.id))
      || backgroundChoices.value[0];
    if (first) selectBackground(first);
  }
}
function selectBackground(item) {
  const src = libraryPath(item.image_path);
  if (!src) return ElMessage.info("请选择站内图片");
  Object.assign(creative.value, {
    backgroundMode: "library", backgroundImage: src, backgroundAssetId: item.id, backgroundName: item.name,
  });
}
async function uploadBackground(event) {
  const input = event.target;
  const file = input.files?.[0];
  if (!file) return;
  input.value = "";
  const version = ++uploadGeneration;
  uploading.value = true;
  try {
    const src = await prepareBackground(file);
    if (version !== uploadGeneration || !editorOpen.value) return;
    Object.assign(creative.value, {
      backgroundMode: "upload", backgroundImage: src, backgroundAssetId: "", backgroundName: file.name,
    });
  } catch (cause) {
    if (version === uploadGeneration) ElMessage.error(errorText(cause));
  } finally {
    if (version === uploadGeneration) uploading.value = false;
  }
}
function backgroundReady() {
  if (uploading.value) return false;
  if (creative.value.backgroundMode !== "color" && !creative.value.backgroundImage) {
    ElMessage.info(creative.value.backgroundMode === "upload" ? "请先上传背景图" : "请先选择背景图");
    return false;
  }
  return true;
}
function snapshotText(parameters) {
  let values = parameters;
  if (typeof values === "string") {
    try { values = JSON.parse(values); } catch { return "暂无可用的参数快照"; }
  }
  return JSON.stringify(values || {}, (key, value) => {
    if (typeof value === "string" && /^data:image\//i.test(value)) return "图片已随参数保存";
    return value;
  }, 2);
}
const pictureFields = ["backgroundImage", "backgroundName", "backgroundMode", "backgroundAssetId", "previewAssetId"];
const advancedText = ref("");
const advancedDirty = ref(false);
let advancedOriginal = {};
function resetAdvanced() {
  const options = { ...creative.value };
  for (const key of pictureFields) delete options[key];
  advancedText.value = snapshotText(options);
  advancedOriginal = JSON.parse(advancedText.value);
  advancedDirty.value = false;
}
function applyAdvanced() {
  let values;
  try { values = JSON.parse(advancedText.value); } catch {
    ElMessage.info("请检查高级参数的 JSON 格式");
    return false;
  }
  if (!values || Array.isArray(values) || typeof values !== "object") {
    ElMessage.info("高级参数须为 JSON 对象");
    return false;
  }
  if (pictureFields.some(key => Object.hasOwn(values, key))) {
    ElMessage.info("请通过图片选择器修改背景和示例主体");
    return false;
  }
  for (const c of [...subjectControls, { key: "captionSize", min: 24, max: 108 },
    { key: "captionY", min: 6, max: 94 },
    { key: "outline", min: 0, max: 12 }, { key: "overlay", min: 0, max: 80 }]) {
    const n = values[c.key];
    if (c.key in values && (!Number.isInteger(n) || n < c.min || n > c.max)) {
      ElMessage.info(c.key + " 应为 " + c.min + " 到 " + c.max + " 之间的整数");
      return false;
    }
  }
  if ("caption" in values && (typeof values.caption !== "string" || [...values.caption].length > 28)) {
    ElMessage.info("文案限 28 个字符");
    return false;
  }
  const updated = { ...creative.value };
  for (const key of Object.keys(advancedOriginal)) if (!(key in values)) delete updated[key];
  for (const [key, value] of Object.entries(values)) {
    if (["__proto__", "constructor", "prototype"].includes(key)) continue;
    if (JSON.stringify(value) !== JSON.stringify(advancedOriginal[key])) updated[key] = value;
  }
  creative.value = stickerSettings(updated, templateForm.style);
  resetAdvanced();
  return true;
}
function initScene(parameters, style) {
  stopUpload();
  backgroundCache = {};
  backgroundQuery.value = "";
  previewImage.value = "";
  creative.value = restoreScene(parameters, style);
  resetAdvanced();
}
const previewError = ref("");
let previewTimer;
let previewGeneration = 0;
function stopPreview() {
  clearTimeout(previewTimer);
  previewGeneration++;
  previewing.value = false;
}
watch([editorOpen, previewSubject, creative], () => {
  stopPreview();
  const generation = previewGeneration;
  previewError.value = "";
  if (templateDialog.value && !advancedDirty.value) resetAdvanced();
  const subject = previewSubject.value;
  if (!editorOpen.value || !subject ||
    (creative.value.backgroundMode !== "color" && !creative.value.backgroundImage)) {
    previewImage.value = "";
    if (editorOpen.value && subject) previewError.value = "请选择背景图片";
    return;
  }
  previewing.value = true;
  previewTimer = setTimeout(async () => {
    try {
      const result = await renderSticker(imageUrl(subject.image_path), { ...creative.value });
      if (generation === previewGeneration) previewImage.value = result;
    } catch (cause) {
      if (generation === previewGeneration) {
        previewImage.value = "";
        previewError.value = errorText(cause);
      }
    } finally {
      if (generation === previewGeneration) previewing.value = false;
    }
  }, 140);
}, { deep: true });
const templatePage = ref(1);
const templateKeyword = ref("");
const templateIndex = computed(() => templates.value.map(item => {
  const settings = restoreScene(item.parameters, item.style);
  const background = assets.value.find(asset => sameId(asset.id, settings.backgroundAssetId));
  const searchText = [item.name, item.style, settings.caption, describeBackground(settings),
    background?.name, layoutLabels[settings.layout]].join(" ");
  return { ...item, settings, searchText };
}));
const frameTemplates = computed(() => templateIndex.value.filter(item => item.settings.layout === "frame"));
const frameTemplateIds = computed(() => new Set(frameTemplates.value.map(item => item.id)));
const framePreset = computed(() => frameTemplates.value.find(item => {
  const s = item.settings;
  return !s.caption && !s.cutout && s.backgroundMode === "color" && s.subjectScale === 100 &&
    s.subjectX === 50 && s.subjectY === 50 && isBackdrop(assets.value.find(a => sameId(a.id, s.previewAssetId)));
}) || frameTemplates.value[0]);
const filteredTemplates = computed(() => {
  const items = backgroundsOnly.value && tab.value === "templates" ? frameTemplates.value : templateIndex.value;
  return items.filter(item => (!templateFavoritesOnly.value || flag(item.is_favorite))
    && contains(item.searchText, templateKeyword.value));
});
watch([templateKeyword, templateFavoritesOnly], () => { templatePage.value = 1; });
const templateCards = computed(() => filteredTemplates.value
  .slice((templatePage.value - 1) * pageSize, templatePage.value * pageSize));
const templateImages = ref({});
let cardGeneration = 0;
watch([templateCards, tab, assets], async ([cards, page]) => {
  const current = ++cardGeneration;
  templateImages.value = {};
  if (page !== "templates") return;
  for (const card of cards) {
    const subject = assets.value.find(item => sameId(card.settings.previewAssetId, item.id)) || assets.value[0];
    if (!subject) break;
    try {
      const result = await renderSticker(imageUrl(subject.image_path), card.settings);
      if (current !== cardGeneration) return;
      templateImages.value[card.id] = result;
    } catch {
      if (current !== cardGeneration) return;
    }
  }
});
onBeforeUnmount(() => { stopUpload(); stopPreview(); cardGeneration++; });
const orderedLineage = computed(() => {
  const byId = new Map(lineage.value.map((node) => [String(node.id), node]));
  const chain = [];
  let node = byId.get(String(selectedWork.value?.id));
  const visited = new Set();
  while (node && !visited.has(String(node.id))) {
    chain.unshift(node);
    visited.add(String(node.id));
    node = node.parent_work_id ? byId.get(String(node.parent_work_id)) : null;
  }
  return chain.length
    ? chain
    : [...lineage.value].sort((a, b) => Number(a.depth) - Number(b.depth));
});
watch([workKeyword, workScope], () => { workPage.value = 1; });
function setCollection(active) {
  if (active === backgroundsOnly.value) return;
  const query = { ...route.query };
  if (active) query.collection = "backgrounds";
  else delete query.collection;
  return router.replace({ path: route.path, query });
}
function toggleCollection() {
  return setCollection(!backgroundsOnly.value);
}
watch([tab, backgroundsOnly], ([page, active], [, previous]) => {
  if (!active && !previous) return;
  if (page === "assets") {
    assetPage.value = 1;
    if (active) Object.assign(filters, { keyword: "", tagIds: [], dates: [] });
  } else if (page === "works") {
    workPage.value = 1;
    if (active) workKeyword.value = "";
  } else if (page === "templates") {
    templatePage.value = 1;
    if (active) templateKeyword.value = "";
  }
});
async function toggleKeyword(word) {
  await setCollection(false);
  filters.keyword = filters.keyword === word ? "" : word;
  await nextTick();
  await searchAssets();
}
function clearFilters() {
  if (tab.value === "assets") setCollection(false);
  assetFavoritesOnly.value = false;
  Object.assign(filters, { keyword: "", tagIds: [], dates: [] });
}
function clearJobFilters() {
  jobScope.value = "all";
  Object.assign(jobFilters, { keyword: "", templateId: "", status: "", dates: [] });
}
function changeTab(value, query = {}) {
  return router.push({ path: "/studio/" + value, query });
}
let locateTimer;
async function locateRecord(section, id) {
  if (tab.value !== section || !id) return;
  const [all, rows, page, reset, search] = {
    assets: [assets, filteredAssets, assetPage, clearFilters, searchAssets],
    templates: [templates, filteredTemplates, templatePage, () => { templateKeyword.value = ""; templateFavoritesOnly.value = false; }],
    jobs: [jobs, filteredJobs, null, clearJobFilters, searchJobs],
    works: [works, filteredWorks, workPage, () => { workKeyword.value = ""; workScope.value = "all"; }],
  }[section];
  const matches = item => sameId(item.id, id);
  if (!all.value.some(matches)) return;
  if (!rows.value.some(matches) && backgroundsOnly.value) await setCollection(false);
  if (!rows.value.some(matches)) {
    reset();
    await nextTick();
    if (search) await search();
  }
  const index = rows.value.findIndex(matches);
  if (index < 0 || tab.value !== section) return;
  if (page) page.value = Math.floor(index / pageSize) + 1;
  clearTimeout(locateTimer);
  locatedId.value = id;
  await nextTick();
  studioRoot.value?.querySelector(".mf-located")?.scrollIntoView({ block: "center" });
  locateTimer = setTimeout(() => { locatedId.value = null; }, 3200);
}
onBeforeUnmount(() => clearTimeout(locateTimer));
const rankingMetric = ref("use_count");
const totalFavorites = computed(() => assets.value.reduce((sum, a) => sum + Number(a.favorite_count || 0), 0)
  + sumStats("favorite_count"));
const rankings = computed(() => {
  const key = rankingMetric.value;
  function rank(title, records, isTemplate) {
    const rows = records.map(item => ({
      id: item.id,
      name: isTemplate ? item.name + " · v" + item.version : item.name,
      value: Number(key === "use_count" && isTemplate ? item.job_count : item[key]) || 0,
    })).filter(row => row.value > 0)
      .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, "zh-CN"))
      .slice(0, 5);
    return { title, rows, max: rows[0]?.value || 1 };
  }
  return [rank("素材", assets.value, false), rank("模板版本", stats.value, true)];
});
const chartSeries = [
  { key: "success_count", label: "成功", color: "#377656" },
  { key: "pending_jobs", label: "待处理", color: "#dfaf53" },
  { key: "failed_count", label: "失败", color: "#c26659" },
];
const chartRows = computed(() => stats.value.map(row => {
  const values = {
    ...row,
    pending_jobs: Math.max(0, Number(row.job_count) - Number(row.success_count) - Number(row.failed_count)),
  };
  const summary = chartSeries.map(s => s.label + " " + values[s.key]).join("，");
  return { ...values, summary };
}).sort((a, b) => Number(b.job_count) - Number(a.job_count)));
const chartMax = computed(() => chartRows.value.reduce((n, row) => Math.max(n, Number(row.job_count)), 1));
function sumStats(key) {
  return chartRows.value.reduce((sum, row) => sum + Number(row[key] || 0), 0);
}
function percent(value) {
  return Math.min(100, Math.max(0, Number(Number(value || 0).toFixed(1))));
}
function eventLabel(value) {
  return (
    {
      created: "创建任务",
      pending: "任务待处理",
      queued: "任务待处理",
      started: "开始处理",
      running: "开始处理",
      completed: "完成创作",
      succeeded: "完成创作",
      failed: "处理失败",
    }[value] || value
  );
}

let loadVersion = 0;
async function loadAll() {
  const current = ++loadVersion;
  loading.value = true;
  error.value = "";
  try {
    const [assetRows, templateRows, jobRows, workRows, statRows, tagRows] =
      await Promise.all([
        studioApi.assets(),
        studioApi.templates(),
        studioApi.jobs(),
        studioApi.works(),
        studioApi.templateStats(),
        studioApi.tags(),
      ]);
    if (current !== loadVersion) return false;
    tags.value = tagRows;
    assets.value = assetRows;
    templates.value = templateRows;
    jobs.value = jobRows;
    works.value = workRows;
    stats.value = statRows;
    await Promise.all([searchAssets(), searchJobs()]);
    if (current !== loadVersion) return false;

    assetPage.value = Math.min(
      assetPage.value,
      Math.max(1, Math.ceil(filteredAssets.value.length / pageSize))
    );
    workPage.value = Math.min(
      workPage.value,
      Math.max(1, Math.ceil(filteredWorks.value.length / pageSize))
    );
    templatePage.value = Math.min(
      templatePage.value,
      Math.max(1, Math.ceil(filteredTemplates.value.length / pageSize))
    );
    return true;
  } catch (cause) {
    if (current === loadVersion) error.value = errorText(cause);
    return false;
  } finally {
    if (current === loadVersion) loading.value = false;
  }
}
async function toggleFavorite(kind, item) {
  if (!canCreate.value || saving.value || loading.value) return;
  const active = !flag(item.is_favorite);
  saving.value = true;
  try {
    await studioApi.setFavorite({ kind, target_id: item.id, active });
    ElMessage.success(active ? "已加入收藏" : "已取消收藏");
    const version = loadVersion;
    const rows = await (kind === "asset" ? studioApi.assets() : studioApi.templates());
    if (version !== loadVersion || !canCreate.value) return;
    if (kind === "asset") {
      assets.value = rows;
      await searchAssets();
      assetPage.value = Math.min(assetPage.value, Math.max(1, Math.ceil(filteredAssets.value.length / pageSize)));
    } else {
      templates.value = rows;
      templatePage.value = Math.min(templatePage.value, Math.max(1, Math.ceil(filteredTemplates.value.length / pageSize)));
    }
  } catch (cause) {
    ElMessage.error(errorText(cause));
  } finally {
    saving.value = false;
  }
}
async function mutate(action, successMessage, onSuccess, locateIn) {
  if (saving.value || !canCompose.value) return;
  saving.value = true;
  try {
    const saved = await action();
    ElMessage.success(successMessage);
    const redirect = onSuccess?.(saved);
    if (redirect) await redirect;
    else if (await loadAll() && locateIn) await locateRecord(locateIn, saved?.id);
  } catch (cause) {
    ElMessage.error(errorText(cause));
  } finally {
    saving.value = false;
  }
}
function removeAsset(asset) {
  if (!canMaintain.value) return;
  if (Number(asset.use_count) > 0 || jobs.value.some(job => sameId(job.asset_id, asset.id))) {
    return ElMessage.info("已有创作任务引用该素材，不能删除");
  }
  return mutate(() => studioApi.deleteAsset({ id: asset.id }), "素材已删除");
}
function openAsset(item) {
  if (!canMaintain.value) return;
  Object.keys(assetForm).forEach((key) => delete assetForm[key]);
  Object.assign(
    assetForm,
    item
      ? {
          id: item.id,
          name: item.name,
          description: item.description || "",
          image_path: item.image_path || "",
          expression: item.expression || "",
          view_angle: item.view_angle || "",
          scene: item.scene || "",
          source_id: item.source_id || "",
          source_page_url: item.source_page_url || "",
        }
      : {
          name: "",
          description: "",
          image_path: "",
          expression: "",
          view_angle: "",
          scene: "",
          source_id: "",
          source_page_url: "",
        }
  );
  assetDialog.value = true;
}
function applyImageSelection(value) {
  const asset = assets.value.find((item) => item.image_path === value);
  assetForm.source_id = asset?.source_id || "";
  assetForm.source_page_url = asset?.source_page_url || "";
}
const filePicker = ref(null);
const importing = ref(false);
async function importAsset(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file || importing.value) return;
  importing.value = true;
  try {
    const url = await prepareBackground(file);
    if (!assetDialog.value) return;
    assetForm.image_path = url;
    applyImageSelection(url);
    if (!assetForm.name) assetForm.name = file.name.replace(/\.[^.]+$/, "").slice(0, 120);
  } catch (cause) {
    ElMessage.error(errorText(cause));
  } finally {
    importing.value = false;
  }
}
function validImagePath(value) {
  if (/^data:image\/(?:jpeg|png|webp);base64,/i.test(value)) return true;
  const path = value?.trim();
  if (!path) return false;
  if (imageChoices.value.some(item => item.value === path)) return true;
  if (/^https?:\/\//i.test(path)) {
    try { return Boolean(new URL(path).hostname); } catch { return false; }
  }
  return /^(?!\/\/)(?:[^:?#]+\.(?:png|jpe?g|webp|gif|svg|avif))(?:[?#].*)?$/i.test(path);
}
function saveAsset() {
  if (importing.value) return;
  if (!canMaintain.value) return;
  if (!assetForm.name?.trim() || !assetForm.image_path?.trim())
    return ElMessage.info("填写素材名称和图片地址");
  if (
    ![assetForm.expression, assetForm.view_angle, assetForm.scene].every(
      (value) => value?.trim()
    )
  )
    return ElMessage.info("填写素材的表情、视角和场景");
  if (!validImagePath(assetForm.image_path)) return ElMessage.info("请填写有效的图片地址");
  for (const key of ["expression", "view_angle", "scene"]) {
    assetForm[key] = assetForm[key].trim();
    if ([...assetForm[key]].length > 40) return ElMessage.info("表情、视角和场景分别限 40 个字符");
  }
  if ([...assetForm.name.trim()].length > 120) return ElMessage.info("素材名称限 120 个字符");
  return mutate(
    () => studioApi.saveAsset({
      ...assetForm,
      name: assetForm.name.trim(),
      image_path: assetForm.image_path.trim(),
      source_id: assetForm.source_id || null,
      source_page_url: assetForm.source_page_url?.trim() || null,
    }),
    "素材已保存",
    () => {
      assetDialog.value = false;
    },
    "assets"
  );
}
function openTemplate(item) {
  if (!canMaintain.value) return;
  const version = item
    ? Math.max(
        ...templates.value
          .filter((row) => row.name === item.name)
          .map((row) => Number(row.version)),
        Number(item.version)
      ) + 1
    : 1;
  Object.assign(templateForm, {
    name: item?.name || "",
    version,
    style: item?.style || "",
  });
  initScene(item?.parameters ?? (backgroundsOnly.value ? { layout: "frame" } : {}), item?.style);
  templateAssetId.value = assets.value.find(a => sameId(a.id, creative.value.previewAssetId))?.id
    || (creative.value.layout === "frame" && assets.value.find(isBackdrop)?.id) || assets.value[0]?.id || "";
  templateDialog.value = true;
}
function saveTemplate() {
  if (!canMaintain.value) return;
  if (
    !templateForm.name?.trim() ||
    !Number.isInteger(templateForm.version) ||
    templateForm.version < 1
  )
    return ElMessage.info("填写模板名称和版本号");
  if ([...templateForm.name.trim()].length > 120 || [...templateForm.style.trim()].length > 60)
    return ElMessage.info("模板名称限 120 个字符，风格限 60 个字符");
  if (templates.value.some(row => row.name === templateForm.name.trim() && Number(row.version) === templateForm.version))
    return ElMessage.info("同名模板已有这个版本，请更改版本号");
  if (advancedDirty.value && !applyAdvanced()) return;
  if (!backgroundReady()) return;
  const parameters = stickerSettings({ ...creative.value, previewAssetId: templateAssetId.value }, templateForm.style);
  return mutate(
    () =>
      studioApi.saveTemplate({
        ...templateForm,
        name: templateForm.name.trim(),
        version: templateForm.version,
        parameters,
      }),
    "模板新版本已保存",
    () => {
      templateDialog.value = false;
    },
    "templates"
  );
}
function applyStickerPreset(previousParameters) {
  initScene(previousParameters ?? selectedTemplate.value?.parameters, selectedTemplate.value?.style);
}
let autoTemplate = false;
function onTemplateChange() {
  autoTemplate = false;
  applyStickerPreset();
}
function onSubjectChange() {
  if (!autoTemplate) return;
  const target = isBackdrop(selectedAsset.value)
    ? framePreset.value : templates.value.find(item => !frameTemplateIds.value.has(item.id));
  if (!target || sameId(target.id, jobForm.template_id)) return;
  const before = restoreScene(selectedTemplate.value?.parameters, selectedTemplate.value?.style);
  const fields = ["layout", "caption", "backgroundMode", "backgroundImage", "background", "overlay",
    "subjectScale", "subjectX", "subjectY", "captionY", "cutout", "textColor", "captionSize", "outline"];
  if (fields.some(key => creative.value[key] !== before[key])) return;
  jobForm.template_id = target.id;
  applyStickerPreset();
}
function openJob(asset = null, template = null, parent = null, previousParameters = null) {
  if (!canCompose.value) return;
  autoTemplate = !template && !parent && !previousParameters;
  const backdrop = asset ? isBackdrop(asset) : backgroundsOnly.value;
  const preset = template || (backdrop ? framePreset.value : templates.value.find(item => !frameTemplateIds.value.has(item.id)))
    || templates.value[0];
  Object.assign(jobForm, {
    title: parent
      ? `${parent.title} · 继续创作`
      : asset
        ? `${asset.name} · 新创作`
        : "",
    asset_id: asset?.id || "",
    template_id: preset?.id || "",
    parent_work_id: parent?.id || "",
  });
  applyStickerPreset(previousParameters);
  if (autoTemplate && backdrop && creative.value.layout !== "frame") initScene({ layout: "frame" });
  if (!jobForm.asset_id) {
    const preview = assets.value.find(a => sameId(a.id, creative.value.previewAssetId));
    const candidate = creative.value.layout === "frame" ? assets.value.find(isBackdrop)
      : assets.value.find(item => !isBackdrop(item));
    const scoped = autoTemplate && backgroundsOnly.value && tab.value === "assets"
      ? filteredAssets.value[0] : null;
    jobForm.asset_id = scoped?.id || preview?.id || candidate?.id || assets.value[0]?.id || "";
  }
  jobDialog.value = true;
}
function deriveWork(work) {
  if (!canCompose.value) return;
  workDrawer.value = false;
  const prior = jobs.value.find((item) => sameId(item.id, work.job_id));
  const asset = assets.value.find((item) => sameId(item.id, prior?.asset_id));
  const template = templates.value.find((item) =>
    sameId(item.id, prior?.template_id)
  );
  openJob(asset, template, work, prior?.parameters ?? work.parameters);
}
function retryJob(job) {
  if (!canCompose.value) return;
  openJob(
    assets.value.find((item) => sameId(item.id, job.asset_id)),
    templates.value.find((item) => sameId(item.id, job.template_id)),
    works.value.find((item) => sameId(item.id, job.parent_work_id)),
    job.parameters
  );
  jobForm.title = job.title + (flag(job.is_example) ? " · 新创作" : " · 重试");
}
function jobDraft() {
  if (!canCreate.value || !backgroundReady()) return null;
  if ([...jobForm.title.trim()].length > 160) {
    ElMessage.info("任务名称限 160 个字符");
    return null;
  }
  if (!Number.isInteger(creative.value.captionSize) || creative.value.captionSize < 24 || creative.value.captionSize > 108) {
    ElMessage.info("请填写 24 到 108 之间的整数字号");
    return null;
  }
  if (!selectedAsset.value || !selectedTemplate.value) {
    ElMessage.info("选择素材和模板版本");
    return null;
  }
  const settings = stickerSettings(creative.value, selectedTemplate.value.style);
  return {
    title: (jobForm.title.trim() || settings.caption || selectedAsset.value.name).slice(0, 160),
    asset_id: jobForm.asset_id,
    template_id: jobForm.template_id,
    parameters: settings,
    ...(jobForm.parent_work_id ? { parent_work_id: jobForm.parent_work_id } : {}),
  };
}
function saveJob() {
  const data = jobDraft();
  if (!data) return;
  return mutate(
    () => studioApi.createJob(data),
    "创作任务已建立，参数快照已保存",
    (saved) => {
      jobDialog.value = false;
      if (tab.value !== "jobs" || route.query.action) return changeTab("jobs", { job: saved.id });
    },
    "jobs"
  );
}
function generateNewJob() {
  const draft = jobDraft();
  if (draft) return generateWork(selectedAsset.value, draft.parameters, { draft });
}
function generatePendingJob(job) {
  if (!canProcess(job)) return;
  const asset = assets.value.find((item) => sameId(item.id, job.asset_id));
  const template = templates.value.find((item) => sameId(item.id, job.template_id));
  return generateWork(asset, restoreScene(job.parameters, template?.style), { jobId: job.id });
}
async function generateWork(asset, settings, { draft, jobId }) {
  if (saving.value || uploading.value || !canCreate.value) return;
  if (!asset) return ElMessage.info("任务的素材不可用");
  saving.value = true;
  try {
    const picture = await renderSticker(imageUrl(asset.image_path), settings);
    if (draft) jobId = (await studioApi.createJob(draft)).id;
    const work = await studioApi.completeJob({
      job_id: jobId,
      output_path: picture,
      note: "使用工作台生成贴纸",
    });
    jobDialog.value = false;
    await changeTab("works", { work: work.id });
    ElMessage.success("作品已生成并保存");
  } catch (cause) {
    ElMessage.error(errorText(cause));
    if (jobId) {
      jobDialog.value = false;
      if (tab.value !== "jobs" || route.query.action) await changeTab("jobs", { job: jobId });
      else if (await loadAll()) await locateRecord("jobs", jobId);
    }
  } finally {
    saving.value = false;
  }
}
function downloadPreview() {
  if (!canCompose.value || uploading.value || saving.value || !previewImage.value || previewing.value) return;
  const title = (templateDialog.value ? templateForm.name : canCreate.value && jobForm.title)
    || creative.value.caption || previewSubject.value?.name || "奶蛙贴纸";
  const link = document.createElement("a");
  link.href = previewImage.value;
  link.download = workImageFilename({ title, image_path: previewImage.value });
  document.body.appendChild(link);
  link.click();
  link.remove();
}
function isLocalWorkImage(work) {
  return /^(?:data:image\/|\/?materials\/)/i.test(work.image_path || "");
}
function workImageFilename(work) {
  const format = work.image_path.match(/^data:image\/(webp|png|jpeg)/i)?.[1]
    || work.image_path.match(/\.(webp|png|gif|jpe?g)$/i)?.[1] || "png";
  return `${work.title}.${format === "jpeg" ? "jpg" : format}`;
}
function openResult(job, mode) {
  if (!canProcess(job)) return;
  resultJob.value = job;
  resultMode.value = mode;
  Object.assign(resultForm, { output_path: "", note: "" });
  resultDialog.value = true;
}
function saveResult() {
  if (!canProcess(resultJob.value)) return;
  if (resultMode.value === "complete" && !validImagePath(resultForm.output_path))
    return ElMessage.info("请填写有效的作品图片地址");
  if (resultMode.value === "fail" && !resultForm.note?.trim())
    return ElMessage.info("填写失败原因");
  const data = { job_id: resultJob.value.id, note: resultForm.note.trim() };
  if (resultMode.value === "complete")
    data.output_path = resultForm.output_path.trim();
  return mutate(
    () =>
      resultMode.value === "complete"
        ? studioApi.completeJob(data)
        : studioApi.failJob(data),
    resultMode.value === "complete" ? "作品档案已建立" : "失败原因已记录",
    (saved) => {
      resultDialog.value = false;
      if (resultMode.value === "complete" && saved?.id) return changeTab("works", { work: saved.id });
    }
  );
}
async function openJobDetail(job) {
  selectedJob.value = job;
  jobDrawer.value = true;
  detailLoading.value = true;
  jobEvents.value = [];
  try {
    jobEvents.value = await studioApi.events(job.id);
  } catch (cause) {
    ElMessage.error(errorText(cause));
  } finally {
    detailLoading.value = false;
  }
}
async function openWork(work) {
  selectedWork.value = work;
  workDrawer.value = true;
  detailLoading.value = true;
  lineage.value = [];
  try {
    const chain = await studioApi.lineage(work.id);
    if (sameId(selectedWork.value?.id, work.id)) lineage.value = chain;
  } catch (cause) {
    ElMessage.error(errorText(cause));
  } finally {
    detailLoading.value = false;
  }
}
watch([tab, () => route.query.action, () => route.query.work, () => route.query.job,
  userRole, () => route.query.favorites, () => route.query.scope],
async ([page, action, work, job, role, favorites, scope], previous) => {
  if (previous?.[4] && role !== previous[4]) {
    resetJobSearch();
    jobs.value = works.value = lineage.value = jobEvents.value = [];
    selectedJob.value = selectedWork.value = resultJob.value = null;
    previewImage.value = "";
    Object.keys(jobForm).forEach(key => delete jobForm[key]);
    initScene(null);
    clearJobFilters();
    workKeyword.value = "";
  }
  assetFavoritesOnly.value = canCreate.value && page === "assets" && favorites === "1";
  templateFavoritesOnly.value = canCreate.value && page === "templates" && favorites === "1";
  const selected = canCreate.value && ["mine", "examples"].includes(scope) ? scope : "all";
  jobScope.value = page === "jobs" ? selected : "all";
  workScope.value = page === "works" ? selected : "all";
  locatedId.value = null;
  assetDialog.value = templateDialog.value = jobDialog.value = resultDialog.value = false;
  jobDrawer.value = workDrawer.value = false;
  if (!(await loadAll())) return;
  if (action === "create" && canCompose.value) openJob();
  if (action === "add" && canMaintain.value) {
    if (page === "assets") openAsset();
    if (page === "templates") openTemplate();
  }
  if (page === "jobs" && job) await locateRecord(page, job);
  if (page === "works" && work) {
    const target = works.value.find(item => sameId(item.id, work));
    if (target) {
      await locateRecord(page, work);
      if (tab.value === page && sameId(route.query.work, work)) await openWork(target);
    }
  }
}, { immediate: true });
onBeforeUnmount(() => { ++loadVersion; });
</script>

<style scoped>
.mf-quick-search { display: flex; flex-wrap: wrap; gap: 8px; margin: -8px 0 20px; }
.mf-quick-search button {
  cursor: pointer; padding: 5px 15px; border: 1px solid #d6e6dc; border-radius: 18px;
  background: #f6faf6; font: inherit; font-size: 13px; color: #356248;
}
.mf-quick-search button:hover { border-color: #357554; }
.mf-quick-search button[aria-pressed="true"] { background: #2c7253; border-color: #2c7253; color: white; }
.mf-query .mf-template-search { width: min(100%, 316px); }
.mf-card.mf-located { border-color: #2c7253; box-shadow: 0 0 0 3px #3d946039; }
strong.mf-located { color: #23603f; background: #e5f5df; border-radius: 4px; padding: 4px; }
.mf-version-cover {
  display: grid; place-items: center; height: 214px; background: #f4f6ef; overflow: hidden;
}
.mf-version-cover img { display: block; width: 100%; height: 214px; object-fit: contain; }
.mf-version-cover span { font-size: 22px; font-weight: 700; }
.mf-version-meta { display: flex; gap: 16px; justify-content: space-between; color: #64796d; font-size: 13px; }
.mf-version-meta span:first-child, .mf-background-chip span, .mf-thumbs span {
  overflow: hidden; min-width: 0; white-space: nowrap; text-overflow: ellipsis;
}
.mf-version-meta span:last-child { flex-shrink: 0; }
.mf-composer {
  --accent: #2c7253; --edge: #dbe5dd;
  display: grid; grid-template-columns: minmax(300px, 39%) minmax(0, 1fr); gap: 24px;
  max-height: calc(94vh - 145px); color: #314f40; font-size: 14px;
}
.mf-editor-left, .mf-editor-controls {
  min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin;
  scrollbar-color: #c9dacf transparent; padding: 2px 10px 8px 2px;
}
.mf-editor-left {
  padding: 16px; background: #f4f7f2; border-radius: 15px; display: flex;
  flex-direction: column; align-items: stretch; gap: 13px;
}
.mf-preview {
  position: relative; width: min(100%, clamp(175px, 94vh - 453px, 330px)); aspect-ratio: 1; flex: none;
  display: grid; place-items: center; margin: 0 auto; border-radius: 14px; overflow: hidden;
  box-shadow: 0 4px 16px #20473212; outline: 1px solid #2d644212;
}
.mf-preview img { width: 100%; height: 100%; display: block; object-fit: contain; }
.mf-preview.mf-frame-preview {
  width: 100%; height: clamp(165px, 94vh - 430px, 340px);
  aspect-ratio: auto; box-shadow: none; outline: 0; border-radius: 0;
}
.mf-frame-preview img { position: absolute; inset: 0; }
.mf-card-image :deep(img), .mf-drawer-cover :deep(img) { object-fit: contain; }
.mf-preview-badge, .mf-preview-message {
  background: #fffffff0; color: #355445; padding: 6px 10px; margin: 10px; border-radius: 8px; font-size: 12px;
}
.mf-preview-badge { position: absolute; bottom: 0; right: 0; }
.mf-editor-fields { display: grid; gap: 11px; }
.mf-editor-fields label {
  display: grid; grid-template-columns: 62px minmax(0, 1fr); align-items: center; gap: 8px;
  font-size: 13px; color: #425d50; min-width: 0;
}
.mf-name-version { display: grid; gap: 10px; }
.mf-editor-fields :deep(.el-input-number) { width: 100%; }
.mf-control-header, .mf-color-row, .mf-background-chip, .mf-color, .mf-segments {
  display: flex; gap: 12px; align-items: center;
}
.mf-control-header { margin: 16px 0 10px; padding-top: 14px; border-top: 1px solid var(--edge); }
.mf-control-header:first-child { margin-top: 0; padding-top: 0; border: none; }
.mf-control-header h3 { font-size: 16px; font-weight: 650; margin: 0 auto 0 0; color: #254833; }
.mf-control-header :deep(.el-checkbox) { margin: 0; }
.mf-segments { gap: 3px; padding: 3px; background: #edf3ee; border-radius: 10px; }
.mf-segments button, .mf-thumbs button, .mf-swatch {
  font-family: inherit; cursor: pointer; color: inherit; background: transparent; border: 0;
}
.mf-segments button { font-size: 13px; padding: 7px 12px; border-radius: 8px; }
.mf-segments button[aria-pressed="true"] { background: var(--accent); color: white; }
.mf-thumbs {
  margin: 8px 0; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr));
  max-height: 167px; gap: 6px; overflow-y: auto; scrollbar-width: thin;
}
.mf-thumbs button { overflow: hidden; border-radius: 9px; border: 2px solid transparent; padding: 3px; }
.mf-thumbs button:hover { background: #ecf2ea; }
.mf-thumbs button[aria-pressed="true"] { border-color: var(--accent); background: #ecf6eb; }
.mf-thumbs img { display: block; width: 100%; height: 50px; border-radius: 5px; object-fit: contain; }
.mf-thumbs span { display: block; margin-top: 3px; font-size: 12px; }
.mf-thumbs p { grid-column: 1 / -1; text-align: center; padding: 12px; }
.mf-background-chip {
  background: #f3f7f2; padding: 8px 10px; border-radius: 9px; margin-bottom: 10px; font-size: 13px;
}
.mf-background-chip img { width: 32px; height: 32px; object-fit: contain; border-radius: 6px; }
.mf-background-chip span { margin-right: auto; }
.mf-color-row { margin: 10px 0; }
.mf-color { white-space: nowrap; flex: none; gap: 8px; }
.mf-color input { width: 40px; height: 32px; border: 1px solid var(--edge); padding: 1px; background: #fff; border-radius: 7px; cursor: pointer; }
.mf-swatch { width: 28px; aspect-ratio: 1; border-radius: 50%; border: 1px solid #0001; }
.mf-swatch[aria-pressed="true"] { outline: 2px solid var(--accent); outline-offset: 2px; }
.mf-range {
  display: grid; flex: 1; align-items: center; gap: 14px; grid-template-columns: 32px 1fr 46px;
  min-height: 35px; min-width: 0; font-size: 14px;
}
.mf-range input { min-width: 0; width: 100%; cursor: pointer; accent-color: var(--accent); margin: 0; }
.mf-range output { text-align: right; font-size: 13px; color: #486756; font-variant-numeric: tabular-nums; }
.mf-advanced { border-top: 1px solid var(--edge); padding: 14px 0; margin-top: 15px; }
.mf-advanced summary { cursor: pointer; color: #466c59; }
.mf-advanced :deep(.el-textarea) { margin: 12px 0; }
.mf-advanced :deep(textarea) { font: 13px/1.5 Consolas, monospace; }
@media (max-width: 760px) {
  .mf-composer { display: block; overflow-y: auto; }
  .mf-editor-left, .mf-editor-controls { overflow: visible; padding: 10px; }
  .mf-preview { width: min(190px, 100%); }
  .mf-thumbs { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .mf-segments button { padding: 6px; }
  .mf-control-header, .mf-color-row { flex-wrap: wrap; gap: 8px; }
  .mf-swatch { width: 20px; }
  .mf-color-row :deep(.el-input) { flex: 1; }
}
.mf-edit-controls {
  display: flex;
  flex: none;
  align-items: center;
}
.mf-card-title h3 { overflow-wrap: anywhere; }
.mf-query :deep(.el-range-editor) {
  flex: 0 1 285px;
  min-width: 0;
  max-width: 100%;
}
.mf-template-picker { width: 185px; }
.mf-template-picker :deep(.el-select) { width: 100%; }
.mf-query .mf-status-picker { width: 112px; }
.mf-query :deep(.el-button + .el-button) { margin-left: 0; }
.mf-chart {
  margin: 0 0 24px;
  border: 1px solid var(--mf-border, #e0e8e1);
  padding: 22px;
  border-radius: 14px;
  color: #294734;
  font-variant-numeric: tabular-nums;
}
.mf-chart figcaption {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;
}
.mf-chart figcaption strong { margin-right: auto; }
.mf-legend { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
.mf-legend i { width: 10px; height: 10px; border-radius: 3px; }
.mf-chart-row {
  display: grid;
  grid-template-columns: minmax(85px, 23%) 1fr minmax(38px, auto);
  gap: 16px;
  align-items: center;
  margin-top: 12px;
  font-size: 14px;
}
.mf-chart-name { overflow-wrap: anywhere; }
.mf-chart-row strong { text-align: right; }
.mf-bar { display: flex; height: 15px; background: #eff4ef; border-radius: 5px; overflow: hidden; }
@media (max-width: 680px) {
  .mf-template-picker, .mf-query .mf-status-picker { width: 100%; }
  .mf-query :deep(.el-range-editor) { flex-basis: 100%; }
  .mf-chart { padding: 14px; }
  .mf-chart-row { gap: 8px; font-size: 12px; }
}
.mf-stat-note { color: #536f5e; margin: 0 0 16px; font-size: 13px; line-height: 1.65; }
.mf-scopes {
  display: inline-flex;
  gap: 4px;
  padding: 4px;
  margin-bottom: 16px;
  border-radius: 9px;
  background: #eff5ef;
}
.mf-scopes button, .mf-favorite {
  cursor: pointer;
  border: 0;
  background: none;
  border-radius: 6px;
  padding: 6px 13px;
  color: #436450;
  font: inherit;
  font-size: 13px;
}
.mf-scopes button[aria-pressed="true"] { background: #2c7253; color: white; }
.mf-scope-label {
  display: inline-block;
  margin: 2px 0 2px 7px;
  padding: 0 7px;
  line-height: 21px;
  border-radius: 6px;
  font-size: 12px;
  color: #2c7253;
  background: #e6f3ea;
}
.mf-scope-label.is-example { color: #536862; background: #f0f3f2; }
.mf-card-footer, .mf-resource-meta { flex-wrap: wrap; }
.mf-resource-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 5px;
  margin-top: 12px;
  min-height: 29px;
  font-size: 12px;
  color: #64796d;
}
.mf-favorite { padding: 5px 9px; background: #f2f6f2; }
.mf-favorite[aria-pressed="true"] { background: #fff3d8; color: #82591a; }
.mf-favorite:hover { box-shadow: inset 0 0 0 1px currentColor; }
.mf-favorite:disabled { opacity: .55; cursor: wait; }
.mf-ranking-panel .mf-toolbar { justify-content: space-between; margin-bottom: 12px; }
.mf-ranking-panel .mf-scopes { margin: 0; }
.mf-ranking-panel h3 { font-size: 17px; color: #294734; }
.mf-rankings { display: grid; gap: 15px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.mf-rank { display: grid; grid-template-columns: 18px minmax(0, 1fr) auto; gap: 10px; align-items: center; margin-top: 15px; font-size: 14px; }
.mf-rank-num { color: #6a8574; }
.mf-rank-name { text-overflow: ellipsis; white-space: nowrap; overflow: hidden; }
.mf-rank .mf-bar { height: 6px; margin-top: 5px; }
.mf-rank .mf-bar span { background: #4d8b64; border-radius: inherit; }
.mf-rankings .mf-chart:nth-child(2) .mf-bar span { background: #cb9139; }
@media (max-width: 810px) { .mf-rankings { display:block; } }
.mf-image-error {
  display: flex;
  height: 100%;
  align-items: center;
  justify-content: center;
  color: #8c998f;
}
.mf-result-title {
  color: #377657;
  font-size: 16px;
  font-weight: 600;
  margin: 0 0 23px;
}
.mf-work-heading {
  margin-top: 23px;
}
.mf-work-heading h2 {
  font-size: 22px;
}
.mf-event-message {
  font-size: 13px;
  line-height: 1.7;
  color: #75837c;
  margin-top: 7px;
}
.mf-step details {
  margin-top: 12px;
}
.mf-step summary {
  color: #377657;
  cursor: pointer;
  font-size: 12px;
}
</style>
