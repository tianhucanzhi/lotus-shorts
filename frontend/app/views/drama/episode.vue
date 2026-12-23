<template>
  <div class="studio" v-if="drama">
    <header class="studio-topbar">
      <div class="studio-topbar-main">
        <button type="button" class="studio-brand" :title="t('layout.nav.projects')" @click="navigateTo('/app')">
          <div class="studio-brand-mark">
            <img v-if="showBrandImage" :src="brandLogo" alt="莲花短剧" class="studio-brand-logo" @error="showBrandImage = false" />
            <span v-else class="studio-brand-fallback">莲</span>
          </div>
          <div class="studio-brand-text">
            <span class="studio-brand-name">莲花短剧</span>
            <span class="studio-brand-sub">Lotus Shorts</span>
          </div>
        </button>
        <button class="back-btn topbar-back" @click="navigateTo(`/drama/${dramaId}`)">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
            <line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>
          </svg>
          {{ t('episode.topbar.back') }}
        </button>
        <div class="studio-identity">
          <div class="studio-title-row">
            <h1 class="studio-title" :title="drama.title">{{ drama.title }}</h1>
            <span class="studio-episode-chip">{{ t('episode.topbar.episodeN', { n: episodeNumber }) }}</span>
          </div>
          <div class="studio-meta-row">
            <span class="studio-meta-pill">{{ currentSubStageLabel }}</span>
            <span class="studio-meta-pill is-progress">{{ pipelineProgress }}/{{ pipelineTotal }}</span>
            <span class="studio-meta-inline">{{ t('episode.topbar.meta', { roles: chars.length, shots: sbs.length }) }}</span>
          </div>
        </div>
      </div>

      <div class="studio-topbar-side">
        <div class="studio-model-picks">
          <ModelSelect
            v-if="textModelOptions.length"
            v-model="chatModel"
            :label="t('common.serviceType.text')"
            :options="textModelOptions"
            :default-label="t('episode.model.defaultWith', { model: textModelOptions[0].model })"
            :show-config="textModelMultiCfg"
          />
          <ModelSelect
            v-if="imageModelOptions.length"
            v-model="imageModel"
            :label="t('common.serviceType.image')"
            :options="imageModelOptions"
            :default-label="t('episode.model.defaultWith', { model: imageModelOptions[0].model })"
            :show-config="imageModelMultiCfg"
            :panel-width="300"
          />
          <ModelSelect
            v-if="videoModelOptions.length"
            v-model="videoModel"
            :label="t('common.serviceType.video')"
            :options="videoModelOptions"
            :default-label="t('episode.model.defaultWith', { model: videoModelOptions[0].model })"
            :show-config="videoModelMultiCfg"
            :panel-width="300"
          />
          <ModelSelect
            v-model="episodeResolution"
            :label="t('episode.topbar.resolution')"
            :options="resolutionOptions"
            hide-default
            :group-by-brand="false"
          />
        </div>
        <div class="studio-actions">
          <LocaleSwitcher />
          <button class="btn btn-icon tour-help-btn" :title="t('tour.helpTitle')" @click="startTour('episode', EPISODE_TOUR, t)">
            <CircleHelp :size="14" :stroke-width="1.8" />
          </button>
          <button class="btn btn-icon" :title="t('common.refresh')" :aria-label="t('common.refresh')" @click="refresh">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
          </button>
          <button class="btn task-drawer-trigger" @click="openTaskDrawer">
            <ListTodo :size="12" />
            {{ t('episode.topbar.tasks') }}
            <span v-if="genTaskActiveCount" class="task-drawer-badge">{{ genTaskActiveCount }}</span>
          </button>
        </div>
      </div>
    </header>

    <div class="studio-body">
    <!-- ========== LEFT SIDEBAR ========== -->
    <aside
      ref="sidebarEl"
      class="sidebar"
      :class="{
        collapsed: sidebarCollapsed,
        'is-float': isNarrowStudio,
        'is-float-placed': isNarrowStudio && !!floatPos,
        'is-float-dragging': floatDragging,
      }"
      :style="floatSidebarStyle"
    >
      <div
        v-if="isNarrowStudio"
        class="sidebar-float-handle"
        :title="t('episode.sidebar.dragHint')"
        @pointerdown="startFloatDrag"
      >
        <span class="sidebar-float-grip" aria-hidden="true" />
        <span class="sidebar-float-handle-text">{{ t('episode.sidebar.drag') }}</span>
      </div>
      <nav class="pipeline">
        <div
          v-for="section in sidebarSections"
          :key="section.id"
          :class="['pipe-section', 'is-' + sectionState(section.id)]"
        >
          <div class="pipe-section-label">
            <span v-if="sectionState(section.id) !== 'none'" class="pipe-section-state">
              <span v-if="sectionState(section.id) === 'done'" class="pipe-section-dot is-done" />
              <span v-else-if="sectionState(section.id) === 'active'" class="pipe-section-pulse" />
              <span v-else class="pipe-section-dot" />
            </span>
            <span>{{ section.label }}</span>
            <span v-if="sectionState(section.id) === 'active'" class="pipe-section-tag">{{ t('episode.sidebar.inProgress') }}</span>
          </div>
          <button
            v-for="item in section.items"
            :key="item.key"
            :class="['pipe-item pipe-item-sub', {
              active: activeSubStepKey === item.key,
              done: subStepDone(item.key),
              doing: !subStepDone(item.key) && (activeSubStepKey === item.key || sectionState(section.id) === 'active'),
            }]"
            :title="sidebarCollapsed ? item.label : undefined"
            @click="goSubStep(item.key)"
          >
            <span class="pipe-icon" :class="subStepDone(item.key) ? 'icon-done' : activeSubStepKey === item.key ? 'icon-active' : ''">
              <!-- 收起态：始终显示步骤图标，进行中用右上角小脉冲点表达 -->
              <template v-if="sidebarCollapsed">
                <component :is="item.icon" :size="12" />
                <span v-if="!subStepDone(item.key) && activeSubStepKey === item.key" class="pipe-mini-pulse" />
              </template>
              <span v-else-if="subStepDone(item.key)" class="pipe-item-dot is-done" />
              <span v-else-if="activeSubStepKey === item.key || sectionState(section.id) === 'active'" class="pipe-item-pulse" />
              <component v-else :is="item.icon" :size="11" />
            </span>
            <span
              class="pipe-status-dot"
              :class="{
                'is-done': subStepDone(item.key),
                'is-active': !subStepDone(item.key) && activeSubStepKey === item.key,
                'is-pending': !subStepDone(item.key) && activeSubStepKey !== item.key && sectionState(section.id) === 'active',
              }"
              aria-hidden="true"
            />
            <span class="pipe-copy">
              <span class="pipe-label">{{ item.label }}</span>
              <span v-if="item.desc" class="pipe-sub">{{ item.desc }}</span>
            </span>
          </button>
        </div>
      </nav>

      <!-- Bottom: 收起/展开 + Stage marquee + Refresh -->
      <div class="sidebar-bottom">
        <button
          type="button"
          class="sidebar-toggle"
          :title="t(sidebarCollapsed ? 'episode.sidebar.expand' : 'episode.sidebar.collapse')"
          @click="toggleSidebar"
        >
          <svg class="sidebar-toggle-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          <span v-if="!sidebarCollapsed">{{ t('episode.sidebar.collapse') }}</span>
        </button>
        <!-- 步骤跑马灯：四段主流程进度，当前段流动光效，点击段可跳转 -->
        <div class="sidebar-progress">
          <div class="sidebar-progress-head">
            <span class="sidebar-progress-title">{{ currentStageLabel }}</span>
            <span class="sidebar-progress-count">{{ currentMainIdx + 1 }}/{{ mainProgressSteps.length }}</span>
          </div>
          <div class="sidebar-progress-track">
            <button
              v-for="(s, i) in mainProgressSteps"
              :key="s.id"
              type="button"
              :class="['sidebar-progress-seg', { done: i < currentMainIdx || mainStageDone(s.id), current: i === currentMainIdx }]"
              :title="s.label"
              @click="goMainStage(s.id)"
            ><span class="sidebar-progress-seg-fill" /></button>
          </div>
          <div class="sidebar-progress-labels">
            <span
              v-for="(s, i) in mainProgressSteps"
              :key="s.id"
              :class="{ on: i === currentMainIdx, done: i < currentMainIdx || mainStageDone(s.id) }"
            >{{ s.label }}</span>
          </div>
        </div>
        <button class="refresh-btn" @click="refresh">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
          {{ t('episode.sidebar.refreshData') }}
        </button>
      </div>
    </aside>

    <!-- ========== MAIN CONTENT ========== -->
    <main class="main">
      <!-- ===== SCRIPT PANEL ===== -->
      <div v-if="panel === 'script'" class="content-panel">
        <!-- Step 0: Raw Content -->
        <div v-if="scriptStep === 0" class="step-editor">
          <div class="step-toolbar">
            <div class="toolbar-left">
              <div class="step-indicator">
                <span class="step-num">01</span>
                <span class="step-name">{{ t('episode.script.raw') }}</span>
              </div>
            </div>
            <div class="toolbar-right">
              <span v-if="rawLen" class="char-count">{{ t('episode.script.charCount', { n: rawLen }) }}</span>
              <button class="btn btn-sm" @click="saveRaw(); toast.success(t('episode.script.saved'))">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
                {{ t('common.save') }}
              </button>
              <button
                class="btn btn-primary btn-sm"
                :disabled="!rawLen"
                @click="goRawNext"
              >
                {{ t('episode.script.nextRewrite') }}
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/><path d="M13 18l6-6-6-6"/></svg>
              </button>
            </div>
          </div>
          <div class="raw-scope-tip">
            <span>当前为 <strong>第 {{ episodeNumber }} 集</strong> 单集工作台，请仅粘贴本集内容（建议 400～1200 字，约 1～2 分钟）。</span>
            <button type="button" class="raw-scope-link" @click="sendRawToWritersRoom(false)">手里是整本小说 / 多集全本？去 AI 编剧室智能拆集 →</button>
          </div>
          <div v-if="rawMultiEpisodeWarning && !dismissRawWarning" class="raw-multi-alert">
            <div class="rma-body">
              <div class="rma-title">
                检测到疑似整本 / 多集内容（共 {{ rawLen }} 字<template v-if="rawDetectedMarkers >= 2"> · 含 {{ rawDetectedMarkers }} 处分集/章节标记</template>）
              </div>
              <p class="rma-desc">
                这里是 <strong>第 {{ episodeNumber }} 集</strong> 的单集输入框，直接改写会导致单集时长严重超标或剧情被截断。建议一键转到「AI 编剧室 → 小说长文拆集」自动拆分为多集。
              </p>
            </div>
            <div class="rma-actions">
              <button type="button" class="btn btn-primary btn-sm" @click="sendRawToWritersRoom(true)">
                ✨ 一键带内容去智能拆集
              </button>
              <button type="button" class="btn btn-sm" @click="dismissRawWarning = true">
                仍按单集继续
              </button>
            </div>
          </div>
          <textarea
            class="fill-textarea"
            v-model="localRaw"
            :placeholder="`请仅粘贴「第 ${episodeNumber} 集」的单集剧本或故事内容（建议 400～1200 字，约 1～2 分钟）。\n\n提示：如果你手里是整本小说或多集完整剧本，直接粘贴到这里时系统会自动提醒，也可点击上方【去 AI 编剧室智能拆集】按短剧节奏自动拆分多集。`"
          />
          <div v-if="rawLen" class="step-next-bar">
            <p class="step-next-hint">{{ t('episode.script.rawNextHint') }}</p>
            <button type="button" class="btn btn-primary" @click="goRawNext">
              {{ t('episode.script.nextRewrite') }}
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/><path d="M13 18l6-6-6-6"/></svg>
            </button>
          </div>
        </div>

        <!-- Step 1: Rewrite -->
        <div v-else-if="scriptStep === 1" class="step-editor">
          <div class="step-toolbar">
            <div class="toolbar-left">
              <div class="step-indicator">
                <span class="step-num">02</span>
                <span class="step-name">{{ t('episode.script.rewrite') }}</span>
              </div>
            </div>
            <div class="toolbar-right">
              <span v-if="scriptLen" class="char-count">{{ t('episode.script.charCount', { n: scriptLen }) }}</span>
              <button v-if="epId" class="btn btn-sm" :disabled="rn" @click="openSnapshots('script')">
                <History :size="11" />
                {{ t('components.snapshot.entryScript') }}
              </button>
              <button
                v-if="scriptContent"
                type="button"
                :class="['btn btn-sm', { 'btn-primary': showEpDoctor }]"
                @click="showEpDoctor = !showEpDoctor"
              >
                <Stethoscope :size="11" />
                <span>AI 剧本医生</span>
              </button>
              <button v-if="rawContent" class="btn btn-sm" @click="skipRewrite">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/><path d="M13 18l6-6-6-6"/></svg>
                {{ t('episode.script.skipRewrite') }}
              </button>
              <button v-if="scriptContent" class="btn btn-sm" @click="doRewrite" :disabled="rn">
                <Loader2 v-if="rn && rt === 'script_rewriter'" :size="11" class="animate-spin" />
                <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>
                {{ t('episode.script.rewriteAgain') }}
              </button>
              <button
                v-if="scriptContent && !(rn && rt === 'script_rewriter')"
                class="btn btn-primary btn-sm"
                @click="goRewriteNext"
              >
                {{ t('episode.script.nextAssets') }}
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/><path d="M13 18l6-6-6-6"/></svg>
              </button>
            </div>
          </div>

          <div v-if="!scriptContent && !rn" class="step-empty">
            <div class="empty-visual">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/>
              </svg>
            </div>
            <div class="empty-title">{{ t('episode.script.emptyTitle') }}</div>
            <div class="empty-desc">{{ t('episode.script.emptyDesc') }}</div>
            <div class="step-empty-actions">
              <button class="btn btn-primary" @click="doRewrite">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
                {{ t('episode.script.startRewrite') }}
              </button>
              <button class="btn" @click="skipRewrite">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/><path d="M13 18l6-6-6-6"/></svg>
                {{ t('episode.script.skipRewrite') }}
              </button>
            </div>
          </div>
          <div v-else-if="isRewritingScript" class="step-loading">
            <Loader2 :size="24" class="animate-spin" style="color:var(--accent)" />
            <div class="loading-text">{{ t('episode.script.rewriting') }}</div>
            <div class="sb-progress-card">
              <div class="sb-pb-top">
                <span class="sb-pb-pct">{{ rewriteProgress }}%</span>
                <span class="sb-pb-meta">已耗时 {{ rewriteElapsed }}s</span>
              </div>
              <div class="sb-pb-track">
                <div class="sb-pb-fill" :style="{ width: `${rewriteProgress}%` }" />
              </div>
              <div class="sb-pb-desc">{{ rewriteStageText }}</div>
              <div class="sb-pb-steps">
                <span v-for="(st, idx) in rewriteStages" :key="idx" :class="['sb-pb-step', { done: rewriteStageIdx > idx, active: rewriteStageIdx === idx }]">
                  {{ st.short }}
                </span>
              </div>
            </div>
            <div class="sb-pb-tip">通常需要 15～40 秒，系统会自动备份旧版剧本并校验目标时长，请稍候</div>
          </div>
          <template v-else>
            <InlineDiffPopover
              v-if="epSelectedScript"
              :drama-id="dramaId"
              :selected-text="epSelectedScript"
              :full-script="localScript"
              :model="chatModelOverride()"
              :config-id="chatConfigId()"
              @accept="applyEpInlineReplace"
              @clear="clearEpScriptSelection"
            />
            <div :class="['ep-script-workspace', { 'has-doctor': showEpDoctor }]">
              <textarea
                ref="epScriptTextareaEl"
                class="fill-textarea"
                v-model="localScript"
                :placeholder="t('episode.script.scriptPlaceholder')"
                @mouseup="captureEpScriptSelection"
                @keyup="captureEpScriptSelection"
              />
              <aside v-if="showEpDoctor" class="ep-doctor-drawer">
                <ScriptDoctorPanel
                  :drama-id="dramaId"
                  :episode-number="episodeNumber"
                  :script="localScript"
                  :model="chatModelOverride()"
                  :config-id="chatConfigId()"
                  @apply-replacement="applyEpDoctorReplacement"
                />
              </aside>
            </div>
            <div v-if="scriptLen" class="step-next-bar">
              <p class="step-next-hint">{{ t('episode.script.rewriteNextHint') }}</p>
              <button type="button" class="btn btn-primary" @click="goRewriteNext">
                {{ t('episode.script.nextAssets') }}
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/><path d="M13 18l6-6-6-6"/></svg>
              </button>
            </div>
          </template>
        </div>
      </div>

      <!-- ===== PRODUCTION PANEL ===== -->
      <div v-else-if="panel === 'production'" class="content-panel">
        <!-- Guard: current production step prerequisites -->
        <div v-if="productionBlockMessage" class="step-empty" style="flex:1">
          <div class="empty-visual">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
          </div>
          <div class="empty-title">{{ t('episode.prod.notReady') }}</div>
          <div class="empty-desc">{{ productionBlockMessage }}</div>
          <button class="btn btn-primary" @click="goProductionBlockTarget">{{ productionBlockActionLabel }}</button>
        </div>

        <template v-else>
          <!-- 制作子步骤导航（资产/分镜拆分/视频生成）由左侧栏承担，顶部不再重复展示 -->
          <!-- Sub: Assets -->
          <div v-if="prodTab === 'assets'" class="prod-content">
            <div class="prod-section-bar asset-section-bar">
              <div class="asset-section-meta">
                <span class="dim" style="font-size:12px">{{ t('episode.prod.assets') }}</span>
                <span class="tag mono">{{ t('episode.prod.readyCount', { ready: assetReadyCount, total: assetTotalCount }) }}</span>
              </div>
              <div class="asset-bar-actions">
                <button
                  v-for="et in EXTRACT_TARGETS"
                  :key="et.key"
                  class="btn btn-sm asset-btn-extract"
                  :disabled="isExtracting(et.key)"
                  @click="doExtract(et.key)"
                >
                  <Loader2 v-if="isExtracting(et.key)" :size="11" class="animate-spin" />
                  <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                  <span class="asset-btn-text-full">{{ (et.key === 'characters' ? chars.length : et.key === 'scenes' ? scenes.length : propItems.length) ? t('episode.prod.reextract', { type: et.label }) : t('episode.prod.extract', { type: et.label }) }}</span>
                  <span class="asset-btn-text-short">{{ (et.key === 'characters' ? chars.length : et.key === 'scenes' ? scenes.length : propItems.length) ? t('episode.prod.reextractShort', { type: et.label }) : t('episode.prod.extractShort', { type: et.label }) }}</span>
                </button>
                <span class="asset-bar-divider" />
                <button class="btn btn-sm btn-primary asset-btn-batch-all" @click="batchAllAssetImages">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
                  <span class="asset-btn-text-full">{{ t('episode.prod.batchAll') }}<template v-if="pendingAssetBatchCount"> ({{ pendingAssetBatchCount }})</template></span>
                  <span class="asset-btn-text-short">{{ t('episode.prod.batchAllShort') }}</span>
                </button>
                <button class="btn btn-sm asset-btn-batch" @click="batchCharImages">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                  <span class="asset-btn-text-full">{{ t('episode.prod.batchChar') }}</span>
                  <span class="asset-btn-text-short">{{ t('episode.prod.batchCharShort') }}</span>
                </button>
                <button class="btn btn-sm asset-btn-batch" @click="batchSceneImages">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                  <span class="asset-btn-text-full">{{ t('episode.prod.batchScene') }}</span>
                  <span class="asset-btn-text-short">{{ t('episode.prod.batchSceneShort') }}</span>
                </button>
                <button class="btn btn-sm asset-btn-batch" @click="batchPropImages">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                  <span class="asset-btn-text-full">{{ t('episode.prod.batchProp') }}</span>
                  <span class="asset-btn-text-short">{{ t('episode.prod.batchPropShort') }}</span>
                </button>
                <span v-if="assetTotalCount > 0" class="asset-bar-divider" />
                <button v-if="assetTotalCount > 0" type="button" class="btn btn-primary btn-sm" @click="goAssetsNext">
                  {{ t('episode.prod.nextVideos') }}
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/><path d="M13 18l6-6-6-6"/></svg>
                </button>
              </div>
            </div>
            <div v-if="extractingTargets.length && !chars.length && !scenes.length && !propItems.length" class="step-loading">
              <Loader2 :size="24" class="animate-spin" style="color:var(--accent)" />
              <div class="loading-text">{{ t('episode.prod.extractingTypes', { types: extractingLabels }) }}</div>
            </div>
            <div v-else-if="!chars.length && !scenes.length && !propItems.length" class="step-empty asset-empty-state">
              <div class="empty-visual">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              </div>
              <div class="empty-title">{{ t('episode.prod.emptyTitle') }}</div>
              <div class="empty-desc">{{ t('episode.prod.emptyDesc') }}</div>
              <button class="btn btn-primary" :disabled="!!extractingTargets.length" @click="doExtractAll">
                <Loader2 v-if="extractingTargets.length" :size="13" class="animate-spin" />
                <svg v-else width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
                {{ extractingTargets.length ? t('episode.prod.extractingTypesDots', { types: extractingLabels }) : t('episode.prod.startExtract') }}
              </button>
            </div>
            <template v-else>
            <div class="asset-section-title">
              {{ t('common.role') }}
              <button class="asset-add-btn" @click="openAssetCreate('character')"><Plus :size="11" /> {{ t('common.add') }}</button>
            </div>
            <template v-if="visualChars.length">
            <div class="character-asset-grid">
              <article
                v-for="c in visualChars"
                :key="c.id"
                class="card character-asset-card"
                tabindex="0"
                role="button"
                @click="openAssetDetail('character', c)"
                @keydown.enter.prevent="openAssetDetail('character', c)"
                @keydown.space.prevent="openAssetDetail('character', c)"
              >
                <button class="asset-del-btn" :title="t('episode.asset.delChar')" @click.stop="askDeleteAsset('character', c)"><X :size="11" /></button>
                <div class="character-asset-main">
                  <div class="character-asset-overview"><div class="character-portrait">
                      <img
                        v-if="c.image_url || c.imageUrl"
                        :src="thumbOf(assetImageSrc(c))"
                        class="previewable-image"
                        loading="lazy"
                        @error="thumbFallback($event, assetImageSrc(c))"
                        @click.stop="openImageViewer(assetImageSrc(c), t('episode.asset.charImageTitle', { name: c.name }))"
                      />
                      <div v-else class="character-portrait-empty">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                      </div>
                      <span class="asset-cover-badge" :class="isPendingCharImage(c.id) ? 'is-pending' : ((c.image_url || c.imageUrl) ? 'is-ready' : '')">
                        {{ isPendingCharImage(c.id) ? t('episode.asset.portraitPending') : ((c.image_url || c.imageUrl) ? (isNarrowStudio ? t('episode.asset.ready') : t('episode.asset.portraitReady')) : t('episode.asset.portraitTodo')) }}
                      </span>
                    </div>

                    <div class="character-asset-head">
                      <div class="character-title-block">
                        <div class="character-name-row">
                          <strong class="character-name">{{ c.name }}</strong>
                          <span class="tag">{{ c.role || t('common.role') }}</span>
                          <button
                            v-if="characterHasVoiceAudio(c)"
                            type="button"
                            class="char-voice-pill is-set"
                            title="点击试听或更换角色音色"
                            @click.stop="openVoicePicker(c)"
                          >
                            <Volume2 :size="10" />
                            <span>{{ characterVoicePillLabel(c) }}</span>
                          </button>
                        </div>
                        <div class="character-visual-summary" :title="characterVisualSummary(c)">
                          <span>{{ t('episode.asset.appearance') }}{{ characterAppearanceValue(c) }}</span>
                          <span>{{ t('episode.asset.styling') }}{{ characterStylingValue(c) }}</span>
                        </div>
                      </div>
                      <div class="character-asset-actions">
                        <button class="btn btn-sm character-gen-btn" :disabled="isPendingCharImage(c.id)" @click.stop="genCharImg(c.id)">
                          <Loader2 v-if="isPendingCharImage(c.id)" :size="11" class="animate-spin" />
                          {{ isPendingCharImage(c.id) ? t('episode.asset.generating') : ((c.image_url || c.imageUrl) ? t('episode.asset.regen') : t('episode.asset.generate')) }}
                        </button>
                        <button class="btn btn-sm" :title="t('episode.asset.uploadCharImage')" :disabled="isUploadingAsset('character', c.id)" @click.stop="uploadAssetImage('character', c.id)">
                          <Loader2 v-if="isUploadingAsset('character', c.id)" :size="11" class="animate-spin" />
                          <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                          {{ t('episode.asset.upload') }}
                        </button>
                      </div>
                    </div>
                  </div>
                  <div
                    v-for="looks in [characterCardLooks(c)]"
                    v-show="looks.length > 1"
                    :key="'looks-' + c.id"
                    class="character-looks"
                    @click.stop
                  >
                    <div class="character-looks-head">
                      <span class="character-looks-label">{{ t('episode.asset.variantsTitle') }}</span>
                      <span class="character-looks-count">{{ t('episode.asset.variantsCount', { n: looks.length }) }}</span>
                    </div>
                    <div class="character-looks-wall">
                      <button
                        v-for="look in looks"
                        :key="look.key"
                        type="button"
                        class="character-look-tile"
                        :class="{ 'is-primary': look.isPrimary }"
                        :title="look.label"
                        @click.stop="openImageViewer(assetImageSrc({ imageUrl: look.imageUrl }), `${c.name} · ${look.label}`)"
                      >
                        <img
                          :src="thumbOf(assetImageSrc({ imageUrl: look.imageUrl }))"
                          loading="lazy"
                          @error="thumbFallback($event, assetImageSrc({ imageUrl: look.imageUrl }))"
                        />
                        <span>{{ look.label }}</span>
                      </button>
                    </div>
                  </div>
                  <div
                    v-if="!getCharacterVariants(c).length"
                    class="asset-final-prompt"
                    :title="c.final_prompt || c.finalPrompt || ''"
                  >
                    <span class="afp-label">{{ t('episode.asset.finalPromptTurnaround') }}</span>
                    <span :class="['afp-text', !(c.final_prompt || c.finalPrompt) && 'dim']">{{ c.final_prompt || c.finalPrompt || t('episode.asset.finalPromptAutoTurnaround') }}</span>
                  </div>
                </div>
              </article>
            </div>
            </template>

            <div class="asset-section-title">
              {{ t('common.scene') }}
              <button class="asset-add-btn" @click="openAssetCreate('scene')"><Plus :size="11" /> {{ t('common.add') }}</button>
            </div>
            <template v-if="scenes.length">
            <div class="asset-grid">
              <div
                v-for="s in scenes"
                :key="s.id"
                class="card asset-card asset-click-card"
                tabindex="0"
                role="button"
                @click="openAssetDetail('scene', s)"
                @keydown.enter.prevent="openAssetDetail('scene', s)"
                @keydown.space.prevent="openAssetDetail('scene', s)"
              >
                <button class="asset-del-btn" :title="t('episode.asset.delScene')" @click.stop="askDeleteAsset('scene', s)"><X :size="11" /></button>
                <div class="asset-cover wide">
                  <img
                    v-if="s.image_url || s.imageUrl"
                    :src="thumbOf(assetImageSrc(s))"
                    class="previewable-image"
                    loading="lazy"
                    @error="thumbFallback($event, assetImageSrc(s))"
                    @click.stop="openImageViewer(assetImageSrc(s), t('episode.asset.sceneImageTitle', { name: s.location }))"
                  />
                  <div v-else class="asset-cover-empty">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                  </div>
                  <span class="asset-cover-badge" :class="isPendingSceneImage(s.id) ? 'is-pending' : ((s.image_url || s.imageUrl) ? 'is-ready' : '')">{{ isPendingSceneImage(s.id) ? t('episode.asset.generating') : ((s.image_url || s.imageUrl) ? t('episode.asset.ready') : t('episode.asset.todo')) }}</span>
                </div>
                <div class="asset-body">
                  <div class="asset-name" :title="s.location">{{ s.location }}</div>
                  <div class="asset-meta asset-desc dim" :title="sceneDescriptionValue(s)">{{ sceneDescriptionValue(s) }}</div>
                  <div v-if="sceneLightingValue(s)" class="asset-meta asset-light dim" :title="sceneLightingValue(s)">{{ t('episode.asset.lighting') }}{{ sceneLightingValue(s) }}</div>
                  <div class="asset-meta asset-final" :class="{ dim: !(s.final_prompt || s.finalPrompt) }" :title="s.final_prompt || s.finalPrompt || ''">
                    <span class="afp-label">{{ t('episode.asset.finalPromptFixed') }}</span>
                    {{ s.final_prompt || s.finalPrompt || t('episode.asset.finalPromptAutoFixed') }}
                  </div>
                </div>
                <div class="asset-foot">
                  <span :class="['dot', (s.image_url || s.imageUrl) && 'ok', isPendingSceneImage(s.id) && 'pending']" />
                  <button class="btn btn-sm ml-auto" :title="t('episode.asset.uploadSceneImage')" :disabled="isUploadingAsset('scene', s.id)" @click.stop="uploadAssetImage('scene', s.id)">
                    <Loader2 v-if="isUploadingAsset('scene', s.id)" :size="11" class="animate-spin" />
                    <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                    {{ t('episode.asset.upload') }}
                  </button>
                  <button class="btn btn-sm" :disabled="isPendingSceneImage(s.id)" @click.stop="genSceneImg(s.id)">
                    <Loader2 v-if="isPendingSceneImage(s.id)" :size="11" class="animate-spin" />
                    {{ isPendingSceneImage(s.id) ? t('episode.asset.generating') : ((s.image_url || s.imageUrl) ? t('episode.asset.regen') : t('episode.asset.generate')) }}
                  </button>
                </div>
              </div>
            </div>
            </template>

            <div class="asset-section-title">
              {{ t('common.prop') }}
              <button class="asset-add-btn" @click="openAssetCreate('prop')"><Plus :size="11" /> {{ t('common.add') }}</button>
            </div>
            <div v-if="propItems.length" class="asset-grid">
              <div
                v-for="p in propItems"
                :key="p.id"
                class="card asset-card asset-click-card prop-card"
                tabindex="0"
                role="button"
                @click="openAssetDetail('prop', p)"
                @keydown.enter.prevent="openAssetDetail('prop', p)"
                @keydown.space.prevent="openAssetDetail('prop', p)"
              >
                <button class="asset-del-btn" :title="t('episode.asset.delProp')" @click.stop="askDeleteAsset('prop', p)"><X :size="11" /></button>
                <div class="asset-cover wide">
                  <img
                    v-if="p.image_url || p.imageUrl"
                    :src="thumbOf(assetImageSrc(p))"
                    class="previewable-image"
                    loading="lazy"
                    @error="thumbFallback($event, assetImageSrc(p))"
                    @click.stop="openImageViewer(assetImageSrc(p), t('episode.asset.propImageTitle', { name: p.name }))"
                  />
                  <div v-else class="asset-cover-empty">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
                  </div>
                  <span class="asset-cover-badge" :class="isPendingPropImage(p.id) ? 'is-pending' : ((p.image_url || p.imageUrl) ? 'is-ready' : '')">{{ isPendingPropImage(p.id) ? t('episode.asset.generating') : ((p.image_url || p.imageUrl) ? t('episode.asset.ready') : t('episode.asset.todo')) }}</span>
                </div>
                <div class="asset-body">
                  <div class="prop-name-row">
                    <span class="asset-name" :title="p.name">{{ p.name }}</span>
                    <span class="tag">{{ p.type || t('common.prop') }}</span>
                  </div>
                  <div class="asset-meta asset-desc dim" :title="p.description || ''">{{ p.description || t('episode.asset.noDescription') }}</div>
                  <div class="asset-meta asset-final" :class="{ dim: !(p.final_prompt || p.finalPrompt) }" :title="p.final_prompt || p.finalPrompt || ''">
                    <span class="afp-label">{{ t('episode.asset.finalPromptWhiteBg') }}</span>
                    {{ p.final_prompt || p.finalPrompt || t('episode.asset.finalPromptAutoWhiteBg') }}
                  </div>
                </div>
                <div class="asset-foot">
                  <span :class="['dot', (p.image_url || p.imageUrl) && 'ok', isPendingPropImage(p.id) && 'pending']" />
                  <button class="btn btn-sm ml-auto" :title="t('episode.asset.uploadPropImage')" :disabled="isUploadingAsset('prop', p.id)" @click.stop="uploadAssetImage('prop', p.id)">
                    <Loader2 v-if="isUploadingAsset('prop', p.id)" :size="11" class="animate-spin" />
                    <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                    {{ t('episode.asset.upload') }}
                  </button>
                  <button class="btn btn-sm" :disabled="isPendingPropImage(p.id)" @click.stop="genPropImg(p.id)">
                    <Loader2 v-if="isPendingPropImage(p.id)" :size="11" class="animate-spin" />
                    {{ isPendingPropImage(p.id) ? t('episode.asset.generating') : ((p.image_url || p.imageUrl) ? t('episode.asset.regen') : t('episode.asset.generate')) }}
                  </button>
                </div>
              </div>
            </div>
            <div v-else class="asset-props-empty">{{ t('episode.asset.propsEmpty') }}</div>
            </template>
            <div v-if="assetTotalCount > 0" class="step-next-bar is-in-prod">
              <p class="step-next-hint">{{ t('episode.prod.assetsNextHint') }}</p>
              <button type="button" class="btn btn-primary" @click="goAssetsNext">
                {{ t('episode.prod.nextVideos') }}
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/><path d="M13 18l6-6-6-6"/></svg>
              </button>
            </div>
          </div>

          <!-- Sub: Video Production（分镜拆分 + 视频生成 合并） -->
          <div v-if="prodTab === 'videos'" class="prod-content">
            <div class="prod-section-bar video-section-bar">
              <div class="video-section-heading">
                <span class="dim video-section-title">{{ t('episode.prod.videos') }}</span>
                <span class="tag mono">{{ t('episode.sb.segmentStat', { n: sbs.length, dur: totalDuration }) }}</span>
                <span class="tag mono" :title="t('episode.vid.aspectRatio')">{{ dramaAspectRatio }}</span>
                <span v-if="serialRelayState.running" class="serial-relay-pill">
                  <Loader2 :size="11" class="animate-spin" />
                  <span>串行首尾帧接力中：第 {{ serialRelayState.currentIndex }}/{{ serialRelayState.total }} 镜 (#{{ serialRelayState.currentShotNumber }})</span>
                  <button type="button" class="srp-stop" @click="stopSerialRelay">停止</button>
                </span>
              </div>
              <div class="video-section-actions">
                <button class="btn btn-sm" :disabled="rn" @click="doBreakdown">
                  <Loader2 v-if="rt === 'storyboard_breaker'" :size="11" class="animate-spin" />
                  <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
                  {{ sbs.length ? t('episode.sb.rebreak') : t('episode.sb.startBreak') }}
                </button>
                <button v-if="epId" class="btn btn-sm" :disabled="rn" @click="openSnapshots('storyboards')">
                  <History :size="11" />
                  {{ t('components.snapshot.entryStoryboards') }}
                </button>
                <button class="btn btn-sm" :disabled="videoPromptBatch.running || !sbs.length" @click="batchVideoPrompts">
                  <Loader2 v-if="videoPromptBatch.running" :size="11" class="animate-spin" />
                  <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
                  {{ videoPromptBatch.running ? t('episode.sb.promptProgress', { done: videoPromptBatch.completed, total: videoPromptBatch.total }) : (videoSelectMode && selectedVideoSbIds.length ? t('episode.sb.promptSelected', { n: selectedVideoSbIds.length }) : t('episode.sb.batchPrompts')) }}
                </button>
                <button v-if="recoverableVideoCount" class="btn btn-sm video-retry-failed" @click="retryFailedVideos">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
                  {{ t('episode.recovery.restoreFailed', { n: recoverableVideoCount }) }}
                </button>
                <button class="btn btn-sm" :class="{ 'is-on': videoSelectMode }" @click="toggleVideoSelectMode">
                  {{ videoSelectMode ? t('episode.vid.selectDone', { n: selectedVideoSbIds.length }) : t('episode.vid.select') }}
                </button>
                <button class="btn btn-sm" :disabled="!sbs.length" @click="batchVideos">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
                  {{ videoSelectMode && selectedVideoSbIds.length ? t('episode.vid.batchSelected', { n: selectedVideoSbIds.length }) : t('episode.vid.batchVideos') }}
                </button>
                <button v-if="sbs.length" type="button" class="btn btn-primary btn-sm" @click="goVideosNext">
                  {{ t('episode.prod.nextExport') }}
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/><path d="M13 18l6-6-6-6"/></svg>
                </button>
              </div>
            </div>
            <div v-if="isBreakingStoryboards && sbs.length" class="sb-progress-banner">
              <div class="sb-pb-top">
                <span class="sb-pb-stage">
                  <Loader2 :size="13" class="animate-spin" style="color:var(--accent)" />
                  {{ breakdownStageText }}
                </span>
                <span class="sb-pb-meta">{{ breakdownProgress }}% · 已耗时 {{ breakdownElapsed }}s</span>
              </div>
              <div class="sb-pb-track">
                <div class="sb-pb-fill" :style="{ width: `${breakdownProgress}%` }" />
              </div>
            </div>
            <div v-if="!sbs.length" class="step-empty video-task-empty-state">
              <div class="empty-visual">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><rect x="2" y="2" width="20" height="20" rx="2.5"/><line x1="7" y1="8" x2="7" y2="16"/><line x1="10" y1="8" x2="10" y2="16"/><line x1="13" y1="8" x2="13" y2="16"/></svg>
              </div>
              <div class="empty-title">{{ isBreakingStoryboards ? '正在智能拆分分镜...' : t('episode.sb.emptyTitle') }}</div>
              <div class="empty-desc">{{ isBreakingStoryboards ? breakdownStageText : t('episode.sb.emptyDesc') }}</div>
              <div class="locked-config-banner">{{ t('episode.vid.lockedModel') }}{{ effectiveVideoModelLabel }}</div>
              <div v-if="isBreakingStoryboards" class="sb-progress-card">
                <div class="sb-pb-top">
                  <span class="sb-pb-pct">{{ breakdownProgress }}%</span>
                  <span class="sb-pb-meta">已耗时 {{ breakdownElapsed }}s</span>
                </div>
                <div class="sb-pb-track">
                  <div class="sb-pb-fill" :style="{ width: `${breakdownProgress}%` }" />
                </div>
                <div class="sb-pb-steps">
                  <span v-for="(st, idx) in breakdownStages" :key="idx" :class="['sb-pb-step', { done: breakdownStageIdx > idx, active: breakdownStageIdx === idx }]">
                    {{ st.short }}
                  </span>
                </div>
              </div>
              <button v-else class="btn btn-primary" :disabled="rn" @click="doBreakdown">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
                {{ t('episode.sb.startBreak') }}
              </button>
            </div>
            <div v-else class="video-task-workbench has-player" :style="{ '--vleft': videoLeftW + 'px', '--vright': videoRightW + 'px' }">
              <section class="video-task-list">
                <div class="video-task-head">
                <div>
                  <div class="video-task-title">{{ t('episode.vid.listTitle') }}</div>
                  <div class="video-task-meta">{{ videoListFilter ? t('episode.vid.listMetaFiltered', { n: videoTaskRows.length, total: allVideoTaskRows.length }) : t('episode.vid.listMeta', { n: videoTaskRows.length }) }}</div>
                </div>
                <div class="video-task-metrics">
                  <button type="button" class="video-task-metric is-pending" :class="{ on: videoListFilter === 'pending' }" @click="toggleVideoFilter('pending')">{{ t('episode.vid.metricPending', { n: pendingVideoIds.length }) }}</button>
                  <button type="button" class="video-task-metric is-done" :class="{ on: videoListFilter === 'done' }" @click="toggleVideoFilter('done')">{{ t('episode.vid.metricDone', { n: videoTaskDoneCount }) }}</button>
                  <button type="button" class="video-task-metric is-failed" :class="{ on: videoListFilter === 'failed' }" @click="toggleVideoFilter('failed')">{{ t('episode.vid.metricFailed', { n: videoTaskFailedCount }) }}</button>
                </div>
                </div>
                <div v-if="videoSelectMode" class="shot-quick-actions video-quick-actions">
                  <button class="shot-quick-btn" @click="toggleSelectAllVideos">{{ t('episode.sb.selectAll') }}</button>
                  <button class="shot-quick-btn" @click="selectMissingVideos">{{ t('episode.vid.selectMissing') }}</button>
                  <button class="shot-quick-btn" @click="selectedVideoSbIds = []">{{ t('episode.sb.clear') }}</button>
                </div>
                <div class="video-task-table">
                <div
                  v-for="task in videoTaskRows"
                  :key="task.id"
                  :class="['video-task-row', 'is-' + videoTaskState(task.storyboard), { active: !videoSelectMode && selectedSb?.id === task.storyboard.id, 'is-selected': videoSelectMode && isVideoSbSelected(task.id) }]"
                  role="button"
                  tabindex="0"
                  @click="onVideoTaskRowClick(task.storyboard)"
                  @keydown.enter.prevent="onVideoTaskRowClick(task.storyboard)"
                  @keydown.space.prevent="onVideoTaskRowClick(task.storyboard)"
                >
                  <div class="video-task-preview">
                    <span
                      v-if="videoSelectMode"
                      class="shot-check video-task-check"
                      :class="{ on: isVideoSbSelected(task.id) }"
                    >
                      <svg v-if="isVideoSbSelected(task.id)" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    </span>
                    <video
                      v-if="hasVid(task.storyboard)"
                      :src="'/' + getVideoUrl(task.storyboard)"
                      :poster="posterOf('/' + getVideoUrl(task.storyboard)) || undefined"
                      preload="none"
                      playsinline
                      muted
                      tabindex="-1"
                    />
                    <div v-else class="video-task-empty">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
                    </div>
                    <span class="video-task-index">{{ task.index + 1 }}</span>
                  </div>
                  <div class="video-task-main">
                    <div class="video-task-line">
                      <strong class="video-task-name">{{ task.title }}</strong>
                    </div>
                    <div class="video-task-meta-line">
                      <span :class="['video-task-state', 'is-' + videoTaskState(task.storyboard)]">
                        <i :class="['dot', videoTaskState(task.storyboard) === 'done' && 'ok', videoTaskState(task.storyboard) === 'pending' && 'pending']" />{{ videoTaskStatusLabel(task.storyboard) }}
                      </span>
                      <span class="video-task-sep">·</span>
                      <span>{{ task.duration }}s</span>
                      <template v-if="task.meta">
                        <span class="video-task-sep">·</span>
                        <span class="video-task-loc truncate">{{ task.meta }}</span>
                      </template>
                    </div>
                    <div v-if="task.error" class="video-task-error" :title="task.error">
                      {{ videoErrorLabel(task.id, task.error) }}
                      <div class="flex gap-2">
                        <button class="btn btn-sm" @click.stop="copyVideoDiagnostics(task.id)">{{ t('episode.recovery.diagnostics') }}</button>
                        <button v-if="canRecoverVideo(task.id)" class="btn btn-sm" @click.stop="genVid(task.storyboard, { forceNew: true })">{{ t('episode.recovery.newGeneration') }}</button>
                      </div>
                      <div v-if="videoModerationHint(task.error)" class="video-task-error-hint">{{ videoModerationHint(task.error) }}</div>
                    </div>
                  </div>
                  <button
                    class="btn btn-icon btn-sm video-task-action"
                    :title="videoTaskActionLabel(task.storyboard)"
                    :disabled="videoTaskState(task.storyboard) === 'pending'"
                    @click.stop="genVid(task.storyboard)"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
                  </button>
                </div>
                </div>
              </section>

              <div v-if="selectedSb" class="video-task-side">
              <div class="video-main-col">
              <div class="video-main-scroll">
                <div class="video-main-grid">
                  <section class="video-inspector-section">
                    <span class="video-inspector-label">{{ t('episode.sb.descSection') }}</span>
                    <label class="field">
                      <span class="field-label">{{ t('episode.sb.descLabel') }} <span class="dim">({{ t('episode.sb.descHint') }})</span></span>
                      <textarea :value="selectedSb.description || ''" class="textarea" rows="7" @blur="updateField(selectedSb, 'description', $event.target.value)" :placeholder="t('episode.sb.descPlaceholder')" />
                    </label>
                    <label class="field">
                      <span class="field-label">{{ t('episode.sb.atmosphere') }}</span>
                      <textarea :value="selectedSb.atmosphere || ''" class="textarea" rows="2" @blur="updateField(selectedSb, 'atmosphere', $event.target.value)" :placeholder="t('episode.sb.atmospherePlaceholder')" />
                    </label>
                  </section>

                  <section class="video-inspector-section">
                    <div class="video-inspector-prompt-head">
                      <span class="video-inspector-label">{{ t('episode.ref.title') }}</span>
                      <span class="tag mono">{{ t('episode.ref.boundCount', { bound: refBindableAssets.filter(a => a.bound).length, total: refBindableAssets.length }) }}</span>
                    </div>
                    <div class="storyboard-ref-list is-embedded">
                      <template v-for="g in REF_KINDS" :key="g.kind">
                        <div v-if="refBindableAssets.filter(a => a.kind === g.kind).length" class="storyboard-ref-group">
                          <div class="storyboard-ref-group-label">{{ g.label }}</div>
                          <div
                            v-for="asset in refBindableAssets.filter(a => a.kind === g.kind)"
                            :key="asset.key"
                            :class="['storyboard-ref-item', { bound: asset.bound }]"
                            :title="asset.bound ? t('episode.ref.clickRemove') : t('episode.ref.clickAdd')"
                            @click="toggleShotBind(selectedSb, asset)"
                          >
                            <button
                              type="button"
                              class="storyboard-ref-thumb"
                              :disabled="!asset.ready"
                              @click.stop="asset.ready && openImageViewer(assetImageSrc({ imageUrl: asset.imageUrl }), `${asset.name} ${asset.typeLabel}`)"
                            >
                              <img v-if="asset.ready" :src="thumbOf(assetImageSrc({ imageUrl: asset.imageUrl }))" class="previewable-image" loading="lazy" @error="thumbFallback($event, assetImageSrc({ imageUrl: asset.imageUrl }))" />
                              <span v-else>{{ asset.kind === 'scene' ? t('episode.ref.shortScene') : asset.kind === 'prop' ? t('episode.ref.shortProp') : t('episode.ref.shortChar') }}</span>
                            </button>
                            <div class="storyboard-ref-main">
                              <span class="storyboard-ref-name">{{ asset.name }}</span>
                              <span class="storyboard-ref-meta">{{ asset.typeLabel }} · {{ asset.meta }}</span>
                              <button
                                v-if="asset.kind === 'character' && asset.hasVoice"
                                type="button"
                                :class="['storyboard-ref-voice-badge', { playing: playingRefVoiceCharId === asset.id }]"
                                :title="playingRefVoiceCharId === asset.id ? '点击停止试听' : `点击试听：${asset.voiceLabel}`"
                                @click.stop="togglePlayCharVoice(asset.id)"
                              >
                                <Volume2 :size="10" />
                                <span>{{ playingRefVoiceCharId === asset.id ? '播放中...' : asset.voiceLabel }}</span>
                              </button>
                              <span :class="['storyboard-ref-state', asset.bound && asset.ready ? 'is-ready' : '']">
                                {{ asset.bound ? (asset.ready ? t('episode.ref.usable') : t('episode.ref.notReady')) : t('episode.ref.unbound') }}
                              </span>
                              <button v-if="asset.bound && !asset.ready" type="button" class="storyboard-ref-goto" @click.stop="prodTab = 'assets'">{{ t('episode.ref.gotoGenerate') }}</button>
                              <div
                                v-if="asset.bound && asset.kind === 'character' && characterOutfitOptions(asset.id).length > 1"
                                class="storyboard-ref-outfits"
                                @click.stop
                              >
                                <span class="storyboard-ref-outfits-label">{{ t('episode.asset.pickOutfit') }}</span>
                                <div class="storyboard-ref-outfits-row">
                                  <button
                                    v-for="opt in characterOutfitOptions(asset.id)"
                                    :key="opt.key"
                                    type="button"
                                    :class="['storyboard-ref-outfit', { active: isShotOutfitSelected(selectedSb, asset.id, opt.variantId) }]"
                                    :title="opt.label"
                                    @click="setShotCharacterOutfit(selectedSb, asset.id, opt.variantId)"
                                  >
                                    <img
                                      v-if="opt.imageUrl"
                                      :src="thumbOf(assetImageSrc({ imageUrl: opt.imageUrl }))"
                                      loading="lazy"
                                      @error="thumbFallback($event, assetImageSrc({ imageUrl: opt.imageUrl }))"
                                    />
                                    <span>{{ opt.label }}</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </template>
                      <div v-if="!refBindableAssets.length" class="storyboard-ref-empty">{{ t('episode.ref.empty') }}</div>
                    </div>
                  </section>
                </div>

                  <section class="video-inspector-section">
                    <div class="video-inspector-prompt-head">
                      <span class="video-inspector-label video-inspector-label-hero">{{ t('episode.sb.videoPromptSection') }}</span>
                      <button
                        type="button"
                        class="btn btn-sm"
                        :disabled="videoPromptGeneratingIds.includes(selectedSb?.id) || videoPromptBatch.running"
                        @click="genVideoPrompt(selectedSb)"
                      >
                        <Loader2 v-if="videoPromptGeneratingIds.includes(selectedSb?.id)" :size="11" class="animate-spin" />
                        {{ (selectedSb.video_prompt || selectedSb.videoPrompt) ? t('episode.sb.regenPrompt') : t('episode.sb.aiGenerate') }}
                      </button>
                    </div>
                    <MentionTextarea
                      :model-value="selectedSb.video_prompt || selectedSb.videoPrompt || ''"
                      :options="mentionOptions"
                      :rows="10"
                      input-class="textarea video-inspector-prompt"
                      :placeholder="t('episode.inspector.videoPromptPlaceholder')"
                      @commit="v => updateField(selectedSb, 'video_prompt', v)"
                    />
                  </section>

                  <StoryboardFrameStudio
                    :storyboard="selectedSb"
                    :shot-number="selectedVideoTaskNumber"
                    :drama-id="dramaId"
                    :aspect-ratio="dramaAspectRatio"
                    :reference-images="getShotReferenceImages(selectedSb)"
                    :image-model="bareModelName(imageModel) || undefined"
                    :image-config-id="ownerConfigId(imageModelOptions, imageModel)"
                    :has-prev-shot="!!prevShotForSelected"
                    :prev-shot-ready="!!(prevShotForSelected && (hasVid(prevShotForSelected) || prevShotForSelected.last_frame_image || prevShotForSelected.lastFrameImage))"
                    :prev-shot-mismatch-hint="prevShotRelayMismatchHint"
                    @updated="onFrameStudioUpdated"
                    @preview-image="openImageViewer"
                  />
              </div>
              </div>

              <aside class="video-task-inspector">
            <aside class="video-task-player">
              <div class="video-player-head">
                <div class="video-player-head-info">
                  <div class="video-player-title">{{ t('episode.vid.playerTitle', { n: String(selectedVideoTaskNumber).padStart(2, '0') }) }}</div>
                  <span :class="['video-task-status', 'is-' + videoTaskState(selectedSb)]">
                    <span :class="['dot', videoTaskState(selectedSb) === 'done' && 'ok', videoTaskState(selectedSb) === 'pending' && 'pending']" />
                    {{ videoTaskStatusLabel(selectedSb) }}
                  </span>
                  <span v-if="selectedSb.duration" class="video-player-sub">{{ selectedSb.duration }}s</span>
                </div>
                <button
                  v-if="previewVideoUrl && !playerIsRemote"
                  class="btn btn-sm btn-primary"
                  @click="setAsMainVideo"
                >
                  {{ t('episode.vid.setMain') }}
                </button>
                <button
                  v-if="hasVid(selectedSb) && nextShotForSelected"
                  type="button"
                  class="btn btn-sm video-relay-next-btn"
                  :disabled="relayingToNext"
                  :title="`提取本镜尾帧，直接设为分镜 #${nextShotForSelected.storyboard_number || nextShotForSelected.storyboardNumber} 的首帧`"
                  @click="relayCurrentLastFrameToNext"
                >
                  <Loader2 v-if="relayingToNext" :size="11" class="animate-spin" />
                  <Link2 v-else :size="11" />
                  <span>{{ relayingToNext ? '接力中...' : '尾帧接力下一镜' }}</span>
                </button>
                <a
                  v-if="playerVideoUrl"
                  :href="playerVideoUrl"
                  :target="playerIsRemote ? '_blank' : undefined"
                  rel="noopener noreferrer"
                  download
                  class="btn btn-sm"
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                  {{ t('common.download') }}
                </a>
              </div>
              <div class="video-player-stage">
                <video
                  v-if="playerVideoUrl"
                  :key="playerVideoUrl"
                  :src="playerVideoUrl"
                  :poster="playerIsRemote ? undefined : posterOf(playerVideoUrl) || undefined"
                  @error="playerLoadFailed = true"
                  controls
                  preload="metadata"
                  playsinline
                  class="video-player-video"
                />
                <div v-else class="video-player-empty">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
                  <div class="video-player-empty-copy">
                    <div class="video-player-empty-title">{{ videoAwaitingDelivery(selectedSb) ? t('episode.recovery.awaitingDelivery') : videoTaskState(selectedSb) === 'pending' ? t('episode.vid.emptyGenerating') : t('episode.vid.emptyNoVideo') }}</div>
                    <div class="video-player-empty-desc">{{ videoAwaitingDelivery(selectedSb) || canRecoverVideo(selectedSb?.id) ? t('episode.recovery.restoreHint') : videoTaskState(selectedSb) === 'pending' ? t('episode.vid.emptyGeneratingDesc') : t('episode.vid.emptyNoVideoDesc') }}</div>
                  </div>
                  <button
                    v-if="videoTaskState(selectedSb) !== 'pending'"
                    class="btn btn-primary btn-sm video-player-empty-action"
                    @click="genVid(selectedSb)"
                  >
                    {{ videoTaskActionLabel(selectedSb) }}
                  </button>
                </div>
              </div>
              <div v-if="playerIsRemote" class="video-remote-source">
                <span>{{ t('episode.recovery.remotePreview') }}</span>
                <a :href="playerVideoUrl" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">{{ playerVideoUrl }}</a>
                <span v-if="playerLoadFailed">{{ t('episode.recovery.remoteUnavailable') }}</span>
                <button v-if="!previewVideoUrl && canRecoverVideo(selectedSb?.id)" class="btn btn-sm" @click="recoverVideo(selectedSb)">{{ t('episode.recovery.restoreDownload') }}</button>
              </div>
              <div v-if="selectedSb && hasVid(selectedSb) && selectedSbChars.length" class="video-extract-voice-bar">
                <div class="vev-top">
                  <span class="vev-label">
                    <Volume2 :size="12" />
                    <span>提取此镜人声锁定为角色音色</span>
                  </span>
                  <div class="vev-range" title="可指定角色开口说话的起止秒数，避免截入无声或背景音片段">
                    <span>截取</span>
                    <input v-model.number="extractVoiceRange.start" type="number" min="0" :max="Math.max(0, (selectedSb.duration || 15) - 1)" step="1" class="vev-sec-in" />
                    <span>s ~</span>
                    <input v-model.number="extractVoiceRange.end" type="number" min="1" :max="Math.max(15, selectedSb.duration || 15)" step="1" class="vev-sec-in" />
                    <span>s</span>
                  </div>
                </div>
                <div class="vev-chips">
                  <button
                    v-for="ch in selectedSbChars"
                    :key="ch.id"
                    type="button"
                    class="vev-chip"
                    :disabled="extractingVoiceCharId === ch.id"
                    @click="extractShotVoiceToChar(ch)"
                  >
                    <Loader2 v-if="extractingVoiceCharId === ch.id" :size="11" class="animate-spin" />
                    <span>{{ extractingVoiceCharId === ch.id ? '提取中...' : `设为「${ch.name}」音色` }}</span>
                  </button>
                </div>
              </div>
            </aside>

            <div v-if="sbVideoHistory.length" class="video-player-history">
              <div class="video-player-history-head">
                <span>{{ t('episode.vid.history') }}</span>
                <span class="video-player-history-count">{{ sbVideoHistory.length }}</span>
                <button
                  v-if="sbVideoHistory.length >= 2"
                  type="button"
                  class="btn btn-sm video-compare-btn"
                  title="并排同步播放对比不同抽卡版本，一键选定主版本"
                  @click="videoCompareOpen = true"
                >
                  <Columns2 :size="11" />
                  <span>分屏对比</span>
                </button>
              </div>
              <div class="video-player-history-list">
                <div
                  v-for="(h, idx) in sbVideoHistory"
                  :key="h.id"
                  :class="['video-history-item', { current: isCurrentVideo(h), viewing: !!previewVideoUrl && previewVideoUrl === taskVideoPath(h) }]"
                  role="button"
                  tabindex="0"
                  @click="previewHistoryVideo(h)"
                  @keydown.enter.prevent="previewHistoryVideo(h)"
                >
                  <video :src="videoSourceUrl(taskVideoPath(h))" :poster="posterOf(videoSourceUrl(taskVideoPath(h))) || undefined" preload="none" muted playsinline tabindex="-1" />
                  <span class="video-history-ver">V{{ sbVideoHistory.length - idx }}</span>
                  <span class="video-history-time">{{ formatHistoryTime(taskCreatedAt(h)) }}</span>
                  <span v-if="isCurrentVideo(h)" class="video-history-badge">{{ t('episode.vid.current') }}</span>
                  <button v-else type="button" class="video-history-del" :title="t('episode.vid.deleteRecord')" @click.stop="removeHistoryVideo(h)">×</button>
                </div>
              </div>
            </div>
                <div class="video-inspector-body">
                  <section class="video-inspector-section">
                    <div class="video-inspector-prompt-head">
                      <span class="video-inspector-label">{{ t('episode.inspector.boundRefs') }}</span>
                      <span class="tag mono">{{ boundRefAssets.length }}</span>
                    </div>
                    <div v-if="boundRefAssets.length" class="video-bound-refs">
                      <button
                        v-for="asset in boundRefAssets"
                        :key="asset.key"
                        type="button"
                        class="video-bound-ref"
                        :disabled="!asset.ready"
                        :title="`${asset.name} · ${asset.typeLabel}`"
                        @click="asset.ready && openImageViewer(assetImageSrc({ imageUrl: asset.imageUrl }), `${asset.name} ${asset.typeLabel}`)"
                      >
                        <img v-if="asset.ready" :src="thumbOf(assetImageSrc({ imageUrl: asset.imageUrl }))" :alt="asset.name" loading="lazy" @error="thumbFallback($event, assetImageSrc({ imageUrl: asset.imageUrl }))" />
                        <span v-else class="video-bound-ref-empty">{{ asset.kind === 'scene' ? t('episode.ref.shortScene') : asset.kind === 'prop' ? t('episode.ref.shortProp') : t('episode.ref.shortChar') }}</span>
                        <small>
                          {{ asset.name }}
                          <span v-if="asset.hasVoice" class="video-bound-ref-voice">{{ t('episode.asset.voiceBadge') }}</span>
                        </small>
                      </button>
                    </div>
                    <div v-else class="video-bound-refs-empty">{{ t('episode.inspector.noBoundRefs') }}</div>
                  </section>
                </div>

                <!-- 分镜时长 + 生成操作常驻底部：不随检查器内容滚动 -->
                <div class="video-inspector-footer">
                  <section class="video-inspector-section video-params-card">
                    <div class="video-param-row">
                      <span class="video-param-name">{{ t('episode.inspector.duration') }}</span>
                      <span class="video-param-control">
                        <input
                          :value="selectedSb.duration || 10"
                          type="number"
                          min="2"
                          max="30"
                          class="input video-duration-input"
                          @change="onVideoDurationChange"
                        />
                        <span class="video-param-unit">{{ t('episode.inspector.durationUnit') }}</span>
                      </span>
                    </div>
                    <div class="video-param-hint">{{ t('episode.inspector.durationHint') }}</div>
                  </section>
                  <div class="video-inspector-effective">
                    {{ t('episode.inspector.effective', { model: effectiveVideoModelLabel || t('episode.vid.defaultModel'), res: episodeResolutionShort, dur: effectiveVideoDuration }) }}
                  </div>
                  <button
                    class="btn btn-primary video-inspector-action"
                    :disabled="videoTaskState(selectedSb) === 'pending'"
                    @click="genVid(selectedSb)"
                  >
                    {{ videoTaskActionLabel(selectedSb) }}
                  </button>
                </div>
              </aside>
              </div>
              <div
                class="video-col-divider is-left"
                role="separator"
                aria-orientation="vertical"
                @pointerdown="startVideoColDrag('left', $event)"
                @dblclick="videoLeftW = VIDEO_COL_DEFAULTS.left"
              ></div>
              <div
                class="video-col-divider is-right"
                role="separator"
                aria-orientation="vertical"
                @pointerdown="startVideoColDrag('right', $event)"
                @dblclick="videoRightW = VIDEO_COL_DEFAULTS.right"
              ></div>
            </div>
            <div v-if="sbs.length" class="step-next-bar is-in-prod">
              <p class="step-next-hint">{{ t('episode.prod.videosNextHint') }}</p>
              <button type="button" class="btn btn-primary" @click="goVideosNext">
                {{ t('episode.prod.nextExport') }}
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/><path d="M13 18l6-6-6-6"/></svg>
              </button>
            </div>
          </div>

          <!-- Production Navigator -->
        </template>
      </div>

      <!-- ===== EXPORT PANEL ===== -->
      <div v-else class="content-panel">
        <div v-if="!sbs.length" class="step-empty" style="flex:1">
          <div class="empty-visual">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          </div>
          <div class="empty-title">{{ t('episode.prod.notReady') }}</div>
          <div class="empty-desc">{{ t('episode.export.notReadyDesc') }}</div>
          <button class="btn btn-primary" @click="panel = 'script'">{{ t('episode.export.gotoScript') }}</button>
        </div>
        <div v-else class="export-split">
          <div class="export-main">
            <!-- 上方:成片列表 -->
            <div class="export-section">
              <div class="export-section-head">
                <div class="export-section-heading">
                  <span class="export-section-title">{{ t('episode.export.filmList') }}</span>
                  <span class="export-section-meta dim">{{ t('episode.export.countN', { n: exportMerges.length }) }}</span>
                </div>
                <div class="export-section-actions">
                  <button
                    :class="['btn btn-sm export-done-btn', { on: exportDone }]"
                    :title="t('episode.export.markDoneTitle')"
                    @click="toggleExportDone"
                  >
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    {{ exportDone ? t('episode.export.markedDone') : t('episode.export.markDone') }}
                  </button>
                  <button class="btn btn-sm" @click="loadExportMerges">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
                    {{ t('common.refresh') }}
                  </button>
                </div>
              </div>
              <div v-if="exportMerges.length" class="export-merge-strip">
                <div
                  v-for="m in exportMerges"
                  :key="`${m.id}-${m.status}-${m.merged_url || ''}`"
                  :class="['merge-card', m.status === 'completed' && m.merged_url && 'playable']"
                  :role="m.status === 'completed' && m.merged_url ? 'button' : undefined"
                  :tabindex="m.status === 'completed' && m.merged_url ? 0 : undefined"
                  @click="m.status === 'completed' && m.merged_url && (activeMerge = m)"
                  @keydown.enter.prevent="m.status === 'completed' && m.merged_url && (activeMerge = m)"
                >
                  <div class="merge-card-thumb">
                    <video
                      v-if="m.status === 'completed' && m.merged_url"
                      :src="'/' + m.merged_url"
                      :poster="posterOf('/' + m.merged_url) || undefined"
                      preload="none"
                      muted
                      playsinline
                      tabindex="-1"
                    />
                    <div v-else :class="['merge-card-pending', m.status === 'failed' && 'is-failed']" :title="m.status === 'failed' ? m.error_msg : null">
                      <template v-if="m.status === 'failed'">
                        {{ mapError(m.error_msg, { fallback: 'episode.export.mergeFailed' }) }}
                      </template>
                      <template v-else>
                        <span>{{ mergeProgressLabel(m) }}</span>
                        <div class="merge-progress-track" aria-hidden="true">
                          <div class="merge-progress-fill" :style="{ width: `${mergeProgressOf(m)}%` }" />
                        </div>
                      </template>
                    </div>
                    <span v-if="m.status === 'completed' && m.merged_url" class="merge-card-play">
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="6 3 20 12 6 21 6 3"/></svg>
                    </span>
                  </div>
                  <div class="merge-card-meta">
                    <span class="mono">{{ formatHistoryTime(m.created_at) }}</span>
                    <span v-if="m.duration">· {{ m.duration }}s</span>
                    <div class="merge-card-actions">
                      <a
                        v-if="m.status === 'completed' && m.merged_url"
                        :href="'/' + m.merged_url"
                        download
                        class="btn btn-sm"
                        @click.stop
                      >
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                        {{ t('common.download') }}
                      </a>
                      <button
                        type="button"
                        class="btn btn-sm btn-danger"
                        :disabled="mergeDelete.loading && mergeDelete.id === m.id"
                        :title="t('episode.export.deleteFilm')"
                        @click.stop="askDeleteMerge(m)"
                      >
                        <Loader2 v-if="mergeDelete.loading && mergeDelete.id === m.id" :size="11" class="animate-spin" />
                        <X v-else :size="11" />
                        {{ t('common.delete') }}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
              <div v-else class="export-merge-empty">{{ t('episode.export.empty') }}</div>
            </div>

            <!-- 字幕与剪映草稿 -->
            <div class="export-section export-tools-section">
              <div class="export-section-head">
                <div class="export-section-heading">
                  <span class="export-section-title">{{ t('components.exportTools.title') }}</span>
                  <span class="export-section-meta dim">{{ t('components.exportTools.desc') }}</span>
                </div>
                <div class="export-section-actions">
                  <button class="btn btn-sm" :disabled="!!exportToolBusy" @click="exportSubtitles('srt')">
                    <Loader2 v-if="exportToolBusy === 'srt'" :size="11" class="animate-spin" />
                    <Download v-else :size="11" />
                    {{ t('components.exportTools.srt') }}
                  </button>
                  <button class="btn btn-sm" :disabled="!!exportToolBusy" @click="exportSubtitles('ass')">
                    <Loader2 v-if="exportToolBusy === 'ass'" :size="11" class="animate-spin" />
                    <Download v-else :size="11" />
                    {{ t('components.exportTools.ass') }}
                  </button>
                  <button
                    class="btn btn-sm btn-primary"
                    :disabled="!!exportToolBusy || !exportSelectedReadyIds.length"
                    :title="t('components.exportTools.jianyingTitle')"
                    @click="exportJianying"
                  >
                    <Loader2 v-if="exportToolBusy === 'jianying'" :size="11" class="animate-spin" />
                    <Clapperboard v-else :size="11" />
                    {{ exportToolBusy === 'jianying' ? t('components.exportTools.downloading') : t('components.exportTools.jianying') }}
                  </button>
                </div>
              </div>
            </div>

            <!-- 下方:镜头素材(可勾选) -->
            <div class="export-section export-section-grow">
              <div class="export-section-head">
                <div class="export-section-heading">
                  <span class="export-section-title">{{ t('episode.export.shotAssets') }}</span>
                  <span class="export-section-meta dim">{{ t('episode.export.shotStat', { done: shotVidCount, total: sbs.length, selected: exportSelectedReadyIds.length }) }}</span>
                </div>
                <div class="export-section-actions">
                  <button class="btn btn-sm" :disabled="!exportReadyIds.length" @click="toggleSelectAllExport">
                    {{ exportSelectedReadyIds.length === exportReadyIds.length && exportReadyIds.length ? t('episode.export.clearSelection') : t('episode.export.selectAllReady') }}
                  </button>
                  <button
                    class="btn btn-sm btn-primary"
                    :disabled="!exportSelectedReadyIds.length"
                    @click="doMerge(exportSelectedReadyIds)"
                  >
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>
                    {{ t('episode.export.mergeSelected', { n: exportSelectedReadyIds.length }) }}
                  </button>
                </div>
              </div>
              <div class="export-grid">
                <div
                  v-for="(sb, i) in sbs"
                  :key="sb.id"
                  :class="['exp-card', { selected: isExportSelected(sb.id), playable: hasVid(sb) }]"
                  :role="hasVid(sb) ? 'button' : undefined"
                  :tabindex="hasVid(sb) ? 0 : undefined"
                  @click="toggleExportSelect(sb)"
                  @keydown.enter.prevent="toggleExportSelect(sb)"
                >
                  <div class="exp-thumb">
                    <video
                      v-if="hasVid(sb)"
                      :src="'/' + getVideoUrl(sb)"
                      :poster="posterOf('/' + getVideoUrl(sb)) || undefined"
                      preload="none"
                      muted
                      playsinline
                      tabindex="-1"
                    />
                    <div v-else class="exp-thumb-empty">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
                    </div>
                    <span class="exp-thumb-index">#{{ String(i+1).padStart(2,'0') }}</span>
                    <span v-if="sb.duration" class="exp-thumb-duration">{{ sb.duration }}s</span>
                    <span
                      v-if="hasVid(sb)"
                      class="exp-play"
                      :title="t('episode.export.previewShot')"
                      @click.stop="previewShot = sb"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="6 3 20 12 6 21 6 3"/></svg>
                    </span>
                    <span v-if="hasVid(sb)" :class="['exp-check', isExportSelected(sb.id) && 'on']">
                      <svg v-if="isExportSelected(sb.id)" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    </span>
                  </div>
                  <div class="exp-row-line">
                    <span class="truncate" style="flex:1;font-size:11px">{{ sb.description || sb.title || '—' }}</span>
                    <span :class="['dot', hasVid(sb) && 'ok']" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ===== TASK DRAWER ===== -->
      <div v-if="taskDrawer" class="task-drawer-overlay" @click.self="closeTaskDrawer">
        <aside class="task-drawer" role="dialog" aria-modal="true" :aria-label="t('episode.tasks.title')">
          <header class="task-drawer-head">
            <div>
              <div class="video-task-title">{{ t('episode.tasks.title') }}</div>
              <div class="video-task-meta">{{ t('episode.tasks.meta', { n: genTaskRows.length }) }}</div>
            </div>
            <div class="task-drawer-head-actions">
              <button class="btn btn-sm" @click="loadGenTasks">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
                {{ t('common.refresh') }}
              </button>
              <button class="btn btn-ghost btn-icon" @click="closeTaskDrawer"><X :size="14" /></button>
            </div>
          </header>
          <div class="video-task-metrics task-drawer-metrics">
            <span class="video-task-metric is-pending">{{ t('episode.vid.metricPending', { n: genTaskActiveCount }) }}</span>
            <span class="video-task-metric is-done">{{ t('episode.vid.metricDone', { n: genTaskDoneCount }) }}</span>
            <span class="video-task-metric is-failed">{{ t('episode.vid.metricFailed', { n: genTaskFailedCount }) }}</span>
          </div>
          <div v-if="!genTaskRows.length" class="step-empty task-drawer-empty">
            <div class="empty-visual">
              <ListTodo :size="32" />
            </div>
            <div class="empty-title">{{ t('episode.tasks.emptyTitle') }}</div>
            <div class="empty-desc">{{ t('episode.tasks.emptyDesc') }}</div>
          </div>
          <div v-else class="video-task-table task-drawer-body">
            <div
              v-for="row in genTaskRows"
              :key="row.key"
              :class="['video-task-row', 'gen-task-row', 'is-' + genTaskStateClass(row.status)]"
            >
              <div class="video-task-preview">
                <video
                  v-if="row.previewUrl && (row.kind === 'video' || row.kind === 'merge')"
                  :src="genTaskPreviewSrc(row.previewUrl)"
                  :poster="posterOf(genTaskPreviewSrc(row.previewUrl)) || undefined"
                  controls
                  preload="none"
                  playsinline
                />
                <img
                  v-else-if="row.previewUrl"
                  :src="thumbOf(genTaskPreviewSrc(row.previewUrl))"
                  :alt="row.targetLabel"
                  loading="lazy"
                  @error="thumbFallback($event, genTaskPreviewSrc(row.previewUrl))"
                  @click="openImageViewer(genTaskPreviewSrc(row.previewUrl), row.targetLabel)"
                />
                <div v-else class="video-task-empty">
                  <Loader2 v-if="genTaskStateClass(row.status) === 'pending'" :size="18" class="animate-spin" />
                  <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
                </div>
                <span class="video-task-index">{{ genTaskKindLabel(row.kind) }}</span>
              </div>
              <div class="video-task-main">
                <div class="video-task-line gen-task-title-row">
                  <strong class="video-task-name truncate">{{ row.targetLabel }}</strong>
                  <span :class="['video-task-status', 'is-' + genTaskStateClass(row.status)]">
                    <span :class="['dot', genTaskStateClass(row.status) === 'done' && 'ok', genTaskStateClass(row.status) === 'pending' && 'pending']" />
                    {{ genTaskStatusLabel(row.status) }}
                  </span>
                </div>
                <div class="video-task-meta-line gen-task-meta-row">
                  <span v-if="row.provider || row.model" class="gen-task-chip truncate">{{ row.provider }}{{ row.model ? ' · ' + row.model : '' }}</span>
                  <span v-if="genTaskDuration(row)" class="gen-task-chip">{{ t('episode.tasks.duration', { dur: genTaskDuration(row) }) }}</span>
                  <span class="gen-task-chip is-id">#{{ row.id }}</span>
                </div>
                <div v-if="row.errorMsg" class="video-task-error" :title="row.errorMsg">
                  {{ mapError(row.errorMsg) }}
                  <div v-if="row.kind === 'video'" class="flex gap-2">
                    <button v-if="row.recoverable" class="btn btn-sm" @click.stop="recoverTask(row.id, row.storyboardId)">{{ t('episode.recovery.restore') }}</button>
                    <button class="btn btn-sm" @click.stop="copyTaskDiagnostics(row.id)">{{ t('episode.recovery.diagnostics') }}</button>
                  </div>
                  <div v-if="row.kind === 'video' && videoModerationHint(row.errorMsg)" class="video-task-error-hint">{{ videoModerationHint(row.errorMsg) }}</div>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <div v-if="assetDetail.open && assetDetail.item" class="overlay asset-detail-overlay">
        <section
          class="dialog asset-detail-dialog"
          role="dialog"
          aria-modal="true"
          :aria-label="t('episode.asset.detailTitle', { type: assetTypeLabel(assetDetail.type) })"
        >
          <header class="dialog-head asset-detail-head">
            <div class="asset-detail-title-block">
              <span class="asset-detail-kicker">{{ assetTypeLabel(assetDetail.type) }}</span>
              <h2 class="asset-detail-title">{{ assetDetailTitle(assetDetail) }}</h2>
            </div>
            <div class="asset-detail-head-actions">
              <span class="tag" v-if="assetDetail.type === 'character'">{{ assetDetail.item.role || t('common.role') }}</span>
              <span class="tag" v-else-if="assetDetail.type === 'prop'">{{ assetDetail.item.type || t('common.prop') }}</span>
              <span class="tag" v-else>{{ assetDetail.item.time || t('episode.asset.noTime') }}</span>
              <button type="button" class="btn btn-ghost btn-icon" :aria-label="t('common.close')" @click="closeAssetDetail">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
          </header>

          <div class="dialog-body asset-detail-body">
            <div class="asset-detail-shell">
              <aside class="asset-detail-preview-panel">
                <div class="asset-detail-section-title">
                  <span>{{ t('episode.asset.visualPreview') }}</span>
                  <span :class="['asset-detail-state', isAssetImagePending(assetDetail.type, assetDetail.item.id) ? 'is-pending' : (assetImageSrc(assetDetail.item) ? 'is-ready' : '')]">
                    {{ isAssetImagePending(assetDetail.type, assetDetail.item.id) ? t('episode.asset.generating') : (assetImageSrc(assetDetail.item) ? t('episode.asset.ready') : t('episode.asset.todo')) }}
                  </span>
                </div>

                <button
                  type="button"
                  class="asset-detail-media-frame"
                  :disabled="!assetImageSrc(assetDetail.item)"
                  @click.stop="openImageViewer(assetImageSrc(assetDetail.item), assetDetailImageTitle(assetDetail))"
                >
                  <img
                    v-if="assetImageSrc(assetDetail.item)"
                    :src="thumbOf(assetImageSrc(assetDetail.item))"
                    class="previewable-image"
                    @error="thumbFallback($event, assetImageSrc(assetDetail.item))"
                  />
                  <span v-else class="asset-detail-media-empty">
                    <svg v-if="assetDetail.type === 'character'" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                    <svg v-else-if="assetDetail.type === 'prop'" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
                    <svg v-else width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                  </span>
                </button>

                <div class="asset-detail-meta-row">
                  <div class="asset-detail-meta-item">
                    <span>{{ t('episode.asset.kindLabel') }}</span>
                    <strong>{{ assetDetail.type === 'character' ? t('episode.asset.charPortrait') : assetDetail.type === 'prop' ? t('common.prop') : t('episode.asset.sceneImage') }}</strong>
                  </div>
                  <div class="asset-detail-meta-item">
                    <span>{{ assetDetail.type === 'character' ? t('episode.asset.roleLabel') : assetDetail.type === 'prop' ? t('episode.asset.propTypeLabel') : t('episode.asset.timeLabel') }}</span>
                    <strong>{{ assetDetail.type === 'character' ? (assetDetail.item.role || t('common.role')) : assetDetail.type === 'prop' ? (assetDetail.item.type || t('common.prop')) : (assetDetail.item.time || t('episode.asset.noTime')) }}</strong>
                  </div>
                </div>

                <div v-if="assetDetail.type === 'character'" class="asset-variant-panel">
                  <div class="asset-variant-head">
                    <div class="asset-variant-head-text">
                      <strong>{{ t('episode.asset.variantsTitle') }}</strong>
                      <span class="dim" :title="t('episode.asset.variantsHint')">{{ t('episode.asset.variantsHintShort') }}</span>
                    </div>
                    <button
                      type="button"
                      class="btn btn-sm asset-variant-upload"
                      :disabled="!assetImageSrc(assetDetail.item) || isUploadingVariant(assetDetail.item.id)"
                      :title="assetImageSrc(assetDetail.item) ? t('episode.asset.variantsUpload') : t('episode.asset.variantsNeedPrimary')"
                      @click="uploadCharacterVariant(assetDetail.item.id)"
                    >
                      <Loader2 v-if="isUploadingVariant(assetDetail.item.id)" :size="11" class="animate-spin" />
                      <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                      {{ t('episode.asset.variantsUpload') }}
                    </button>
                  </div>

                  <div class="asset-variant-gallery">
                    <div class="asset-variant-card is-primary">
                      <button
                        type="button"
                        class="asset-variant-thumb"
                        :disabled="!assetImageSrc(assetDetail.item)"
                        @click="assetImageSrc(assetDetail.item) && openImageViewer(assetImageSrc(assetDetail.item), t('episode.asset.variantsPrimary'))"
                      >
                        <img
                          v-if="assetImageSrc(assetDetail.item)"
                          :src="thumbOf(assetImageSrc(assetDetail.item))"
                          class="previewable-image"
                          loading="lazy"
                          @error="thumbFallback($event, assetImageSrc(assetDetail.item))"
                        />
                        <span v-else class="asset-variant-empty">—</span>
                        <span class="asset-variant-badge">{{ t('episode.asset.variantsPrimary') }}</span>
                      </button>
                    </div>
                    <div
                      v-for="v in getCharacterVariants(assetDetail.item)"
                      :key="'variant-' + v.id"
                      class="asset-variant-card"
                      :class="{ 'is-pending': isPendingVariant(v.id) }"
                    >
                      <button
                        type="button"
                        class="asset-variant-thumb"
                        :disabled="!(v.image_url || v.imageUrl) && !isPendingVariant(v.id)"
                        @click="(v.image_url || v.imageUrl) && openImageViewer(assetImageSrc(v), v.label || t('episode.asset.variantsTitle'))"
                      >
                        <Loader2 v-if="isPendingVariant(v.id)" :size="14" class="animate-spin" />
                        <img
                          v-else-if="v.image_url || v.imageUrl"
                          :src="thumbOf(assetImageSrc(v))"
                          class="previewable-image"
                          loading="lazy"
                          @error="thumbFallback($event, assetImageSrc(v))"
                        />
                        <span v-else class="asset-variant-empty">…</span>
                        <span class="asset-variant-badge">{{ v.label || t('episode.asset.variantsTitle') }}</span>
                      </button>
                      <div class="asset-variant-actions">
                        <button
                          type="button"
                          class="asset-variant-action"
                          :disabled="!(v.image_url || v.imageUrl)"
                          :title="t('episode.asset.variantsSetPrimary')"
                          @click="setVariantAsPrimary(assetDetail.item.id, v.id)"
                        >{{ t('episode.asset.variantsSetPrimary') }}</button>
                        <button
                          type="button"
                          class="asset-variant-action is-danger"
                          :disabled="isPendingVariant(v.id)"
                          :title="t('episode.asset.variantsDelete')"
                          @click="deleteCharacterVariant(assetDetail.item.id, v.id)"
                        >{{ t('episode.asset.variantsDelete') }}</button>
                      </div>
                    </div>
                  </div>

                  <p v-if="!getCharacterVariants(assetDetail.item).length" class="asset-variant-empty-hint">{{ t('episode.asset.variantsEmpty') }}</p>

                  <div class="asset-variant-presets-block">
                    <div v-if="imageModelOptions.length" class="asset-variant-model">
                      <ModelSelect
                        v-model="variantImageModel"
                        :label="t('episode.asset.variantsModel')"
                        :options="imageModelOptions"
                        :default-label="t('episode.asset.variantsModelFollow', { model: effectiveImageModelLabel })"
                        :show-config="imageModelMultiCfg"
                        :panel-width="300"
                      />
                    </div>
                    <span class="asset-variant-presets-label">{{ t('episode.asset.variantsOneClick') }}</span>
                    <div class="asset-variant-presets">
                      <button
                        v-for="p in OUTFIT_PRESET_KEYS"
                        :key="p.key"
                        type="button"
                        class="asset-variant-chip"
                        :disabled="!assetImageSrc(assetDetail.item) || isPendingVariantPreset(assetDetail.item.id, p.key)"
                        :title="assetImageSrc(assetDetail.item) ? p.label : t('episode.asset.variantsNeedPrimary')"
                        @click="generateCharacterVariant(assetDetail.item.id, p.key)"
                      >
                        <Loader2 v-if="isPendingVariantPreset(assetDetail.item.id, p.key)" :size="11" class="animate-spin" />
                        {{ p.label }}
                      </button>
                      <button
                        type="button"
                        class="asset-variant-chip is-custom"
                        :disabled="!assetImageSrc(assetDetail.item) || isPendingVariantPreset(assetDetail.item.id, 'custom')"
                        :title="assetImageSrc(assetDetail.item) ? t('episode.asset.variantsCustom') : t('episode.asset.variantsNeedPrimary')"
                        @click="openCustomVariantDialog(assetDetail.item.id)"
                      >{{ t('episode.asset.variantsCustom') }}</button>
                    </div>
                  </div>
                </div>
              </aside>

              <section class="asset-detail-editor-panel">
                <div class="asset-detail-section-title">
                  <span>{{ t('episode.asset.editInfo') }}</span>
                  <span class="dim">{{ assetDetail.type === 'character' ? t('episode.asset.editHintChar') : assetDetail.type === 'prop' ? t('episode.asset.editHintProp') : t('episode.asset.editHintScene') }}</span>
                </div>

                <div v-if="assetDetail.type === 'prop'" class="asset-detail-edit-grid asset-detail-edit-grid--prop">
                  <label class="asset-detail-edit-field">
                    <span>{{ t('episode.asset.appearanceOfObject') }}</span>
                    <textarea
                      v-model="assetDetailDraft.description"
                      class="textarea asset-detail-textarea"
                      rows="6"
                      :placeholder="t('episode.asset.appearancePlaceholder')"
                    />
                  </label>
                </div>

                <div v-else :class="['asset-detail-edit-grid', `asset-detail-edit-grid--${assetDetail.type}`]">
                  <label v-if="assetDetail.type === 'character'" class="asset-detail-edit-field">
                    <span>{{ t('episode.asset.appearanceField') }}</span>
                    <textarea
                      v-model="assetDetailDraft.appearance"
                      class="textarea asset-detail-textarea"
                      rows="6"
                      :placeholder="t('episode.asset.appearanceFieldPlaceholder')"
                    />
                  </label>
                  <label v-if="assetDetail.type === 'character'" class="asset-detail-edit-field">
                    <span>{{ t('episode.asset.stylingField') }}</span>
                    <textarea
                      v-model="assetDetailDraft.styling"
                      class="textarea asset-detail-textarea"
                      rows="6"
                      :placeholder="t('episode.asset.stylingFieldPlaceholder')"
                    />
                  </label>
                  <label v-if="assetDetail.type === 'scene'" class="asset-detail-edit-field">
                    <span>{{ t('episode.asset.sceneDescField') }}</span>
                    <textarea
                      v-model="assetDetailDraft.prompt"
                      class="textarea asset-detail-textarea"
                      rows="5"
                      :placeholder="t('episode.asset.sceneDescPlaceholder')"
                    />
                  </label>
                  <label v-if="assetDetail.type === 'scene'" class="asset-detail-edit-field">
                    <span>{{ t('episode.asset.sceneLightField') }}</span>
                    <textarea
                      v-model="assetDetailDraft.lighting"
                      class="textarea asset-detail-textarea"
                      rows="5"
                      :placeholder="t('episode.asset.sceneLightPlaceholder')"
                    />
                  </label>
                </div>

                <div class="asset-ref-panel">
                  <div class="asset-detail-section-title">
                    <span>{{ t('episode.asset.refImageTitle') }}</span>
                    <span class="dim">{{ t('episode.asset.refImageHint') }}</span>
                  </div>
                  <div class="asset-ref-row">
                    <button
                      v-if="assetRefImageSrc(assetDetail.item)"
                      type="button"
                      class="asset-ref-thumb"
                      @click="openImageViewer(assetRefImageSrc(assetDetail.item), t('episode.asset.refImageTitle'))"
                    >
                      <img
                        :src="thumbOf(assetRefImageSrc(assetDetail.item))"
                        class="previewable-image"
                        loading="lazy"
                        @error="thumbFallback($event, assetRefImageSrc(assetDetail.item))"
                      />
                    </button>
                    <div v-else class="asset-ref-empty">{{ t('episode.asset.refImageEmpty') }}</div>
                    <div class="asset-ref-actions">
                      <button
                        class="btn btn-sm"
                        :disabled="isUploadingAssetRef(assetDetail.type, assetDetail.item.id)"
                        @click="uploadAssetRefImage(assetDetail.type, assetDetail.item.id)"
                      >
                        <Loader2 v-if="isUploadingAssetRef(assetDetail.type, assetDetail.item.id)" :size="11" class="animate-spin" />
                        {{ assetRefImageSrc(assetDetail.item) ? t('episode.asset.refImageReplace') : t('episode.asset.refImageUpload') }}
                      </button>
                      <button
                        v-if="assetRefImageSrc(assetDetail.item)"
                        class="btn btn-ghost btn-sm"
                        :disabled="isUploadingAssetRef(assetDetail.type, assetDetail.item.id)"
                        @click="clearAssetRefImage(assetDetail.type, assetDetail.item.id)"
                      >{{ t('episode.asset.refImageClear') }}</button>
                    </div>
                  </div>
                </div>

                <div v-if="assetDetail.type === 'character'" class="asset-ref-panel asset-voice-panel">
                  <div class="asset-detail-section-title">
                    <span>{{ t('episode.asset.voiceTitle') }}</span>
                    <span class="dim">{{ t('episode.asset.voiceHint') }}</span>
                  </div>
                  <div class="asset-ref-row">
                    <div v-if="characterRefAudioSrc(assetDetail.item)" class="asset-voice-player">
                      <audio :src="characterRefAudioSrc(assetDetail.item)" controls preload="metadata" />
                    </div>
                    <div v-else class="asset-ref-empty">{{ t('episode.asset.voiceEmpty') }}</div>
                    <div class="asset-ref-actions">
                      <button
                        type="button"
                        class="btn btn-primary btn-sm"
                        @click="openVoicePicker(assetDetail.item)"
                      >
                        <Volume2 :size="11" />
                        <span>从内置音色库挑选</span>
                      </button>
                      <button
                        class="btn btn-sm"
                        :disabled="isUploadingCharVoice(assetDetail.item.id)"
                        @click="uploadCharacterRefAudio(assetDetail.item.id)"
                      >
                        <Loader2 v-if="isUploadingCharVoice(assetDetail.item.id)" :size="11" class="animate-spin" />
                        {{ characterRefAudioSrc(assetDetail.item) ? t('episode.asset.voiceReplace') : t('episode.asset.voiceUpload') }}
                      </button>
                      <button
                        v-if="characterRefAudioSrc(assetDetail.item)"
                        class="btn btn-ghost btn-sm"
                        :disabled="isUploadingCharVoice(assetDetail.item.id)"
                        @click="clearCharacterRefAudio(assetDetail.item.id)"
                      >{{ t('episode.asset.voiceClear') }}</button>
                    </div>
                  </div>
                  <label class="asset-detail-edit-field">
                    <span>{{ t('episode.asset.voiceStyleField') }}</span>
                    <textarea
                      v-model="assetDetailDraft.voiceStyle"
                      class="input"
                      rows="2"
                      :placeholder="t('episode.asset.voiceStylePlaceholder')"
                    />
                  </label>
                </div>

              </section>
            </div>

            <section class="asset-detail-prompt-panel">
              <div class="asset-detail-section-title">
                <span>{{ assetDetail.type === 'character' ? t('episode.asset.finalPromptTurnaround') : assetDetail.type === 'scene' ? t('episode.asset.finalPromptFixed') : t('episode.asset.finalPromptWhiteBg') }}</span>
                <div class="asset-detail-prompt-head-actions">
                  <button
                    class="btn btn-sm"
                    :disabled="isGeneratingPrompt(assetDetail.type, assetDetail.item.id) || isAssetImagePending(assetDetail.type, assetDetail.item.id)"
                    @click="genAssetFinalPrompt"
                  >
                    <Loader2 v-if="isGeneratingPrompt(assetDetail.type, assetDetail.item.id)" :size="11" class="animate-spin" />
                    {{ isGeneratingPrompt(assetDetail.type, assetDetail.item.id) ? t('episode.asset.generating') : (assetFinalPrompt ? t('episode.asset.regenPrompt') : t('episode.asset.genPrompt')) }}
                  </button>
                  <span :class="['asset-detail-state', assetFinalPrompt && 'is-ready']">
                    {{ assetFinalPrompt ? t('episode.asset.ready') : t('episode.asset.todo') }}
                  </span>
                  <button
                    v-if="assetPromptDraft"
                    class="btn btn-ghost btn-sm asset-detail-copy-btn"
                    @click="copyAssetFinalPrompt"
                  >
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                    {{ t('common.copy') }}
                  </button>
                </div>
              </div>
              <textarea
                :value="assetPromptDraft"
                @input="onAssetPromptInput"
                class="textarea asset-detail-prompt-textarea"
                rows="5"
                :placeholder="assetDetail.type === 'character'
                  ? t('episode.asset.promptPlaceholderChar')
                  : assetDetail.type === 'scene'
                    ? t('episode.asset.promptPlaceholderScene')
                    : t('episode.asset.promptPlaceholderProp')"
              />
              <p class="asset-detail-prompt-hint">
                {{ assetDetail.type === 'character'
                  ? t('episode.asset.promptHintChar')
                  : assetDetail.type === 'scene'
                    ? t('episode.asset.promptHintScene')
                    : t('episode.asset.promptHintProp') }}
              </p>
            </section>
          </div>

          <footer class="dialog-foot asset-detail-foot">
            <div class="asset-detail-secondary-actions">
              <button class="btn btn-danger" @click="askDeleteAsset(assetDetail.type, assetDetail.item)">{{ t('common.delete') }}</button>
              <button class="btn" @click="closeAssetDetail">{{ t('common.close') }}</button>
            </div>
            <div class="asset-detail-primary-actions">
              <button
                class="btn"
                :disabled="isUploadingAsset(assetDetail.type, assetDetail.item.id)"
                @click="uploadAssetImage(assetDetail.type, assetDetail.item.id)"
              >
                <Loader2 v-if="isUploadingAsset(assetDetail.type, assetDetail.item.id)" :size="11" class="animate-spin" />
                <svg v-else width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                {{ t('episode.asset.uploadImage') }}
              </button>
              <button
                v-if="assetDetail.type === 'character'"
                class="btn"
                :disabled="isPendingCharImage(assetDetail.item.id)"
                @click="genCharImg(assetDetail.item.id)"
              >
                {{ isPendingCharImage(assetDetail.item.id) ? t('episode.asset.generating') : (assetImageSrc(assetDetail.item) ? t('episode.asset.regenPortrait') : t('episode.asset.genPortrait')) }}
              </button>
              <button
                v-else-if="assetDetail.type === 'scene'"
                class="btn"
                :disabled="isPendingSceneImage(assetDetail.item.id)"
                @click="genSceneImg(assetDetail.item.id)"
              >
                {{ isPendingSceneImage(assetDetail.item.id) ? t('episode.asset.generating') : (assetImageSrc(assetDetail.item) ? t('episode.asset.regenScene') : t('episode.asset.genScene')) }}
              </button>
              <button
                v-else-if="assetDetail.type === 'prop'"
                class="btn"
                :disabled="isPendingPropImage(assetDetail.item.id)"
                @click="genPropImg(assetDetail.item.id)"
              >
                {{ isPendingPropImage(assetDetail.item.id) ? t('episode.asset.generating') : (assetImageSrc(assetDetail.item) ? t('episode.asset.regenProp') : t('episode.asset.genProp')) }}
              </button>
              <button class="btn btn-primary" :disabled="savingAssetDetail" @click="saveAssetDetail">
                <Loader2 v-if="savingAssetDetail" :size="12" class="animate-spin" />
                {{ t('episode.asset.saveChanges') }}
              </button>
            </div>
          </footer>
        </section>
      </div>

      <div v-if="imageViewer.open && imageViewer.src" class="overlay image-viewer-overlay" @click.self="closeImageViewer">
        <div class="dialog image-viewer-dialog">
          <div class="image-viewer-head">
            <div class="image-viewer-title">{{ imageViewer.title || t('episode.viewer.imagePreview') }}</div>
            <button class="btn btn-ghost btn-icon" @click="closeImageViewer">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <div class="image-viewer-body">
            <img :src="imageViewer.src" :alt="imageViewer.title || t('episode.viewer.imagePreview')" class="image-viewer-img" />
          </div>
        </div>
      </div>

      <div v-if="previewShot" class="overlay image-viewer-overlay" @click.self="previewShot = null">
        <div class="dialog image-viewer-dialog merge-viewer-dialog">
          <div class="image-viewer-head">
            <div class="image-viewer-title">{{ t('episode.export.shotPreview', { n: shotNumberOf(previewShot) }) }}</div>
            <span v-if="previewShot.duration" class="dim" style="font-size:11px">{{ previewShot.duration }}s</span>
            <a :href="'/' + getVideoUrl(previewShot)" download class="btn btn-sm" style="margin-left:auto">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              {{ t('common.download') }}
            </a>
            <button class="btn btn-ghost btn-icon" @click="previewShot = null">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <div class="merge-viewer-body">
            <video
              :key="previewShot.id"
              :src="'/' + getVideoUrl(previewShot)"
              controls
              autoplay
              playsinline
              class="merge-viewer-video"
            />
          </div>
        </div>
      </div>

      <div v-if="activeMerge" class="overlay image-viewer-overlay" @click.self="activeMerge = null">
        <div class="dialog image-viewer-dialog merge-viewer-dialog">
          <div class="image-viewer-head">
            <div class="image-viewer-title">{{ t('episode.viewer.filmPreview') }}</div>
            <span class="dim" style="font-size:11px">{{ formatHistoryTime(activeMerge.created_at) }}<template v-if="activeMerge.duration"> · {{ activeMerge.duration }}s</template></span>
            <a :href="'/' + activeMerge.merged_url" download class="btn btn-sm" style="margin-left:auto">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              {{ t('episode.viewer.downloadFilm') }}
            </a>
            <button class="btn btn-ghost btn-icon" @click="activeMerge = null">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
          <div class="merge-viewer-body">
            <video
              :key="activeMerge.id"
              :src="'/' + activeMerge.merged_url"
              controls
              autoplay
              playsinline
              class="merge-viewer-video"
            />
          </div>
        </div>
      </div>

      <div v-if="assetCreate.open" class="overlay">
        <div class="dialog asset-create-dialog">
          <header class="dialog-head">
            <h2 class="dialog-title">{{ t('episode.create.title', { type: assetCreateTypeLabel }) }}</h2>
            <button type="button" class="btn btn-ghost btn-icon dialog-close" :aria-label="t('common.close')" @click="assetCreate.open = false">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </header>
          <div class="dialog-body asset-create-body">
            <template v-if="assetCreate.type === 'character'">
              <label class="field"><span class="field-label">{{ t('episode.create.name') }}</span><input v-model="assetCreateDraft.name" class="input" :placeholder="t('episode.create.namePlaceholderChar')" /></label>
              <label class="field"><span class="field-label">{{ t('episode.create.roleField') }}</span><input v-model="assetCreateDraft.role" class="input" :placeholder="t('episode.create.rolePlaceholder')" /></label>
              <label class="field"><span class="field-label">{{ t('episode.asset.appearanceField') }}</span><textarea v-model="assetCreateDraft.appearance" class="textarea" rows="3" :placeholder="t('episode.create.appearancePlaceholder')" /></label>
              <label class="field"><span class="field-label">{{ t('episode.asset.stylingField') }}</span><textarea v-model="assetCreateDraft.styling" class="textarea" rows="2" :placeholder="t('episode.create.stylingPlaceholder')" /></label>
            </template>
            <template v-else-if="assetCreate.type === 'scene'">
              <label class="field"><span class="field-label">{{ t('episode.create.location') }}</span><input v-model="assetCreateDraft.location" class="input" :placeholder="t('episode.create.locationPlaceholder')" /></label>
              <label class="field"><span class="field-label">{{ t('episode.create.time') }}</span><input v-model="assetCreateDraft.time" class="input" :placeholder="t('episode.create.timePlaceholder')" /></label>
              <label class="field"><span class="field-label">{{ t('episode.asset.sceneDescField') }}</span><textarea v-model="assetCreateDraft.prompt" class="textarea" rows="3" :placeholder="t('episode.create.sceneDescPlaceholder')" /></label>
              <label class="field"><span class="field-label">{{ t('episode.asset.sceneLightField') }}</span><input v-model="assetCreateDraft.lighting" class="input" :placeholder="t('episode.create.lightPlaceholder')" /></label>
            </template>
            <template v-else>
              <label class="field"><span class="field-label">{{ t('episode.create.name') }}</span><input v-model="assetCreateDraft.name" class="input" :placeholder="t('episode.create.namePlaceholderProp')" /></label>
              <label class="field"><span class="field-label">{{ t('episode.create.typeField') }}</span><input v-model="assetCreateDraft.type" class="input" :placeholder="t('episode.create.typePlaceholder')" /></label>
              <label class="field"><span class="field-label">{{ t('episode.asset.appearanceOfObject') }}</span><textarea v-model="assetCreateDraft.description" class="textarea" rows="3" :placeholder="t('episode.create.appearanceOnlyPlaceholder')" /></label>
            </template>
          </div>
          <footer class="dialog-foot">
            <button class="btn" @click="assetCreate.open = false">{{ t('common.cancel') }}</button>
            <button class="btn btn-primary" :disabled="assetCreate.saving" @click="saveAssetCreate">
              <Loader2 v-if="assetCreate.saving" :size="12" class="animate-spin" />
              {{ t('common.add') }}
            </button>
          </footer>
        </div>
      </div>

      <div v-if="customVariantDialog.open" class="overlay custom-variant-overlay">
        <div class="dialog asset-create-dialog" role="dialog" aria-modal="true" :aria-label="t('episode.asset.variantsCustomTitle')">
          <header class="dialog-head">
            <h2 class="dialog-title">{{ t('episode.asset.variantsCustomTitle') }}</h2>
            <button type="button" class="btn btn-ghost btn-icon dialog-close" :aria-label="t('common.close')" @click="closeCustomVariantDialog">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </header>
          <div class="dialog-body asset-create-body">
            <p class="dim" style="margin:0 0 8px;font-size:12px;line-height:1.45">{{ t('episode.asset.variantsCustomHint') }}</p>
            <label class="field">
              <span class="field-label">{{ t('episode.asset.variantsCustomTitle') }}</span>
              <textarea
                v-model="customVariantDialog.outfit"
                class="textarea"
                rows="4"
                :placeholder="t('episode.asset.variantsCustomPlaceholder')"
              />
            </label>
            <label class="field">
              <span class="field-label">{{ t('episode.asset.variantsCustomLabel') }}</span>
              <input
                v-model="customVariantDialog.label"
                class="input"
                :placeholder="t('episode.asset.variantsCustomLabelPlaceholder')"
              />
            </label>
          </div>
          <footer class="dialog-foot">
            <button class="btn" @click="closeCustomVariantDialog">{{ t('common.cancel') }}</button>
            <button class="btn btn-primary" :disabled="customVariantDialog.saving" @click="submitCustomVariant">
              <Loader2 v-if="customVariantDialog.saving" :size="12" class="animate-spin" />
              {{ t('episode.asset.generate') }}
            </button>
          </footer>
        </div>
      </div>

      <div v-if="batchVideoConfirm.open" class="overlay">
        <div class="dialog batch-video-dialog">
          <header class="dialog-head">
            <h2 class="dialog-title">{{ t('episode.vid.confirmTitle') }}</h2>
            <button type="button" class="btn btn-ghost btn-icon dialog-close" :aria-label="t('common.close')" @click="batchVideoConfirm.open = false">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </header>
          <div class="dialog-body batch-video-body">
            <div class="batch-video-row"><span>{{ t('episode.vid.confirmShots') }}</span><strong>{{ t('episode.vid.confirmShotsValue', { n: batchVideoConfirm.targets.length }) }}</strong></div>
            <div class="batch-video-row"><span>{{ t('episode.vid.confirmTotal') }}</span><strong>{{ t('episode.vid.confirmApprox', { n: batchVideoTotalDuration }) }}</strong></div>
            <div class="batch-video-row"><span>{{ t('episode.vid.confirmModel') }}</span><strong>{{ effectiveVideoModelLabel || t('episode.vid.defaultModel') }}</strong></div>
            <div class="batch-video-row"><span>{{ t('episode.vid.confirmResolution') }}</span><strong>{{ episodeResolutionLabel }}</strong></div>
            <div class="batch-video-row">
              <span>控镜状态</span>
              <strong>{{ batchLockedFrameCount }} 镜已锁首尾帧 · {{ Math.max(0, batchVideoConfirm.targets.length - batchLockedFrameCount) }} 镜走多图参考</strong>
            </div>
            <div v-if="batchVideoConfirm.targets.length >= 2" class="batch-mode-picker">
              <div class="bmp-label">批量控镜模式</div>
              <div class="bmp-grid">
                <button
                  type="button"
                  :class="['bmp-card', { active: batchVideoMode === 'parallel' }]"
                  @click="batchVideoMode = 'parallel'"
                >
                  <div class="bmp-title">⚡ 并行极速（推荐）</div>
                  <div class="bmp-desc">全部镜头同时并发生成，最快出片；已锁首尾帧的按首尾帧生，其余走多图参考</div>
                </button>
                <button
                  type="button"
                  :class="['bmp-card', { active: batchVideoMode === 'relay' }]"
                  @click="batchVideoMode = 'relay'"
                >
                  <div class="bmp-title">🔗 串行首尾帧接力</div>
                  <div class="bmp-desc">按分镜顺序逐镜生成，自动衔接上一镜画面与光影，切镜更连贯自然，同时锁定角色造型一致</div>
                </button>
              </div>
            </div>
            <div v-if="batchMissingVoiceChars.length" class="batch-voice-guard">
              <div class="bvg-copy">
                <strong>检测到 {{ batchMissingVoiceChars.length }} 位出场角色未绑定参考音色</strong>
                <p>{{ batchMissingVoiceChars.map(c => c.name).slice(0, 4).join('、') }} 等角色尚未锁定音色；如需固定人声，可在角色详情中手动选择音色、上传音频，或生成单镜后提取人声锁定。</p>
              </div>
            </div>
            <div
              v-if="batchEstimate.applicable && !batchEstimate.loading && !batchEstimate.ok"
              class="batch-balance-alert"
              role="alert"
            >
              <div class="batch-balance-alert-icon"><Wallet :size="18" :stroke-width="2" /></div>
              <div class="batch-balance-alert-body">
                <strong>{{ t('errors.balanceTitle') }}</strong>
                <p>{{ t('episode.vid.batchBalanceHint') }}</p>
                <button type="button" class="btn btn-sm batch-balance-recharge" @click="goBatchRecharge">
                  {{ t('errors.balanceAction') }}
                </button>
              </div>
            </div>
            <p v-else class="batch-video-note">{{ t('episode.vid.confirmNote') }}</p>
          </div>
          <footer class="dialog-foot">
            <button class="btn" @click="batchVideoConfirm.open = false">{{ t('common.cancel') }}</button>
            <button
              v-if="batchEstimate.applicable && !batchEstimate.loading && !batchEstimate.ok"
              class="btn btn-primary"
              @click="goBatchRecharge"
            >{{ t('errors.balanceAction') }}</button>
            <button
              v-else
              class="btn btn-primary"
              :disabled="batchEstimate.loading"
              @click="confirmBatchVideos"
            >{{ batchVideoMode === 'relay' && batchVideoConfirm.targets.length >= 2 ? `开始串行接力（${batchVideoConfirm.targets.length} 镜）` : t('episode.vid.confirmStart', { n: batchVideoConfirm.targets.length }) }}</button>
          </footer>
        </div>
      </div>

      <div v-if="batchImageBalance.open" class="overlay">
        <div class="dialog batch-video-dialog">
          <header class="dialog-head">
            <h2 class="dialog-title">{{ t('errors.balanceTitle') }}</h2>
            <button type="button" class="btn btn-ghost btn-icon dialog-close" :aria-label="t('common.close')" @click="batchImageBalance.open = false">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </header>
          <div class="dialog-body batch-video-body">
            <div class="batch-balance-alert" role="alert">
              <div class="batch-balance-alert-icon"><Wallet :size="18" :stroke-width="2" /></div>
              <div class="batch-balance-alert-body">
                <strong>{{ t('errors.balanceTitle') }}</strong>
                <p>{{ t('episode.image.batchBalanceHint', { n: batchImageBalance.count }) }}</p>
                <button type="button" class="btn btn-sm batch-balance-recharge" @click="goBatchRecharge">
                  {{ t('errors.balanceAction') }}
                </button>
              </div>
            </div>
          </div>
          <footer class="dialog-foot">
            <button class="btn" @click="batchImageBalance.open = false">{{ t('common.cancel') }}</button>
            <button class="btn btn-primary" @click="goBatchRecharge">{{ t('errors.balanceAction') }}</button>
          </footer>
        </div>
      </div>

      <div v-if="regenConfirm.open" class="overlay">
        <div class="dialog batch-video-dialog">
          <header class="dialog-head">
            <h2 class="dialog-title">{{ t('episode.recovery.newGeneration') }}</h2>
            <button type="button" class="btn btn-ghost btn-icon dialog-close" :aria-label="t('common.close')" @click="answerRegenConfirm(false)">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </header>
          <div class="dialog-body batch-video-body">
            <p class="batch-video-note" style="margin:0">{{ t('episode.recovery.confirmNew') }}</p>
          </div>
          <footer class="dialog-foot">
            <button class="btn" @click="answerRegenConfirm(false)">{{ t('common.cancel') }}</button>
            <button class="btn btn-primary" @click="answerRegenConfirm(true)">{{ t('common.confirm') }}</button>
          </footer>
        </div>
      </div>

      <ConfirmDialog
        :open="assetDelete.open"
        :title="t('episode.delete.title', { type: assetDeleteTypeLabel })"
        :message="t('episode.delete.message', { type: assetDeleteTypeLabel, name: assetDeleteName })"
        :loading="assetDelete.loading"
        @confirm="confirmDeleteAsset"
        @cancel="assetDelete.open = false"
      />
      <ConfirmDialog
        :open="mergeDelete.open"
        :title="t('episode.export.deleteFilmTitle')"
        :message="t('episode.export.deleteFilmMessage')"
        :loading="mergeDelete.loading"
        @confirm="confirmDeleteMerge"
        @cancel="mergeDelete.open = false"
      />
      <EpisodeSnapshotModal
        v-if="epId"
        :open="snapshotModal.open"
        :episode-id="epId"
        :type="snapshotModal.type"
        @close="snapshotModal.open = false"
        @restored="refresh"
      />

      <div v-if="breakdownPaceOpen" class="overlay">
        <div class="dialog batch-video-dialog">
          <header class="dialog-head">
            <h2 class="dialog-title">{{ t('episode.sb.paceTitle') }}</h2>
            <button type="button" class="btn btn-ghost btn-icon dialog-close" :aria-label="t('common.close')" @click="breakdownPaceOpen = false">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </header>
          <div class="dialog-body batch-video-body">
            <p class="batch-video-note" style="margin:0 0 12px">{{ t('episode.sb.paceHint') }}</p>
            <div class="pace-options">
              <button type="button" class="pace-card" :class="{ on: breakdownPace === 'standard' }" @click="breakdownPace = 'standard'">
                <strong>{{ t('episode.sb.paceStandard') }}</strong>
                <span>{{ t('episode.sb.paceStandardDesc') }}</span>
              </button>
              <button type="button" class="pace-card" :class="{ on: breakdownPace === 'long' }" @click="breakdownPace = 'long'">
                <strong>{{ t('episode.sb.paceLong') }}</strong>
                <span>{{ t('episode.sb.paceLongDesc') }}</span>
              </button>
              <button type="button" class="pace-card" :class="{ on: breakdownPace === 'fast' }" @click="breakdownPace = 'fast'">
                <strong>{{ t('episode.sb.paceFast') }}</strong>
                <span>{{ t('episode.sb.paceFastDesc') }}</span>
              </button>
            </div>
          </div>
          <footer class="dialog-foot">
            <button type="button" class="btn" @click="breakdownPaceOpen = false">{{ t('common.cancel') }}</button>
            <button type="button" class="btn btn-primary" :disabled="rn" @click="confirmBreakdown">{{ t('episode.sb.paceConfirm') }}</button>
          </footer>
        </div>
      </div>
    </main>
    </div>
    <VoicePresetModal
      :open="voicePicker.open"
      :character="voicePicker.character"
      :current-audio-url="voicePicker.character ? characterRefAudioSrc(voicePicker.character) : ''"
      @close="voicePicker.open = false"
      @selected="onVoicePresetSelected"
      @upload-custom="onVoicePickerUploadCustom"
      @clear-voice="onVoicePickerClear"
    />
    <VideoCompareModal
      :open="videoCompareOpen"
      :shot-number="selectedVideoTaskNumber"
      :versions="videoCompareVersions"
      @close="videoCompareOpen = false"
      @set-main="setMainVideoByPath"
    />
  </div>
</template>

<script setup>
import { toast } from 'vue-sonner'
import { useI18n } from 'vue-i18n'
import {
  Users, FileText, FolderKanban, Clapperboard, Download, Loader2,
  Plus, X, ListTodo, CircleHelp, Wallet, History, Stethoscope, Volume2,
  Columns2, Link2,
} from 'lucide-vue-next'
import { api, dramaAPI, episodeAPI, storyboardAPI, characterAPI, sceneAPI, propAPI, taskAPI, mergeAPI, aiConfigAPI, uploadAPI } from '~/composables/useApi'
import { startTour, autoTour } from '~/composables/useTour'
import { useAgent } from '~/composables/useAgent'
import { resolveTextModelSelection } from '~/utils/text-model-selection'
import { useRealApiModelPrices } from '~/composables/useRealApiModelPrices'
import { toastError, mapError, classifyError, MODERATION_RE } from '~/composables/useToast'
import { openRealApiRecharge } from '~/composables/useErrorNotice'
import LocaleSwitcher from '~/components/LocaleSwitcher.vue'
import EpisodeSnapshotModal from '~/components/EpisodeSnapshotModal.vue'
import InlineDiffPopover from '~/components/writer/InlineDiffPopover.vue'
import ScriptDoctorPanel from '~/components/writer/ScriptDoctorPanel.vue'
import VoicePresetModal from '~/components/VoicePresetModal.vue'
import StoryboardFrameStudio from '~/components/storyboard/StoryboardFrameStudio.vue'
import VideoCompareModal from '~/components/storyboard/VideoCompareModal.vue'
import brandLogo from '~/assets/brand-logo.png'

const showEpDoctor = ref(false)
const epScriptTextareaEl = ref(null)
const epSelectedScript = ref('')
const epSelRange = ref({ start: 0, end: 0 })

function captureEpScriptSelection() {
  const el = epScriptTextareaEl.value
  if (!el) return
  const s = el.selectionStart
  const e = el.selectionEnd
  if (e > s && localScript.value.slice(s, e).trim().length >= 2) {
    epSelRange.value = { start: s, end: e }
    epSelectedScript.value = localScript.value.slice(s, e)
  } else {
    clearEpScriptSelection()
  }
}
function clearEpScriptSelection() {
  epSelectedScript.value = ''
  epSelRange.value = { start: 0, end: 0 }
}
function applyEpInlineReplace(newText) {
  const { start, end } = epSelRange.value
  localScript.value = `${localScript.value.slice(0, start)}${newText}${localScript.value.slice(end)}`
  clearEpScriptSelection()
  toast.success('已采纳 AI 划词精修')
}
function applyEpDoctorReplacement(payload) {
  if (!payload?.replacement) return
  if (payload.quote && localScript.value.includes(payload.quote)) {
    localScript.value = localScript.value.replace(payload.quote, payload.replacement)
    toast.success('已精准替换剧本片段')
  } else {
    localScript.value = `${localScript.value.trim()}\n\n${payload.replacement}`
    toast.success('已将优化片段追加到文末')
  }
}

const showBrandImage = ref(true)

definePageMeta({ layout: 'studio' })

const { t } = useI18n()

const route = useRoute()
const dramaId = Number(route.params.id)
const episodeNumber = Number(route.params.episodeNumber)

const drama = ref(null), episode = ref(null), chars = ref([]), scenes = ref([]), propItems = ref([]), sbs = ref([]), mergeData = ref(null)
// 工作台面板位置记忆（按剧集隔离）：仅页面刷新(reload)时恢复到上次所在步骤；
// 从列表/详情页点击进入时始终默认「剧本」面板
const PANEL_STORE_KEY = `lotus:workbench:panel:${dramaId}:${episodeNumber}`
const isPageReload = (() => {
  try { return performance.getEntriesByType('navigation')[0]?.type === 'reload' } catch { return false }
})()
const storedPanel = (() => {
  if (!isPageReload) return null
  try { return JSON.parse(localStorage.getItem(PANEL_STORE_KEY) || 'null') } catch { return null }
})()
// 首个 refresh 时若已恢复面板位置，跳过按内容自动重置 scriptStep
let panelRestored = !!storedPanel
const panel = ref(['production', 'export'].includes(storedPanel?.panel) ? storedPanel.panel : 'script')
const { running: rn, runningType: rt, run: runAgent } = useAgent()

const localRaw = ref(''), localScript = ref('')
const rawContent = computed(() => episode.value?.content || '')
const scriptContent = computed(() => episode.value?.script_content || episode.value?.scriptContent || '')
const epId = computed(() => episode.value?.id || 0)
const rawLen = computed(() => localRaw.value.replace(/\s/g, '').length || 0)
const scriptLen = computed(() => localScript.value.replace(/\s/g, '').length || 0)

// 单集原始内容防呆检测：识别用户把整本小说/多集全本直接贴进单集框，一键导流去编剧室智能拆集
const dismissRawWarning = ref(false)
const rawDetectedMarkers = computed(() => {
  const txt = String(localRaw.value || '')
  if (!txt) return 0
  const matches = txt.match(/(?:^|\n)\s*(?:第[一二三四五六七八九十百千万\d]+[集章回幕话]|EP\s*0?\d+|Episode\s*\d+)/gim)
  return matches ? matches.length : 0
})
const rawMultiEpisodeWarning = computed(() => rawLen.value >= 2000 || rawDetectedMarkers.value >= 2)
watch(localRaw, (val) => {
  if (!val || val.replace(/\s/g, '').length < 1500) dismissRawWarning.value = false
})
function sendRawToWritersRoom(carryContent = true) {
  if (carryContent && localRaw.value?.trim()) {
    try {
      sessionStorage.setItem(`lotus:writer_import:${dramaId}`, localRaw.value.trim())
    } catch { /* ignore */ }
  }
  navigateTo(`/drama/${dramaId}?tab=writer&mode=novel`)
}

// ===== 拼接导出:镜头选择 + 成片列表 =====
const exportSelectedIds = ref([]) // 勾选的镜头 id
const exportMerges = ref([])      // 成片(拼接记录)列表
const mergeDelete = ref({ open: false, loading: false, id: null })
let exportSelTouched = false      // 用户手动操作过选择后,不再自动全选
let mergePollToken = 0           // 取消上一次拼接轮询，避免串台

const exportReadyIds = computed(() => sbs.value.filter(s => hasVid(s)).map(s => s.id))
const exportSelectedReadyIds = computed(() => exportSelectedIds.value.filter(id => exportReadyIds.value.includes(id)))

watch(exportReadyIds, (ids) => {
  if (exportSelTouched) {
    exportSelectedIds.value = exportSelectedIds.value.filter(id => ids.includes(id))
  } else {
    exportSelectedIds.value = [...ids]
  }
})

function isExportSelected(id) { return exportSelectedIds.value.includes(id) }
function toggleExportSelect(sb) {
  if (!hasVid(sb)) return
  exportSelTouched = true
  exportSelectedIds.value = isExportSelected(sb.id)
    ? exportSelectedIds.value.filter(x => x !== sb.id)
    : [...exportSelectedIds.value, sb.id]
}
function toggleSelectAllExport() {
  exportSelTouched = true
  exportSelectedIds.value = exportSelectedReadyIds.value.length === exportReadyIds.value.length ? [] : [...exportReadyIds.value]
}

// 字幕 / 剪映草稿导出（剪映按当前勾选的镜头打包）
const exportToolBusy = ref('')
async function exportSubtitles(format) {
  if (!epId.value || exportToolBusy.value) return
  exportToolBusy.value = format
  try {
    const ids = exportSelectedReadyIds.value.length && exportSelectedReadyIds.value.length < exportReadyIds.value.length
      ? exportSelectedReadyIds.value
      : undefined
    await mergeAPI.downloadSubtitles(epId.value, format, ids)
  } catch (err) {
    toastError(err)
  } finally {
    exportToolBusy.value = ''
  }
}
async function exportJianying() {
  if (!epId.value || exportToolBusy.value) return
  exportToolBusy.value = 'jianying'
  try {
    const ids = exportSelectedReadyIds.value.length === exportReadyIds.value.length ? undefined : exportSelectedReadyIds.value
    await mergeAPI.downloadJianyingDraft(epId.value, ids)
    toast.success(t('components.exportTools.done'))
  } catch (err) {
    toastError(err)
  } finally {
    exportToolBusy.value = ''
  }
}

async function loadExportMerges() {
  if (!epId.value) return
  try { exportMerges.value = await mergeAPI.list(epId.value) || [] } catch { /* 静默 */ }
}

function mergeProgressOf(m) {
  const n = Number(m?.progress ?? m?.Progress)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.max(0, Math.min(100, Math.round(n)))
}

function mergeProgressLabel(m) {
  const n = mergeProgressOf(m)
  if (n <= 0) return t('episode.export.merging')
  return t('episode.export.mergingProgress', { n })
}

function patchExportMergeRow(row) {
  if (!row?.id) return
  const idx = exportMerges.value.findIndex(m => Number(m.id) === Number(row.id))
  if (idx < 0) {
    exportMerges.value = [row, ...exportMerges.value]
    return
  }
  const next = { ...exportMerges.value[idx], ...row }
  exportMerges.value = [
    ...exportMerges.value.slice(0, idx),
    next,
    ...exportMerges.value.slice(idx + 1),
  ]
}

function askDeleteMerge(m) {
  if (!m?.id) return
  mergeDelete.value = { open: true, loading: false, id: m.id }
}

async function confirmDeleteMerge() {
  const id = mergeDelete.value.id
  if (!id || !epId.value) {
    mergeDelete.value.open = false
    return
  }
  mergeDelete.value.loading = true
  try {
    await mergeAPI.del(epId.value, id)
    exportMerges.value = exportMerges.value.filter(m => m.id !== id)
    if (activeMerge.value?.id === id) activeMerge.value = null
    try { mergeData.value = await mergeAPI.status(epId.value) } catch { /* 静默 */ }
    toast.success(t('episode.export.deleteFilmDone'))
    mergeDelete.value = { open: false, loading: false, id: null }
  } catch (e) {
    mergeDelete.value.loading = false
    toastError(e, { fallback: 'episode.export.deleteFilmFailed' })
  }
}

const scriptStep = ref(storedPanel ? (storedPanel.scriptStep === 0 ? 0 : 1) : 0)
// 旧版本地存储的 'storyboard' 子步骤已并入 'videos'（视频制作）
const storedProdTab = storedPanel?.prodTab === 'storyboard' ? 'videos' : storedPanel?.prodTab
const prodTab = ref(['assets', 'videos'].includes(storedProdTab) ? storedProdTab : 'assets')
// 面板位置变化即持久化
watch([panel, scriptStep, prodTab], ([p, s, pt]) => {
  try { localStorage.setItem(PANEL_STORE_KEY, JSON.stringify({ panel: p, scriptStep: s, prodTab: pt })) } catch { /* 静默 */ }
})
// ===== 视频制作三栏宽度：拖拽调节 + 全局持久化（双击分隔条恢复默认） =====
const VIDEO_COL_STORE_KEY = 'lotus:workbench:video-cols'
const VIDEO_COL_DEFAULTS = { left: 236, right: 340 }
const VIDEO_COL_LIMITS = { left: [180, 420], right: [260, 560] }
const storedVideoCols = (() => {
  try {
    const c = JSON.parse(localStorage.getItem(VIDEO_COL_STORE_KEY) || 'null')
    return c && typeof c === 'object' ? c : null
  } catch { return null }
})()
const clampVideoCol = (which, w) => Math.min(VIDEO_COL_LIMITS[which][1], Math.max(VIDEO_COL_LIMITS[which][0], Math.round(w)))
const videoLeftW = ref(clampVideoCol('left', Number(storedVideoCols?.left) || VIDEO_COL_DEFAULTS.left))
const videoRightW = ref(clampVideoCol('right', Number(storedVideoCols?.right) || VIDEO_COL_DEFAULTS.right))
watch([videoLeftW, videoRightW], ([l, r]) => {
  try { localStorage.setItem(VIDEO_COL_STORE_KEY, JSON.stringify({ left: l, right: r })) } catch { /* 静默 */ }
})
function startVideoColDrag(which, e) {
  if (e.button !== 0) return
  e.preventDefault()
  const target = e.currentTarget
  const startX = e.clientX
  const startW = which === 'left' ? videoLeftW.value : videoRightW.value
  const onMove = (ev) => {
    const dx = ev.clientX - startX
    const w = clampVideoCol(which, which === 'left' ? startW + dx : startW - dx)
    if (which === 'left') videoLeftW.value = w
    else videoRightW.value = w
  }
  const onUp = () => {
    target.removeEventListener('pointermove', onMove)
    target.removeEventListener('pointerup', onUp)
    target.removeEventListener('pointercancel', onUp)
    document.body.classList.remove('is-video-col-dragging')
  }
  document.body.classList.add('is-video-col-dragging')
  target.addEventListener('pointermove', onMove)
  target.addEventListener('pointerup', onUp)
  target.addEventListener('pointercancel', onUp)
  target.setPointerCapture?.(e.pointerId)
}
const activeExtractTab = ref('characters')
const prodTabIdx = computed({
  get: () => prodTabDefs.value.findIndex(d => d.id === prodTab.value),
  set: (v) => { prodTab.value = prodTabDefs.value[v]?.id || 'assets' },
})
const imageConfigs = ref([])
const videoConfigs = ref([])
const textConfigs = ref([])
// 生成时可选模型：空串 = 跟随配置默认（models[0]）；选择持久化到 localStorage，刷新页面后保留
const MODEL_STORE_KEYS = {
  chat: 'lotus:model:chat',
  image: 'lotus:model:image',
  video: 'lotus:model:video',
  // 造型变体走参考图生图，可与顶栏文生图模型分开（如顶栏 ComfyUI 不支持 i2i）
  variantImage: 'lotus:model:variant-image',
}
function readStoredModel(key, legacyKey = '') {
  try { return localStorage.getItem(key) || (legacyKey && localStorage.getItem(legacyKey)) || '' } catch { return '' }
}
// 顶栏文本模型：适用于所有 Chat Agent 调用（改写/提取/拆镜/视频提示词/最终提示词），空串 = 跟随配置默认
const chatModel = ref(readStoredModel(MODEL_STORE_KEYS.chat, 'lotus:model:rewrite'))
const imageModel = ref(readStoredModel(MODEL_STORE_KEYS.image))
const videoModel = ref(readStoredModel(MODEL_STORE_KEYS.video))
const variantImageModel = ref(readStoredModel(MODEL_STORE_KEYS.variantImage))
function persistModel(modelRef, key) {
  watch(modelRef, v => {
    try { v ? localStorage.setItem(key, v) : localStorage.removeItem(key) } catch {}
  })
}
persistModel(chatModel, MODEL_STORE_KEYS.chat)
persistModel(imageModel, MODEL_STORE_KEYS.image)
persistModel(videoModel, MODEL_STORE_KEYS.video)
persistModel(variantImageModel, MODEL_STORE_KEYS.variantImage)
// 左侧菜单栏收起/展开：收起为窄图标栏给内容区让位，持久化到 localStorage
const SIDEBAR_COLLAPSED_KEY = 'lotus:sidebar-collapsed'
const sidebarCollapsed = ref((() => {
  try { return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1' } catch { return false }
})())
function toggleSidebar() {
  sidebarCollapsed.value = !sidebarCollapsed.value
  try {
    sidebarCollapsed.value
      ? localStorage.setItem(SIDEBAR_COLLAPSED_KEY, '1')
      : localStorage.removeItem(SIDEBAR_COLLAPSED_KEY)
  } catch { /* 静默 */ }
}

/** H5：进度改为左侧文字悬浮栏（不用图标，便于辨认），可拖动摆放 */
const isNarrowStudio = ref(false)
const sidebarEl = ref(null)
const FLOAT_POS_KEY = 'lotus:sidebar-float-pos'
const floatPos = ref((() => {
  try {
    const raw = localStorage.getItem(FLOAT_POS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && Number.isFinite(parsed.left) && Number.isFinite(parsed.top)) return parsed
  } catch { /* 静默 */ }
  return null
})())
const floatDragging = ref(false)
let narrowStudioMql = null
let floatDragCleanup = null

const floatSidebarStyle = computed(() => {
  if (!isNarrowStudio.value || !floatPos.value) return undefined
  return {
    left: `${floatPos.value.left}px`,
    top: `${floatPos.value.top}px`,
    right: 'auto',
    bottom: 'auto',
    transform: 'none',
  }
})

function clampFloatPos(left, top, el) {
  const w = el?.offsetWidth || 96
  const h = el?.offsetHeight || 220
  const pad = 8
  const maxL = Math.max(pad, window.innerWidth - w - pad)
  const maxT = Math.max(pad, window.innerHeight - h - pad)
  return {
    left: Math.min(maxL, Math.max(pad, left)),
    top: Math.min(maxT, Math.max(pad, top)),
  }
}

function persistFloatPos() {
  try {
    if (floatPos.value) localStorage.setItem(FLOAT_POS_KEY, JSON.stringify(floatPos.value))
    else localStorage.removeItem(FLOAT_POS_KEY)
  } catch { /* 静默 */ }
}

function startFloatDrag(e) {
  if (!isNarrowStudio.value || e.button != null && e.button !== 0) return
  const el = sidebarEl.value
  if (!el) return
  e.preventDefault()
  e.stopPropagation()
  const rect = el.getBoundingClientRect()
  const startX = e.clientX
  const startY = e.clientY
  const origLeft = rect.left
  const origTop = rect.top
  floatDragging.value = true
  try { e.currentTarget?.setPointerCapture?.(e.pointerId) } catch { /* ignore */ }

  const onMove = (ev) => {
    floatPos.value = clampFloatPos(
      origLeft + (ev.clientX - startX),
      origTop + (ev.clientY - startY),
      el,
    )
  }
  const onUp = () => {
    floatDragging.value = false
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    floatDragCleanup = null
    if (floatPos.value) {
      floatPos.value = clampFloatPos(floatPos.value.left, floatPos.value.top, el)
      persistFloatPos()
    }
  }
  floatDragCleanup = onUp
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
}

function syncNarrowStudio() {
  const narrow = !!(narrowStudioMql?.matches)
  isNarrowStudio.value = narrow
  // 悬浮态强制展开文案，避免收起成图标
  if (narrow) sidebarCollapsed.value = false
  else if (floatDragging.value && floatDragCleanup) floatDragCleanup()
}

function reclampFloatPos() {
  if (!isNarrowStudio.value || !floatPos.value || floatDragging.value) return
  const next = clampFloatPos(floatPos.value.left, floatPos.value.top, sidebarEl.value)
  if (next.left !== floatPos.value.left || next.top !== floatPos.value.top) {
    floatPos.value = next
    persistFloatPos()
  }
}

onMounted(() => {
  if (typeof window === 'undefined' || !window.matchMedia) return
  narrowStudioMql = window.matchMedia('(max-width: 768px)')
  syncNarrowStudio()
  narrowStudioMql.addEventListener?.('change', syncNarrowStudio)
  window.addEventListener('resize', reclampFloatPos)
})
onUnmounted(() => {
  if (floatDragCleanup) floatDragCleanup()
  window.removeEventListener?.('resize', reclampFloatPos)
  narrowStudioMql?.removeEventListener?.('change', syncNarrowStudio)
  narrowStudioMql = null
})
/** 默认项也传出界面显示的模型和所属配置，覆盖 Agent 文件中的其他默认模型。 */
function chatModelOverride() { return resolveTextModelSelection(textModelOptions.value, chatModel.value).model }
function chatConfigId() { return resolveTextModelSelection(textModelOptions.value, chatModel.value).configId }
const pendingCharImageIds = ref([])
const pendingVariantIds = ref([])
const pendingVariantPresetKeys = ref([])
/** variantId → presetToken，失败收敛时清掉对应 chip 的 pending */
const pendingVariantPresetById = ref({})
/** 造型变体失败任务已提示过，避免轮询重复弹余额框 */
const notifiedVariantFailTaskIds = ref(new Set())
const uploadingVariantIds = ref([])

const OUTFIT_PRESET_KEYS = computed(() => ([
  { key: 'casual', label: t('episode.asset.outfitCasual') },
  { key: 'formal', label: t('episode.asset.outfitFormal') },
  { key: 'leisure', label: t('episode.asset.outfitLeisure') },
  { key: 'sleepwear', label: t('episode.asset.outfitSleepwear') },
  { key: 'ancient', label: t('episode.asset.outfitAncient') },
  { key: 'school', label: t('episode.asset.outfitSchool') },
  { key: 'combat', label: t('episode.asset.outfitCombat') },
  { key: 'injured', label: t('episode.asset.outfitInjured') },
]))

function getCharacterVariants(charOrId) {
  const char = typeof charOrId === 'object' && charOrId
    ? charOrId
    : chars.value.find(c => c.id === charOrId)
  return Array.isArray(char?.variants) ? char.variants.filter(v => !(v.deleted_at || v.deletedAt)) : []
}

function characterCardLooks(char) {
  const looks = []
  const primary = char?.image_url || char?.imageUrl || ''
  if (primary) {
    looks.push({
      key: `primary-${char.id}`,
      label: t('episode.asset.variantsPrimary'),
      imageUrl: primary,
      isPrimary: true,
    })
  }
  for (const v of getCharacterVariants(char)) {
    const url = v.image_url || v.imageUrl
    if (!url) continue
    looks.push({
      key: `variant-${v.id}`,
      label: v.label || t('episode.asset.variantsTitle'),
      imageUrl: url,
      isPrimary: false,
    })
  }
  return looks
}

function isPendingVariant(variantId) {
  return pendingVariantIds.value.includes(variantId)
}

function isPendingVariantPreset(charId, presetKey) {
  return pendingVariantPresetKeys.value.includes(`${charId}:${presetKey}`)
}

function isUploadingVariant(charId) {
  return uploadingVariantIds.value.includes(charId)
}

function syncOpenAssetDetailItem() {
  if (!assetDetail.value.open || !assetDetail.value.item) return
  const type = assetDetail.value.type
  const id = assetDetail.value.item.id
  const list = type === 'character' ? chars.value : type === 'scene' ? scenes.value : propItems.value
  const fresh = list.find(item => item.id === id)
  if (fresh) assetDetail.value.item = fresh
}

const customVariantDialog = ref({ open: false, charId: 0, outfit: '', label: '', saving: false })

function openCustomVariantDialog(charId) {
  const char = chars.value.find(c => c.id === charId)
  if (!(char?.image_url || char?.imageUrl)) {
    toast.warning(t('episode.asset.variantsNeedPrimary'))
    return
  }
  customVariantDialog.value = { open: true, charId, outfit: '', label: '', saving: false }
}

function closeCustomVariantDialog() {
  customVariantDialog.value = { open: false, charId: 0, outfit: '', label: '', saving: false }
}

async function submitCustomVariant() {
  const outfit = String(customVariantDialog.value.outfit || '').trim()
  if (!outfit) {
    toast.warning(t('episode.asset.variantsCustomRequired'))
    return
  }
  const charId = customVariantDialog.value.charId
  const label = String(customVariantDialog.value.label || '').trim()
  customVariantDialog.value.saving = true
  try {
    await generateCharacterVariant(charId, 'custom', { outfit, label })
    closeCustomVariantDialog()
  } catch {
    // toast 已在 generateCharacterVariant 内处理
  } finally {
    if (customVariantDialog.value.open) customVariantDialog.value.saving = false
  }
}

function parseGenTaskParams(task) {
  const raw = task?.params
  if (!raw) return {}
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw
  try { return JSON.parse(String(raw)) } catch { return {} }
}

function latestVariantImageTask(variantId) {
  const id = Number(variantId)
  if (!id) return null
  return genTasks.value
    .filter((task) => {
      if (task.type !== 'image') return false
      const p = parseGenTaskParams(task)
      return Number(p.characterVariantId || p.character_variant_id) === id
    })
    .sort((a, b) => b.id - a.id)[0] || null
}

function clearVariantPending(variantId, presetToken) {
  const token = presetToken || pendingVariantPresetById.value[variantId]
  if (variantId != null) {
    pendingVariantIds.value = pendingVariantIds.value.filter(id => id !== variantId)
    if (pendingVariantPresetById.value[variantId] != null) {
      const next = { ...pendingVariantPresetById.value }
      delete next[variantId]
      pendingVariantPresetById.value = next
    }
  }
  if (token) pendingVariantPresetKeys.value = pendingVariantPresetKeys.value.filter(k => k !== token)
}

/** 造型变体：后台 sys_task 失败（含余额不足）时弹提示并退出 pending */
function syncVariantImagePendingFromTasks() {
  if (!pendingVariantIds.value.length) return
  const failMsgs = []
  const still = []
  for (const variantId of pendingVariantIds.value) {
    const task = latestVariantImageTask(variantId)
    if (!task || task.status === 'processing') {
      still.push(variantId)
      continue
    }
    if (task.status === 'failed') {
      const msg = task.error_msg || task.errorMsg || 'Generation failed'
      if (!notifiedVariantFailTaskIds.value.has(task.id)) {
        notifiedVariantFailTaskIds.value.add(task.id)
        failMsgs.push(msg)
      }
      const token = pendingVariantPresetById.value[variantId]
      if (token) pendingVariantPresetKeys.value = pendingVariantPresetKeys.value.filter(k => k !== token)
      if (pendingVariantPresetById.value[variantId] != null) {
        const next = { ...pendingVariantPresetById.value }
        delete next[variantId]
        pendingVariantPresetById.value = next
      }
      continue
    }
    // completed：等 refresh 把 image_url 带回；仍短暂保留 pending，由 watch / 下次同步收敛
    still.push(variantId)
  }
  if (still.length !== pendingVariantIds.value.length || still.some((id, i) => id !== pendingVariantIds.value[i])) {
    pendingVariantIds.value = still
  }
  let balanceShown = false
  for (const msg of failMsgs) {
    if (classifyError(msg) === 'balance') {
      if (balanceShown) continue
      balanceShown = true
    }
    toastError(msg)
  }
}

async function generateCharacterVariant(charId, presetKey, extra = null) {
  const char = chars.value.find(c => c.id === charId)
  if (!(char?.image_url || char?.imageUrl)) {
    toast.warning(t('episode.asset.variantsNeedPrimary'))
    return
  }
  const presetToken = `${charId}:${presetKey}`
  if (!pendingVariantPresetKeys.value.includes(presetToken)) pendingVariantPresetKeys.value.push(presetToken)
  try {
    const variantModelKey = variantImageModel.value || imageModel.value
    const res = await characterAPI.generateVariant(
      charId,
      epId.value,
      presetKey,
      bareModelName(variantModelKey) || undefined,
      ownerConfigId(imageModelOptions.value, variantModelKey),
      chatModelOverride(),
      chatConfigId(),
      extra || undefined,
    )
    const variantId = res?.variant?.id
    if (variantId && !pendingVariantIds.value.includes(variantId)) pendingVariantIds.value.push(variantId)
    if (variantId) {
      pendingVariantPresetById.value = { ...pendingVariantPresetById.value, [variantId]: presetToken }
    }
    toast.success(t('episode.asset.variantsGenStarted'))
    await refresh()
    if (variantId) {
      watchAsyncResult(() => {
        const fresh = chars.value.find(c => c.id === charId)
        const variant = getCharacterVariants(fresh).find(v => v.id === variantId)
        if (variant?.image_url || variant?.imageUrl) {
          clearVariantPending(variantId, presetToken)
          return true
        }
        const task = latestVariantImageTask(variantId)
        if (task?.status === 'failed') {
          const msg = task.error_msg || task.errorMsg || 'Generation failed'
          if (!notifiedVariantFailTaskIds.value.has(task.id)) {
            notifiedVariantFailTaskIds.value.add(task.id)
            toastError(msg)
          }
          clearVariantPending(variantId, presetToken)
          return true
        }
        if (!isPendingVariant(variantId)) {
          clearVariantPending(variantId, presetToken)
          return true
        }
        return false
      }, {
        attempts: 36,
        onGiveUp: () => {
          clearVariantPending(variantId, presetToken)
        },
      })
    } else {
      pendingVariantPresetKeys.value = pendingVariantPresetKeys.value.filter(k => k !== presetToken)
    }
  } catch (e) {
    pendingVariantPresetKeys.value = pendingVariantPresetKeys.value.filter(k => k !== presetToken)
    toastError(e)
    throw e
  }
}

function uploadCharacterVariant(charId) {
  const char = chars.value.find(c => c.id === charId)
  if (!(char?.image_url || char?.imageUrl)) {
    toast.warning(t('episode.asset.variantsNeedPrimary'))
    return
  }
  pickFile('image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp', async (file) => {
    if (!uploadingVariantIds.value.includes(charId)) uploadingVariantIds.value.push(charId)
    try {
      const res = await uploadAPI.image(file)
      await characterAPI.createVariant(charId, { image_url: res.path, local_path: res.path })
      toast.success(t('episode.asset.variantsUploaded'))
      await refresh()
    } catch (e) {
      toastError(e)
    } finally {
      uploadingVariantIds.value = uploadingVariantIds.value.filter(id => id !== charId)
    }
  })
}

async function setVariantAsPrimary(charId, variantId) {
  try {
    await characterAPI.updateVariant(charId, variantId, { set_as_primary: true })
    toast.success(t('episode.asset.variantsSetPrimaryDone'))
    await refresh()
  } catch (e) {
    toastError(e)
  }
}

async function deleteCharacterVariant(charId, variantId) {
  try {
    await characterAPI.deleteVariant(charId, variantId)
    toast.success(t('episode.asset.variantsDeleted'))
    await refresh()
  } catch (e) {
    toastError(e)
  }
}

function getStoryboardCharacterVariantMap(sb) {
  return sb?.character_variant_map || sb?.characterVariantMap || {}
}

function characterImageForShot(sb, char) {
  const map = getStoryboardCharacterVariantMap(sb)
  const variantId = map[String(char.id)] ?? map[char.id]
  if (variantId) {
    const variant = getCharacterVariants(char).find(v => Number(v.id) === Number(variantId))
    const url = variant?.image_url || variant?.imageUrl
    if (url) return url
  }
  return char?.image_url || char?.imageUrl || ''
}

function characterOutfitOptions(charId) {
  const char = chars.value.find(c => c.id === charId)
  if (!char) return []
  const primary = char.image_url || char.imageUrl || ''
  const options = []
  if (primary) {
    options.push({
      key: `primary-${charId}`,
      variantId: null,
      label: t('episode.asset.variantsPrimary'),
      imageUrl: primary,
    })
  }
  for (const v of getCharacterVariants(char)) {
    const url = v.image_url || v.imageUrl
    if (!url) continue
    options.push({
      key: `variant-${v.id}`,
      variantId: v.id,
      label: v.label || t('episode.asset.variantsTitle'),
      imageUrl: url,
    })
  }
  return options
}

function isShotOutfitSelected(sb, charId, variantId) {
  const map = getStoryboardCharacterVariantMap(sb)
  const cur = map[String(charId)] ?? map[charId] ?? null
  if (variantId == null) return cur == null || cur === ''
  return Number(cur) === Number(variantId)
}

function setShotCharacterOutfit(sb, charId, variantId) {
  const map = { ...getStoryboardCharacterVariantMap(sb) }
  if (variantId == null) delete map[String(charId)]
  else map[String(charId)] = variantId
  updateField(sb, 'character_variant_map', map)
}
const pendingSceneImageIds = ref([])
const pendingPropImageIds = ref([])
/** 重绘中：等待的图片任务 id 下限（旧图仍在时不能靠 hasImage 结束 pending） */
const pendingImageMinTaskId = ref({})
const pendingVideoIds = ref([])
/** 重绘中：等待的任务 id 下限（须出现更新的 processing/completed 才结束 pending） */
const pendingVideoMinTaskId = ref({})
const failedVideoMessages = ref({})
// 任务列表面板：顶栏按钮触发的右侧抽屉,按集聚合 sys_task + video_merges
const genTasks = ref([])
const genMerges = ref([])
const taskDrawer = ref(false)
let genTasksTimer = null

function openTaskDrawer() {
  taskDrawer.value = true
  loadGenTasks()
}
function closeTaskDrawer() {
  taskDrawer.value = false
}
const imageViewer = ref({ open: false, src: '', title: '' })
const activeMerge = ref(null) // 成片大预览弹窗中正在播放的拼接记录
const previewShot = ref(null) // 导出页镜头素材预览弹窗中正在播放的分镜
function shotNumberOf(sb) {
  const i = sbs.value.findIndex(s => s.id === sb?.id)
  return i >= 0 ? i + 1 : 0
}
// 导出步骤完成 = 用户手动标记（episodes.status = 'completed'），不再按最新拼接记录推算
const exportDone = computed(() => episode.value?.status === 'completed')
async function toggleExportDone() {
  if (!epId.value) return
  const status = exportDone.value ? 'active' : 'completed'
  try {
    await episodeAPI.update(epId.value, { status })
    if (episode.value) episode.value.status = status
    toast.success(status === 'completed' ? t('episode.export.markedDoneToast') : t('episode.export.unmarkDoneToast'))
  } catch (e) {
    toastError(e)
  }
}
const assetDetail = ref({ open: false, type: '', item: null })
const assetDetailDraft = ref({ appearance: '', styling: '', prompt: '', lighting: '', description: '', voiceStyle: '' })
// 最终提示词手动编辑：dirty 时才随保存提交，避免无修改保存误清空 Agent 生成的提示词
const assetPromptDraft = ref('')
const assetPromptDirty = ref(false)
const savingAssetDetail = ref(false)
const uploadingAssetRefKeys = ref([])
const uploadingCharVoiceIds = ref([])
/** 本会话内「未设音色」轻提示只弹一次 */
let voiceMissingHintShown = false

function parseAssetMediaRefs(raw) {
  if (!raw) return []
  if (Array.isArray(raw)) return raw.map((x) => String(x || '').trim()).filter(Boolean)
  const s = String(raw).trim()
  if (!s) return []
  try {
    const v = JSON.parse(s)
    if (Array.isArray(v)) return v.map((x) => String(x || '').trim()).filter(Boolean)
    if (typeof v === 'string' && v.trim()) return [v.trim()]
  } catch { /* 单路径 */ }
  return [s]
}

function parseAssetReferenceImages(item) {
  return parseAssetMediaRefs(item?.reference_images ?? item?.referenceImages)
}

function parseCharacterReferenceAudios(item) {
  return parseAssetMediaRefs(item?.reference_audios ?? item?.referenceAudios)
}

function characterVoiceStyle(item) {
  return String(item?.voice_style || item?.voiceStyle || '').trim()
}

function characterHasVoice(item) {
  return parseCharacterReferenceAudios(item).length > 0 || !!characterVoiceStyle(item)
}

function characterHasVoiceAudio(item) {
  return parseCharacterReferenceAudios(item).length > 0
}

function assetRefImageSrc(item) {
  const first = parseAssetReferenceImages(item)[0]
  return first ? assetImageSrc({ imageUrl: first }) : ''
}

function characterRefAudioSrc(item) {
  const first = parseCharacterReferenceAudios(item)[0]
  return first ? assetImageSrc({ imageUrl: first }) : ''
}

function assetRefKey(type, id) {
  return `${type}:${id}`
}

function isUploadingAssetRef(type, id) {
  return uploadingAssetRefKeys.value.includes(assetRefKey(type, id))
}

function isUploadingCharVoice(id) {
  return uploadingCharVoiceIds.value.includes(id)
}

function patchAssetLocal(type, id, patch) {
  const list = type === 'character' ? chars.value : type === 'scene' ? scenes.value : propItems.value
  const listItem = list.find((x) => x.id === id)
  if (listItem) Object.assign(listItem, patch)
  if (assetDetail.value.open && assetDetail.value.type === type && assetDetail.value.item?.id === id) {
    Object.assign(assetDetail.value.item, patch)
  }
}

function patchCharacterLocal(id, patch) {
  patchAssetLocal('character', id, patch)
}

function patchAssetRefLocal(type, id, refs) {
  const encoded = refs.length ? JSON.stringify(refs) : null
  patchAssetLocal(type, id, { reference_images: encoded, referenceImages: encoded })
}

function patchCharacterAudioLocal(id, refs) {
  const encoded = refs.length ? JSON.stringify(refs) : null
  patchCharacterLocal(id, { reference_audios: encoded, referenceAudios: encoded })
}

// ===== 角色内置音色库 + 自动分配 + 分镜视频抽人声 =====
const VOICE_PRESET_NAME_MAP = {
  'male-ceo': '低沉霸总',
  'male-general': '铁血战神',
  'male-youth': '清朗少年',
  'male-scholar': '温润公子',
  'male-villain': '阴鸷反派',
  'male-elder': '沧桑老者',
  'male-sidekick': '市井小弟',
  'male-suspense': '冷峻侦探',
  'female-queen': '清冷御姐',
  'female-sweet': '甜美少女',
  'female-lady': '民国名媛',
  'female-villain': '狠辣绿茶',
  'female-gentle': '温柔知性',
  'female-fierce': '泼辣婆母',
  'female-kid': '软萌萌宝',
  'female-warrior': '英气侠女',
  'male-emperor': '威严帝王',
  'male-swordsman': '孤傲剑客',
  'male-tw-warm': '温柔暖男',
  'male-hk-boss': '港风大佬',
  'male-scifi': '冷静指挥官',
  'male-playboy': '纨绔少爷',
  'male-boy': '机灵男童',
  'male-narrator': '悬疑旁白',
  'female-empress': '霸气太后',
  'female-tw-sweet': '甜糯娇妻',
  'female-tw-cool': '知性律师',
  'female-hk-diva': '港风红颜',
  'female-shaanxi': '泼辣乡邻',
  'female-dongbei': '豪爽大姐',
  'female-fairy': '仙气灵女',
  'female-ai-sys': '冰冷系统音',
}
const voicePicker = ref({ open: false, character: null })
const autoAssigningVoices = ref(false)
const extractingVoiceCharId = ref(null)
const extractVoiceRange = ref({ start: 0, end: 15 })

function characterVoicePillLabel(c) {
  const refs = parseCharacterReferenceAudios(c)
  if (!refs.length) return '配音色'
  const m = String(refs[0] || '').match(/\/static\/voices\/([a-z0-9-]+)\.mp3/i)
  if (m && VOICE_PRESET_NAME_MAP[m[1]]) return VOICE_PRESET_NAME_MAP[m[1]]
  if (/voice-extract-/i.test(refs[0])) return '专属原声'
  return '自定义音色'
}

const missingVoiceCharsCount = computed(() =>
  visualChars.value.filter(c => !characterHasVoiceAudio(c)).length,
)

const selectedSbChars = computed(() => {
  const sb = selectedSb.value
  if (!sb) return []
  const ids = (sb.characters || []).map(x => Number(x.id ?? x.character_id ?? x))
  return visualChars.value.filter(c => ids.includes(Number(c.id)))
})

const batchMissingVoiceChars = computed(() => {
  const seen = new Map()
  for (const sb of batchVideoConfirm.value.targets || []) {
    for (const c of (sb.characters || [])) {
      const id = Number(c.id ?? c.character_id ?? c)
      const full = visualChars.value.find(x => Number(x.id) === id)
      if (full && !characterHasVoiceAudio(full) && !seen.has(id)) seen.set(id, full)
    }
  }
  return [...seen.values()]
})

function openVoicePicker(char) {
  voicePicker.value = { open: true, character: char }
}
const playingRefVoiceCharId = ref(null)
let refVoiceAudio = null
function stopRefVoiceAudio() {
  if (refVoiceAudio) {
    refVoiceAudio.pause()
    refVoiceAudio.currentTime = 0
    refVoiceAudio = null
  }
  playingRefVoiceCharId.value = null
}
function togglePlayCharVoice(charId) {
  if (playingRefVoiceCharId.value === charId) {
    stopRefVoiceAudio()
    return
  }
  const char = visualChars.value.find(c => Number(c.id) === Number(charId))
  const src = char ? characterRefAudioSrc(char) : ''
  if (!src) return
  stopRefVoiceAudio()
  refVoiceAudio = new Audio(src)
  playingRefVoiceCharId.value = charId
  refVoiceAudio.onended = () => { playingRefVoiceCharId.value = null }
  refVoiceAudio.onerror = () => { playingRefVoiceCharId.value = null; toast.warning('音色音频加载失败') }
  refVoiceAudio.play().catch(() => { playingRefVoiceCharId.value = null })
}
onBeforeUnmount(stopRefVoiceAudio)

function onVoicePresetSelected(preset) {
  const char = voicePicker.value.character
  if (!char?.id) return
  patchCharacterAudioLocal(char.id, [preset.audioUrl])
  patchCharacterLocal(char.id, { voice_style: preset.voiceStyle, voiceStyle: preset.voiceStyle })
  if (assetDetail.value.open && assetDetail.value.type === 'character' && assetDetail.value.item?.id === char.id) {
    assetDetailDraft.value.voiceStyle = preset.voiceStyle
  }
  toast.success(`已为「${char.name}」绑定音色：${preset.name}`)
}

function onVoicePickerUploadCustom() {
  const char = voicePicker.value.character
  voicePicker.value.open = false
  if (char?.id) uploadCharacterRefAudio(char.id)
}

async function onVoicePickerClear() {
  const char = voicePicker.value.character
  voicePicker.value.open = false
  if (char?.id) await clearCharacterRefAudio(char.id)
}

async function autoAssignAllVoices() {
  autoAssigningVoices.value = true
  try {
    const res = await characterAPI.autoAssignVoices(dramaId, epId.value || undefined, false)
    for (const item of (res?.items || [])) {
      patchCharacterAudioLocal(item.character_id, [item.audio_url])
      patchCharacterLocal(item.character_id, { voice_style: item.voice_style, voiceStyle: item.voice_style })
    }
    if (res?.assigned_count) {
      toast.success(`已为 ${res.assigned_count} 位角色智能分配专属音色`)
    } else {
      toast.info('全部角色均已绑定音色')
    }
  } catch (e) {
    toastError(e)
  } finally {
    autoAssigningVoices.value = false
  }
}

async function extractShotVoiceToChar(char) {
  if (!selectedSb.value?.id || !char?.id) return
  const start = Math.max(0, Number(extractVoiceRange.value.start) || 0)
  const end = Math.max(start + 1, Number(extractVoiceRange.value.end) || (selectedSb.value.duration || 15))
  const dur = Math.min(20, Math.max(1, end - start))
  extractingVoiceCharId.value = char.id
  try {
    const res = await characterAPI.extractVoiceFromStoryboard(char.id, selectedSb.value.id, start, dur)
    if (res?.audio_url) {
      patchCharacterAudioLocal(char.id, [res.audio_url])
    }
    toast.success(`已提取 ${start}s～${start + dur}s 人声并锁定为「${char.name}」的参考音色`)
  } catch (e) {
    toastError(e)
  } finally {
    extractingVoiceCharId.value = null
  }
}

function uploadAssetRefImage(type, id) {
  pickFile('image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp', async (file) => {
    const key = assetRefKey(type, id)
    if (!uploadingAssetRefKeys.value.includes(key)) uploadingAssetRefKeys.value.push(key)
    try {
      const res = await uploadAPI.image(file)
      const refs = [res.path]
      if (type === 'character') await characterAPI.update(id, { reference_images: refs })
      else if (type === 'scene') await sceneAPI.update(id, { reference_images: refs })
      else await propAPI.update(id, { reference_images: refs })
      patchAssetRefLocal(type, id, refs)
      toast.success(t('episode.asset.refImageUploaded'))
    } catch (e) {
      toastError(e)
    } finally {
      uploadingAssetRefKeys.value = uploadingAssetRefKeys.value.filter((x) => x !== key)
    }
  })
}

async function clearAssetRefImage(type, id) {
  const key = assetRefKey(type, id)
  if (!uploadingAssetRefKeys.value.includes(key)) uploadingAssetRefKeys.value.push(key)
  try {
    if (type === 'character') await characterAPI.update(id, { reference_images: [] })
    else if (type === 'scene') await sceneAPI.update(id, { reference_images: [] })
    else await propAPI.update(id, { reference_images: [] })
    patchAssetRefLocal(type, id, [])
    toast.success(t('episode.asset.refImageCleared'))
  } catch (e) {
    toastError(e)
  } finally {
    uploadingAssetRefKeys.value = uploadingAssetRefKeys.value.filter((x) => x !== key)
  }
}

function uploadCharacterRefAudio(id) {
  pickFile('audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/aac,.mp3,.wav,.m4a,.aac', async (file) => {
    if (!uploadingCharVoiceIds.value.includes(id)) uploadingCharVoiceIds.value.push(id)
    try {
      const res = await uploadAPI.audio(file)
      const refs = [res.path]
      const payload = { reference_audios: refs }
      // 上传音色时一并落库当前声线描述草稿，避免用户以为还要再点保存
      if (assetDetail.value.open && assetDetail.value.type === 'character' && assetDetail.value.item?.id === id) {
        const draftVoice = String(assetDetailDraft.value.voiceStyle || '').trim()
        if (draftVoice !== characterVoiceStyle(assetDetail.value.item)) {
          payload.voice_style = draftVoice
        }
      }
      await characterAPI.update(id, payload)
      patchCharacterAudioLocal(id, refs)
      if (payload.voice_style !== undefined) {
        patchCharacterLocal(id, { voice_style: payload.voice_style, voiceStyle: payload.voice_style })
      }
      toast.success(t('episode.asset.voiceUploaded'))
    } catch (e) {
      toastError(e)
    } finally {
      uploadingCharVoiceIds.value = uploadingCharVoiceIds.value.filter((x) => x !== id)
    }
  })
}

async function clearCharacterRefAudio(id) {
  if (!uploadingCharVoiceIds.value.includes(id)) uploadingCharVoiceIds.value.push(id)
  try {
    await characterAPI.update(id, { reference_audios: [] })
    patchCharacterAudioLocal(id, [])
    toast.success(t('episode.asset.voiceCleared'))
  } catch (e) {
    toastError(e)
  } finally {
    uploadingCharVoiceIds.value = uploadingCharVoiceIds.value.filter((x) => x !== id)
  }
}

function isPendingCharImage(id) {
  return pendingCharImageIds.value.includes(id)
}

function openImageViewer(src, title = '') {
  if (!src) return
  imageViewer.value = { open: true, src, title }
}

function closeImageViewer() {
  imageViewer.value = { open: false, src: '', title: '' }
}

function openAssetDetail(type, item) {
  if (!item) return
  assetDetail.value = { open: true, type, item }
  assetDetailDraft.value = {
    appearance: item.appearance || '',
    styling: item.styling || '',
    prompt: item.prompt || (type === 'prop' ? '' : item.description) || '',
    lighting: item.lighting || '',
    description: item.description || '',
    voiceStyle: characterVoiceStyle(item),
  }
  assetPromptDraft.value = item.final_prompt || item.finalPrompt || ''
  assetPromptDirty.value = false
}

function closeAssetDetail() {
  assetDetail.value = { open: false, type: '', item: null }
  assetDetailDraft.value = { appearance: '', styling: '', prompt: '', lighting: '', description: '', voiceStyle: '' }
  assetPromptDraft.value = ''
  assetPromptDirty.value = false
}

// ─── 手动新增资产 ────────────────────────────────────────────
// 类型短显示名渲染时求值（不模块级固化），逻辑判断一律用 kind code
const assetKindLabelMap = computed(() => ({
  character: t('common.role'),
  scene: t('common.scene'),
  prop: t('common.prop'),
}))
function assetKindLabel(type) {
  return assetKindLabelMap.value[type] || t('episode.asset.fallbackType')
}
const assetCreate = ref({ open: false, type: 'character', saving: false })
const assetCreateDraft = ref({})
const assetCreateTypeLabel = computed(() => assetKindLabel(assetCreate.value.type))

function openAssetCreate(type) {
  assetCreateDraft.value = { name: '', role: '', appearance: '', styling: '', location: '', time: '', prompt: '', lighting: '', type: '', description: '' }
  assetCreate.value = { open: true, type, saving: false }
}

async function saveAssetCreate() {
  const d = assetCreateDraft.value
  const type = assetCreate.value.type
  if (assetCreate.value.saving) return
  if (type === 'scene' ? !d.location?.trim() : !d.name?.trim()) {
    toast.warning(type === 'scene' ? t('episode.create.locationRequired') : t('episode.create.nameRequired'))
    return
  }
  assetCreate.value.saving = true
  try {
    const base = { drama_id: dramaId, episode_id: epId.value }
    if (type === 'character') await characterAPI.create({ ...base, name: d.name, role: d.role, appearance: d.appearance, styling: d.styling })
    else if (type === 'scene') await sceneAPI.create({ ...base, location: d.location, time: d.time, prompt: d.prompt, lighting: d.lighting })
    else await propAPI.create({ ...base, name: d.name, type: d.type, description: d.description })
    toast.success(t('episode.create.created', { type: assetCreateTypeLabel.value }))
    assetCreate.value.open = false
    await refresh()
  } catch (e) {
    toastError(e)
  } finally {
    assetCreate.value.saving = false
  }
}

// ─── 删除资产 ────────────────────────────────────────────────
const assetDelete = ref({ open: false, type: '', item: null, loading: false })
const assetDeleteTypeLabel = computed(() => assetKindLabel(assetDelete.value.type))
const assetDeleteName = computed(() => assetDelete.value.item?.name || assetDelete.value.item?.location || '')

function askDeleteAsset(type, item) {
  assetDelete.value = { open: true, type, item, loading: false }
}

async function confirmDeleteAsset() {
  const { type, item } = assetDelete.value
  if (!item || assetDelete.value.loading) return
  assetDelete.value.loading = true
  try {
    if (type === 'character') await characterAPI.del(item.id)
    else if (type === 'scene') await sceneAPI.del(item.id)
    else await propAPI.del(item.id)
    toast.success(t('episode.delete.deleted', { type: assetDeleteTypeLabel.value }))
    assetDelete.value.open = false
    if (assetDetail.value.open && assetDetail.value.type === type && assetDetail.value.item?.id === item.id) closeAssetDetail()
    await refresh()
  } catch (e) {
    toastError(e)
  } finally {
    assetDelete.value.loading = false
  }
}

function onAssetPromptInput(event) {
  assetPromptDraft.value = event.target.value
  assetPromptDirty.value = true
}

const assetFinalPrompt = computed(() => {
  const item = assetDetail.value?.item
  return item?.final_prompt || item?.finalPrompt || ''
})

/** 把生成好的最终提示词同步到列表项与弹窗项 */
function applyFinalPrompt(type, id, fp) {
  const patch = { final_prompt: fp, finalPrompt: fp }
  const list = type === 'character' ? chars.value : type === 'scene' ? scenes.value : propItems.value
  const target = list.find(x => x.id === id)
  if (target) Object.assign(target, patch)
  if (assetDetail.value.open && assetDetail.value.type === type && assetDetail.value.item?.id === id) {
    Object.assign(assetDetail.value.item, patch)
  }
}

const generatingPromptKeys = ref([])

function isGeneratingPrompt(type, id) {
  return generatingPromptKeys.value.includes(`${type}:${id}`)
}

/** 该资产图片是否在外层「生成」流程中（含提示词阶段与生图阶段） */
function isAssetImagePending(type, id) {
  return type === 'character' ? isPendingCharImage(id) : type === 'scene' ? isPendingSceneImage(id) : isPendingPropImage(id)
}

/**
 * 生成最终提示词（弹窗按钮与外层两段式生图共用同一 key 状态，避免重复触发）
 * force=true 时忽略已有提示词强制重新生成
 * 返回最终提示词；生成失败由接口抛错，Agent 返回空时返回 ''
 */
async function ensureAssetPrompt(type, id, force = false) {
  const key = `${type}:${id}`
  if (generatingPromptKeys.value.includes(key)) return ''
  generatingPromptKeys.value.push(key)
  try {
    const res = type === 'character'
      ? await characterAPI.generatePrompt(id, epId.value, force, chatModelOverride(), chatConfigId())
      : type === 'scene'
        ? await sceneAPI.generatePrompt(id, epId.value, force, chatModelOverride(), chatConfigId())
        : await propAPI.generatePrompt(id, epId.value, force, chatModelOverride(), chatConfigId())
    const fp = res?.final_prompt || res?.finalPrompt || ''
    if (fp) applyFinalPrompt(type, id, fp)
    return fp
  } finally {
    generatingPromptKeys.value = generatingPromptKeys.value.filter(k => k !== key)
  }
}

/** 弹窗内生成最终提示词（不生图）；已有最终提示词时重新生成（force） */
async function genAssetFinalPrompt() {
  const detail = assetDetail.value
  if (!detail.open || !detail.item?.id) return
  const force = !!assetFinalPrompt.value
  try {
    const fp = await ensureAssetPrompt(detail.type, detail.item.id, force)
    if (!fp) throw new Error(t('episode.asset.promptGenFailedRetry'))
    assetPromptDraft.value = fp
    assetPromptDirty.value = false
    toast.success(force ? t('episode.asset.promptRegenerated') : t('episode.asset.promptGenerated'))
  } catch (e) {
    toastError(e, { fallback: 'episode.asset.promptGenFailed' })
  }
}

async function copyAssetFinalPrompt() {
  const text = assetPromptDraft.value || assetFinalPrompt.value
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    toast.success(t('episode.asset.promptCopied'))
  } catch {
    toast.error(t('episode.asset.copyFailed'))
  }
}

async function saveAssetDetail() {
  const detail = assetDetail.value
  if (!detail.open || !detail.item?.id) return
  const item = detail.item
  // 只提交真正修改过的字段：无修改保存不应触发后端的提示词失效置空
  const payload = {}
  let infoChanged = false
  if (detail.type === 'character') {
    if (assetDetailDraft.value.appearance !== (item.appearance || '')) payload.appearance = assetDetailDraft.value.appearance
    if (assetDetailDraft.value.styling !== (item.styling || '')) payload.styling = assetDetailDraft.value.styling
    const draftVoice = String(assetDetailDraft.value.voiceStyle || '').trim()
    if (draftVoice !== characterVoiceStyle(item)) payload.voice_style = draftVoice
  } else if (detail.type === 'scene') {
    if (assetDetailDraft.value.prompt !== (item.prompt || '')) payload.prompt = assetDetailDraft.value.prompt
    if (assetDetailDraft.value.lighting !== (item.lighting || '')) payload.lighting = assetDetailDraft.value.lighting
  } else {
    if (assetDetailDraft.value.description !== (item.description || '')) payload.description = assetDetailDraft.value.description
  }
  infoChanged = Object.keys(payload).length > 0
  // 手动编辑过最终提示词才提交；空串视为清空
  if (assetPromptDirty.value) payload.final_prompt = assetPromptDraft.value.trim() || ''
  if (!infoChanged && !assetPromptDirty.value) {
    if (detail.type === 'character' && characterHasVoiceAudio(item)) {
      toast.info(t('episode.asset.voiceAlreadySaved'))
    } else {
      toast.info(t('episode.asset.noChanges'))
    }
    return
  }
  savingAssetDetail.value = true
  try {
    if (detail.type === 'character') await characterAPI.update(item.id, payload)
    else if (detail.type === 'scene') await sceneAPI.update(item.id, payload)
    else await propAPI.update(item.id, payload)
    // 本地同步：手动编辑的提示词以草稿为准；样貌/妆造等视觉信息变更时旧提示词作废（音色不影响定妆提示词）
    const { final_prompt, ...infoPatch } = payload
    if (infoPatch.voice_style !== undefined) infoPatch.voiceStyle = infoPatch.voice_style
    const visualInfoChanged = !!(infoPatch.appearance !== undefined || infoPatch.styling !== undefined
      || infoPatch.prompt !== undefined || infoPatch.lighting !== undefined || infoPatch.description !== undefined)
    const promptValue = assetPromptDirty.value
      ? (payload.final_prompt || null)
      : (visualInfoChanged ? null : (item.final_prompt || item.finalPrompt || null))
    Object.assign(item, infoPatch, { final_prompt: promptValue, finalPrompt: promptValue })
    const list = detail.type === 'character' ? chars.value : detail.type === 'scene' ? scenes.value : propItems.value
    const target = list.find(x => x.id === item.id)
    if (target) Object.assign(target, infoPatch, { final_prompt: promptValue, finalPrompt: promptValue })
    if (assetPromptDirty.value) assetPromptDraft.value = payload.final_prompt || ''
    assetPromptDirty.value = false
    toast.success(t('episode.asset.saved'))
  } catch (e) {
    toastError(e, { fallback: 'episode.asset.saveFailed' })
  } finally {
    savingAssetDetail.value = false
  }
}

function assetImageSrc(item) {
  const raw = item?.image_url || item?.imageUrl || ''
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw) || raw.startsWith('/')) return raw
  return `/${raw}`
}

function assetDetailTitle(detail) {
  if (!detail?.item) return ''
  if (detail.type === 'character') return detail.item.name || t('episode.asset.unnamedChar')
  if (detail.type === 'prop') return detail.item.name || t('episode.asset.unnamedProp')
  return detail.item.location || t('episode.asset.unnamedScene')
}

/** 资产详情弹窗 kicker / aria-label 用长标签 */
function assetTypeLabel(type) {
  return { character: t('episode.asset.typeChar'), scene: t('episode.asset.typeScene'), prop: t('episode.asset.typeProp') }[type] || t('episode.asset.fallbackType')
}

/** 资产详情预览图标题（角色形象/场景图/道具图） */
function assetDetailImageTitle(detail) {
  if (!detail?.item) return ''
  const kindLabel = detail.type === 'character' ? t('episode.asset.charPortrait') : detail.type === 'scene' ? t('episode.asset.sceneImage') : t('common.prop')
  return `${assetDetailTitle(detail)} ${kindLabel}`
}

function characterAppearanceValue(char) {
  return char?.appearance || t('episode.asset.appearanceTodo')
}

function characterStylingValue(char) {
  return char?.styling || t('episode.asset.stylingTodo')
}

function characterVisualSummary(char) {
  return `${t('episode.asset.appearance')}${characterAppearanceValue(char)} · ${t('episode.asset.styling')}${characterStylingValue(char)}`
}

function sceneDescriptionValue(scene) {
  return scene?.prompt || scene?.description || t('episode.asset.sceneDescTodo')
}

function sceneLightingValue(scene) {
  return scene?.lighting || t('episode.asset.sceneLightTodo')
}

function handleImageViewerKeydown(event) {
  if (event.key !== 'Escape') return
  if (imageViewer.value.open) closeImageViewer()
  else if (assetDetail.value.open) closeAssetDetail()
  else if (taskDrawer.value) closeTaskDrawer()
}

onMounted(() => {
  window.addEventListener('keydown', handleImageViewerKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleImageViewerKeydown)
  stopGenTasksPolling()
})

function isPendingSceneImage(id) {
  return pendingSceneImageIds.value.includes(id)
}

function isPendingVideo(id) {
  return pendingVideoIds.value.includes(id)
}

function markVideoPending(storyboardId, minTaskId) {
  if (!storyboardId) return
  if (!isPendingVideo(storyboardId)) pendingVideoIds.value.push(storyboardId)
  const floor = Math.max(0, Number(minTaskId) || 0)
  const prev = Number(pendingVideoMinTaskId.value[storyboardId] || 0)
  pendingVideoMinTaskId.value = {
    ...pendingVideoMinTaskId.value,
    [storyboardId]: Math.max(prev, floor),
  }
}

function clearVideoPending(storyboardId) {
  if (!storyboardId) return
  pendingVideoIds.value = pendingVideoIds.value.filter(id => id !== storyboardId)
  if (pendingVideoMinTaskId.value[storyboardId] != null) {
    const next = { ...pendingVideoMinTaskId.value }
    delete next[storyboardId]
    pendingVideoMinTaskId.value = next
  }
}

function videoFailMessage(id) {
  return failedVideoMessages.value[id] || ''
}

// 内容审核类失败（真人/敏感内容，如火山的 OutputVideoSensitiveContentDetected）：
// 各厂商审核尺度不同，给出切换模型重试的引导
function videoModerationHint(msg) {
  return MODERATION_RE.test(String(msg || '')) ? t('episode.vid.moderationHint') : ''
}

function videoTaskState(sb) {
  // 重绘时旧 video_url 仍在，必须先看 pending，否则会一直显示「已完成」
  if (isPendingVideo(sb?.id)) return 'pending'
  const relayActiveOnSb = serialRelayState.value.running
    && serialRelayState.value.currentStoryboardId === sb?.id
    && !serialRelayState.value.completedIds.includes(sb?.id)
    && !(hasVid(sb) && latestVideoTask(sb?.id)?.status === 'completed')
  if (relayActiveOnSb) return 'pending'
  if (videoFailMessage(sb?.id)) return 'failed'
  if (hasVid(sb)) return 'done'
  return 'ready'
}

function latestVideoTask(id) {
  return genTasks.value.filter(task => task.type === 'video' && task.storyboard_id === id)
    .sort((a, b) => b.id - a.id)[0]
}
const recoverableVideoCount = computed(() => sbs.value.filter(sb => canRecoverVideo(sb.id)).length)
function canRecoverVideo(id) {
  const task = latestVideoTask(id)
  return !!task && task.status === 'failed' && task.error_code !== 'generation_failed'
    && !!(task.task_id || task.result_url)
}
function videoAwaitingDelivery(sb) {
  const task = latestVideoTask(sb?.id)
  return !!task && (!!task.result_url || task.error_code === 'delivery_failed' || task.stage === 'transferring')
}
function videoErrorLabel(id, error) {
  const task = latestVideoTask(id)
  if (task?.error_code === 'delivery_failed' || (task?.result_url && task?.status === 'failed')) return t('episode.recovery.downloadFailed')
  if (task?.error_code === 'submission_unknown') return t('episode.recovery.unknownSubmission')
  return mapError(error)
}
async function copyVideoDiagnostics(id) {
  const task = latestVideoTask(id)
  if (task) await copyTaskDiagnostics(task.id)
}
async function copyTaskDiagnostics(taskId) {
  try {
    const info = await taskAPI.diagnostics(taskId)
    await navigator.clipboard.writeText(JSON.stringify(info, null, 2))
    toast.success(t('episode.recovery.copied'))
  } catch (error) { toastError(error) }
}
async function recoverVideo(sb) {
  const task = latestVideoTask(sb.id)
  if (!task) return
  return recoverTask(task.id, sb.id)
}
async function recoverTask(taskId, storyboardId) {
  if (isPendingVideo(storyboardId)) return
  if (storyboardId) markVideoPending(storyboardId, taskId || 0)
  try {
    await taskAPI.recover(taskId)
    delete failedVideoMessages.value[storyboardId]
    await refresh()
    pollVideoGeneration(taskId, storyboardId)
  } catch (error) {
    clearVideoPending(storyboardId)
    toastError(error)
  }
}

function videoTaskStatusLabel(sb) {
  const state = videoTaskState(sb)
  if (state === 'done') return t('episode.status.done')
  if (state === 'pending') {
    const stage = latestVideoTask(sb.id)?.stage
    if (stage === 'downloading') return t('episode.recovery.downloading')
    if (stage === 'transferring') return t('episode.recovery.transferring')
    // 已有成片再点重绘：显示「重绘中」，与首次生成区分
    return hasVid(sb) ? t('episode.status.regenerating') : t('episode.status.generating')
  }
  if (serialRelayState.value.running && serialRelayState.value.queuedIds.includes(sb?.id)) {
    return '排队接力中'
  }
  if (state === 'failed' && latestVideoTask(sb?.id)?.result_url) return t('episode.recovery.localDownloadFailed')
  if (state === 'failed') return t('episode.status.failed')
  return t('episode.status.todo')
}

function videoTaskActionLabel(sb) {
  if (canRecoverVideo(sb?.id)) return t('episode.recovery.restore')
  if (latestVideoTask(sb?.id)?.status === 'failed') return t('episode.recovery.newGeneration')
  const state = videoTaskState(sb)
  if (state === 'done') return t('episode.asset.regen')
  if (state === 'pending') return t('episode.asset.generating')
  return t('episode.asset.generate')
}

/** description 里的【镜头N】是段内子镜头标记，不是列表序号；展示时去掉，改用「分镜 1/2/3」 */
function videoTaskDisplayTitle(sb, index) {
  const shotNo = index + 1
  const fallback = t('episode.vid.shotN', { n: shotNo })
  const raw = String(sb?.description || '').trim()
  if (!raw) return fallback
  const cleaned = raw
    .replace(/【\s*镜头\s*\d+\s*】/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return fallback
  return `${fallback} · ${cleaned}`
}

const allVideoTaskRows = computed(() => sbs.value.map((sb, index) => {
  const duration = Number(sb.duration || 5)
  const referenceCount = getShotReferenceImages(sb).length
  const sceneName = getSceneName(sb)
  return {
    id: sb.id,
    index,
    storyboard: sb,
    title: videoTaskDisplayTitle(sb, index),
    meta: sceneName,
    duration: Number.isFinite(duration) ? duration : 5,
    referenceCount,
    state: videoTaskState(sb),
    // 只有当前处于失败状态才显示错误,避免重试成功的分镜残留历史错误信息
    error: videoTaskState(sb) === 'failed' ? videoFailMessage(sb.id) : '',
  }
}))
// 列表筛选：点击顶部统计徽章过滤（再点一次取消）
const videoListFilter = ref('')
const videoTaskRows = computed(() => videoListFilter.value
  ? allVideoTaskRows.value.filter(task => task.state === videoListFilter.value)
  : allVideoTaskRows.value)
const videoTaskDoneCount = computed(() => allVideoTaskRows.value.filter(task => task.state === 'done').length)
const videoTaskFailedCount = computed(() => allVideoTaskRows.value.filter(task => task.state === 'failed').length)
function toggleVideoFilter(state) {
  videoListFilter.value = videoListFilter.value === state ? '' : state
}

// ===== 批量视频：选择模式 + 生成前确认（视频生成成本高，避免误触全量触发） =====
const videoSelectMode = ref(false)
const selectedVideoSbIds = ref([])
const batchVideoConfirm = ref({ open: false, targets: [] })
const batchVideoMode = ref('parallel')
const serialRelayState = ref({
  running: false,
  currentIndex: 0,
  total: 0,
  currentStoryboardId: null,
  currentShotNumber: 0,
  queuedIds: [],
  completedIds: [],
  failedIds: [],
  cancelled: false,
})
let serialRelayPollTimer = null
const batchLockedFrameCount = computed(() =>
  (batchVideoConfirm.value.targets || []).filter(
    sb => !!(sb.first_frame_image || sb.firstFrameImage || sb.last_frame_image || sb.lastFrameImage),
  ).length,
)
async function stopSerialRelay() {
  if (!serialRelayState.value.running || !epId.value) return
  serialRelayState.value.cancelled = true
  try {
    await episodeAPI.stopBatchVideoRelay(epId.value)
    toast.info('将在当前分镜完成后停止后续串行接力')
  } catch (e) {
    toastError(e)
  }
}
function applySerialRelaySnapshot(snap) {
  if (!snap) return
  const wasRunning = serialRelayState.value.running
  serialRelayState.value = {
    running: !!snap.running,
    currentIndex: Number(snap.currentIndex || 0),
    total: Number(snap.total || 0),
    currentStoryboardId: snap.currentStoryboardId ?? null,
    currentShotNumber: Number(snap.currentShotNumber || 0),
    queuedIds: Array.isArray(snap.queuedIds) ? snap.queuedIds : [],
    completedIds: Array.isArray(snap.completedIds) ? snap.completedIds : [],
    failedIds: Array.isArray(snap.failedIds) ? snap.failedIds : [],
    cancelled: !!snap.cancelled,
  }
  if (snap.running) {
    ensureSerialRelayPolling()
  } else {
    stopSerialRelayPolling()
    if (wasRunning && snap.total > 0) {
      void refresh()
      const okCount = Array.isArray(snap.completedIds) ? snap.completedIds.length : 0
      if (snap.cancelled) {
        toast.info(`已停止串行接力（已完成 ${okCount}/${snap.total} 镜）`)
      } else {
        toast.success(`串行首尾帧接力完成（成功 ${okCount}/${snap.total} 镜）`)
      }
    }
  }
}
async function syncSerialRelayStatus() {
  if (!epId.value) return
  try {
    const snap = await episodeAPI.getBatchVideoRelay(epId.value)
    const prevDone = serialRelayState.value.completedIds.length + serialRelayState.value.failedIds.length
    const prevIdx = serialRelayState.value.currentIndex
    applySerialRelaySnapshot(snap)
    const nextDone = (snap?.completedIds?.length || 0) + (snap?.failedIds?.length || 0)
    if (snap?.running && (nextDone !== prevDone || Number(snap.currentIndex || 0) !== prevIdx)) {
      await refresh()
    }
  } catch { /* ignore */ }
}
function ensureSerialRelayPolling() {
  if (serialRelayPollTimer) return
  serialRelayPollTimer = setInterval(() => { void syncSerialRelayStatus() }, 4000)
}
function stopSerialRelayPolling() {
  if (serialRelayPollTimer) {
    clearInterval(serialRelayPollTimer)
    serialRelayPollTimer = null
  }
}
watch(() => epId.value, (id) => {
  stopSerialRelayPolling()
  if (id) void syncSerialRelayStatus()
}, { immediate: true })
onUnmounted(stopSerialRelayPolling)
/** 重新生成计费确认（不用 window.confirm，避免与页面弹层互相卡住） */
const regenConfirm = ref({ open: false, resolve: null })

function askRegenConfirm() {
  return new Promise((resolve) => {
    regenConfirm.value.resolve?.(false)
    regenConfirm.value = { open: true, resolve }
  })
}

function answerRegenConfirm(ok) {
  const resolve = regenConfirm.value.resolve
  regenConfirm.value = { open: false, resolve: null }
  resolve?.(!!ok)
}

function isVideoSbSelected(id) { return selectedVideoSbIds.value.includes(id) }
function toggleVideoSbSelect(id) {
  selectedVideoSbIds.value = isVideoSbSelected(id)
    ? selectedVideoSbIds.value.filter(item => item !== id)
    : [...selectedVideoSbIds.value, id]
}
function toggleVideoSelectMode() {
  videoSelectMode.value = !videoSelectMode.value
  if (!videoSelectMode.value) selectedVideoSbIds.value = []
}
function onVideoTaskRowClick(sb) {
  if (videoSelectMode.value) toggleVideoSbSelect(sb.id)
  else selectedSb.value = sb
}

// 旁白角色识别：按内容语言的关键词匹配（提取产物中的旁白角色不参与画面生成）
function isNarratorCharacter(char) {
  const text = `${char?.name || ''} ${char?.role || ''}`.toLowerCase()
  return ['旁白', '画外音', 'narrator', 'ナレーター', 'ナレーション', '내레이션', '해설'].some(k => text.includes(k))
}

const visualChars = computed(() => chars.value.filter(c => !isNarratorCharacter(c)))
const lockedVideoConfigId = computed(() => episode.value?.video_config_id || episode.value?.videoConfigId || null)
// 集视频分辨率：顶栏直接修改（持久化 episodes.resolution，生成任务按此值锁定）。
// 内部统一存 480p/720p/1080p 三档，界面按当前选中的视频模型显示厂商原生档位
// （Seedance 480p/720p、MiniMax 768P/2K、Wan 3.0 480P/720P/1080P），适配器再映射为官方枚举
const RESOLUTION_TIERS = {
  volcengine: ['480p', '720p'],
  seedance26: ['720p', '1080p'],
  seedance26flash: ['480p', '720p', '1080p'],
  minimax: ['720p', '1080p'],
  minimaxLite: ['480p', '720p'],
  aliyun: ['480p', '720p', '1080p'],
  grok: ['480p', '720p', '1080p'],
  // gemini-omni：360p / 720p / 1080p（内部键仍用 480/720/1080）
  geminiOmni: ['480p', '720p', '1080p'],
  // openai 兼容网关（Real-API）按模型再细分，见 resolveVideoResolutionProfile
  openai: ['480p', '720p'],
}
const RESOLUTION_DISPLAY = {
  volcengine: { '480p': '480p', '720p': '720p', '1080p': '720p' },
  seedance26: { '480p': '720p', '720p': '720p', '1080p': '1080p' },
  seedance26flash: { '480p': '480p', '720p': '720p', '1080p': '1080p' },
  minimax: { '480p': '768P', '720p': '768P', '1080p': '2K' },
  minimaxLite: { '480p': '480P', '720p': '768P', '1080p': '768P' },
  aliyun: { '480p': '480P', '720p': '720P', '1080p': '1080P' },
  grok: { '480p': '480p', '720p': '720p', '1080p': '1080p' },
  geminiOmni: { '480p': '360p', '720p': '720p', '1080p': '1080p' },
  openai: { '480p': '480p', '720p': '720p', '1080p': '720p' },
}
/** Real-API / openai provider 时按模型推断档位配置键 */
function resolveVideoResolutionProfile(provider, model) {
  const p = String(provider || '').toLowerCase()
  const m = String(model || '').toLowerCase()
  if (p === 'openai' || p === 'real-api') {
    if (m.includes('seedance-2-6-flash') || m.includes('seedance-2.6-flash')) return 'seedance26flash'
    if (m.includes('seedance-2-6') || m.includes('seedance-2.6')) return 'seedance26'
    if (m.includes('minimax-h3-lite')) return 'minimaxLite'
    if (m.includes('minimax-h3') || m === 'minimax-h3') return 'minimax'
    if (m.includes('grok-imagine-video')) return 'grok'
    if (m.includes('gemini-omni')) return 'geminiOmni'
    if (
      m === 'happywan'
      || m.startsWith('happywan-')
      || m.includes('happywan')
      || m.startsWith('wan3')
      || m.includes('wan-3')
      || m.includes('wan3.0')
    ) return 'aliyun'
    return 'volcengine' // seedance 2.5 等默认 480/720
  }
  return RESOLUTION_TIERS[p] ? p : 'volcengine'
}
const resolutionProvider = computed(() => {
  const cfg = selectedVideoConfig.value
  // 用当前选中的视频模型（不是配置列表首位），否则 gemini-omni 仍会按 Seedance 显示/理解成 480p
  const selected = bareModelName(videoModel.value)
  const fallback = Array.isArray(cfg?.model) ? cfg.model[0] : (cfg?.model || '')
  return resolveVideoResolutionProfile(cfg?.provider, selected || fallback)
})
const RESOLUTION_COST_LABEL = {
  '480p': '1x 省费',
  '720p': '约 1.5x 费用',
  '1080p': '约 1.8x 费用',
}
const resolutionOptions = computed(() => RESOLUTION_TIERS[resolutionProvider.value].map(key => ({
  key,
  model: `${RESOLUTION_DISPLAY[resolutionProvider.value][key]} · ${t(`episode.resolution.${key === '480p' ? 'smooth' : key === '720p' ? 'hd' : 'uhd'}`)}`,
  priceLabel: RESOLUTION_COST_LABEL[key] || '',
})))
const episodeResolution = computed({
  get: () => {
    const v = episode.value?.resolution
    if (resolutionOptions.value.some(o => o.key === v)) return v
    return resolutionOptions.value.some(o => o.key === '480p') ? '480p' : (resolutionOptions.value[0]?.key || '480p')
  },
  set: (val) => { void changeEpisodeResolution(val) },
})
async function changeEpisodeResolution(val) {
  if (!episode.value || val === episodeResolution.value) return
  const prev = episode.value.resolution
  episode.value.resolution = val
  const label = resolutionOptions.value.find(o => o.key === val)?.model || val
  try {
    await episodeAPI.update(epId.value, { resolution: val })
    toast.success(t('episode.vid.resolutionSwitched', { label }))
  } catch (e) {
    episode.value.resolution = prev
    toastError(e)
  }
}
// 画面比例在创建项目时固定，视频生成统一使用
const dramaAspectRatio = computed(() => drama.value?.aspect_ratio || drama.value?.aspectRatio || '16:9')

// 生成可选模型列表：配置中的模型数组（首位为配置默认）；API 可能返回数组或 JSON 字符串
function configModels(cfg) {
  const raw = cfg?.model
  if (!raw) return []
  if (Array.isArray(raw)) return raw.filter(Boolean)
  try { const m = JSON.parse(raw); return Array.isArray(m) ? m.filter(Boolean) : [m].filter(Boolean) } catch { return [raw].filter(Boolean) }
}
// 汇总该类型全部启用配置的模型（按 厂商+模型 去重，按优先级排序），选中模型时连同所属配置一起调用
// 选中值使用 'provider/model' 复合键：同名模型可能来自不同厂商（如中转站与官方），必须区分
function collectModelOptions(cfgs) {
  const seen = new Set()
  const out = []
  const sorted = [...cfgs].filter(c => c.is_active).sort((a, b) => (b.priority || 0) - (a.priority || 0))
  for (const c of sorted) {
    for (const m of configModels(c)) {
      const key = `${c.provider}/${m}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ key, model: m, provider: c.provider, configId: c.id, configName: c.name || c.provider })
    }
  }
  return out
}
// 复合键 → 裸模型名（后端适配器按厂商校验模型名，不能带 provider 前缀）
function bareModelName(key) {
  if (!key) return ''
  const i = key.indexOf('/')
  return i >= 0 ? key.slice(i + 1) : key
}
function ownerConfigId(options, key) {
  return key ? (options.find(o => o.key === key)?.configId || undefined) : undefined
}
function hasMultiConfigs(options) {
  return new Set(options.map(o => o.configId)).size > 1
}
const { ensureLoaded: ensureRealApiPrices, priceLabelOf } = useRealApiModelPrices()

const textModelOptions = computed(() => collectModelOptions(textConfigs.value))
const imageModelOptions = computed(() => collectModelOptions(imageConfigs.value).map((o) => ({
  ...o,
  priceLabel: priceLabelOf(o.model),
})))
const videoModelOptions = computed(() => collectModelOptions(videoConfigs.value).map((o) => ({
  ...o,
  priceLabel: priceLabelOf(o.model),
})))
const selectedVideoConfig = computed(() => {
  const selected = videoModelOptions.value.find(option => option.key === videoModel.value)
  if (selected) return videoConfigs.value.find(config => config.id === selected.configId)
  const locked = videoConfigs.value.find(config => config.id === lockedVideoConfigId.value && config.is_active)
  if (locked) return locked
  return [...videoConfigs.value]
    .filter(config => config.is_active)
    .sort((a, b) => (b.priority || 0) - (a.priority || 0))[0]
})
function isHappyWanModel(name) {
  const m = String(name || '').toLowerCase()
  return m === 'happywan' || m.startsWith('happywan-') || m.includes('happywan')
}
const isWan3Video = computed(() => selectedVideoConfig.value?.provider === 'aliyun'
  || bareModelName(videoModel.value).startsWith('wan3.0-video')
  || isHappyWanModel(bareModelName(videoModel.value)))

// 参考图上限（Wan / happywan 10 张，其他模型 9 张），绑定素材收集与 @名字 映射统一读取
const refImageLimit = computed(() => isWan3Video.value ? 10 : 9)

const isComfyVideo = computed(() => {
  const p = String(selectedVideoConfig.value?.provider || '').toLowerCase()
  return p === 'comfyui' || p === 'comfyui_cloud'
})

// 参考音频上限：Wan / happywan ≤5，其余云模型 ≤3；Comfy 不支持
const refAudioLimit = computed(() => {
  if (isComfyVideo.value) return 0
  return isWan3Video.value ? 5 : 3
})

// 本次生成的生效配置（模型/分辨率/时长），用于右侧小结与批量确认弹窗
const effectiveVideoModelLabel = computed(() => {
  const explicit = bareModelName(videoModel.value)
  if (explicit) return explicit
  return configModels(selectedVideoConfig.value)[0] || ''
})
const episodeResolutionLabel = computed(() =>
  resolutionOptions.value.find(o => o.key === episodeResolution.value)?.model || episodeResolution.value)
// 短档位标签（480p / 768P / 2K 等厂商原生档位），用于底部生效配置小结
const episodeResolutionShort = computed(() =>
  RESOLUTION_DISPLAY[resolutionProvider.value][episodeResolution.value] || episodeResolution.value)
const effectiveVideoDuration = computed(() => Number(selectedSb.value?.duration || 10))
const batchVideoTotalDuration = computed(() =>
  batchVideoConfirm.value.targets.reduce((sum, sb) => sum + (Number(sb.duration) || 5), 0))

/** Real-API 粗估：视频 ¥0.8/秒、图片 ¥0.5/张；余额按约 7.2 汇率折人民币比对（仅预检） */
const VIDEO_ESTIMATE_CNY_PER_SEC = 0.8
const IMAGE_ESTIMATE_CNY_PER_IMAGE = 0.5
const USD_TO_CNY_ESTIMATE = 7.2
const REAL_API_HOST_RE = /real-api\.yunfm\.cn/i

function isRealApiConfig(cfg) {
  if (!cfg) return false
  const url = String(cfg.base_url || cfg.baseUrl || '')
  const name = String(cfg.name || '')
  return REAL_API_HOST_RE.test(url) || /real[\s_-]?api/i.test(name)
}

const selectedImageConfig = computed(() => {
  const selected = imageModelOptions.value.find(option => option.key === imageModel.value)
  if (selected) return imageConfigs.value.find(config => config.id === selected.configId)
  return [...imageConfigs.value]
    .filter(config => config.is_active)
    .sort((a, b) => (b.priority || 0) - (a.priority || 0))[0]
})

const batchEstimate = ref({
  applicable: false,
  loading: false,
  estimatedCny: 0,
  balanceUsd: null,
  balanceCny: null,
  ok: true,
})
const batchImageBalance = ref({ open: false, count: 0 })

async function fetchRealApiBalanceCny() {
  const account = await aiConfigAPI.getRealApiAccount()
  if (!account?.username && account?.user_id == null) return null
  const res = await aiConfigAPI.realApiBalance({
    user_id: account.user_id,
    username: account.username,
    password: account.password || '123456',
  })
  const balanceUsd = res?.balance_usd == null ? null : Number(res.balance_usd)
  if (balanceUsd == null || !Number.isFinite(balanceUsd)) return null
  return Math.round(balanceUsd * USD_TO_CNY_ESTIMATE * 10) / 10
}

async function checkRealApiBudget(cfg, estimatedCny) {
  if (!isRealApiConfig(cfg)) {
    return { applicable: false, loading: false, estimatedCny: 0, balanceUsd: null, balanceCny: null, ok: true }
  }
  const need = Math.round(Number(estimatedCny || 0) * 10) / 10
  try {
    const balanceCny = await fetchRealApiBalanceCny()
    const ok = balanceCny == null ? true : balanceCny + 1e-6 >= need
    return { applicable: true, loading: false, estimatedCny: need, balanceUsd: null, balanceCny, ok }
  } catch {
    return { applicable: true, loading: false, estimatedCny: need, balanceUsd: null, balanceCny: null, ok: true }
  }
}

async function refreshBatchBalanceEstimate(targets) {
  const cfg = selectedVideoConfig.value
  if (!isRealApiConfig(cfg)) {
    batchEstimate.value = { applicable: false, loading: false, estimatedCny: 0, balanceUsd: null, balanceCny: null, ok: true }
    return
  }
  const seconds = (targets || []).reduce((sum, sb) => sum + (Number(sb.duration) || 5), 0)
  const estimatedCny = seconds * VIDEO_ESTIMATE_CNY_PER_SEC
  batchEstimate.value = { applicable: true, loading: true, estimatedCny, balanceUsd: null, balanceCny: null, ok: true }
  batchEstimate.value = await checkRealApiBudget(cfg, estimatedCny)
}

/** Real-API 图片批量：余额不足则弹醒目提醒并阻断；足够或非 Real-API 则放行 */
async function ensureRealApiImageBatchBudget(imageCount) {
  const n = Math.max(0, Number(imageCount) || 0)
  if (!n) return true
  const cfg = selectedImageConfig.value
  if (!isRealApiConfig(cfg)) return true
  const result = await checkRealApiBudget(cfg, n * IMAGE_ESTIMATE_CNY_PER_IMAGE)
  if (result.applicable && !result.ok) {
    batchImageBalance.value = { open: true, count: n }
    return false
  }
  return true
}

function openBatchVideoConfirm(pool) {
  const targets = pool.filter(s => !isPendingVideo(s.id))
  if (!targets.length) { toast.info(t('episode.vid.noneToGenerate')); return }
  batchVideoConfirm.value = { open: true, targets }
  void refreshBatchBalanceEstimate(targets)
}
function batchVideos() {
  // 选择模式且有勾选 → 仅所选（允许重出已完成镜头）；否则全部未完成（待生成+失败）
  const useSelection = videoSelectMode.value && selectedVideoSbIds.value.length
  const pool = useSelection
    ? sbs.value.filter(s => selectedVideoSbIds.value.includes(s.id))
    : sbs.value.filter(s => !hasVid(s))
  openBatchVideoConfirm(pool)
}
async function retryFailedVideos() {
  await Promise.allSettled(sbs.value.filter(sb => canRecoverVideo(sb.id)).map(recoverVideo))
}

async function goBatchRecharge() {
  batchVideoConfirm.value = { open: false, targets: [] }
  batchImageBalance.value = { open: false, count: 0 }
  await openRealApiRecharge()
}

function confirmBatchVideos() {
  if (batchEstimate.value.applicable && !batchEstimate.value.ok) {
    void goBatchRecharge()
    return
  }
  const targets = [...batchVideoConfirm.value.targets]
  const mode = targets.length >= 2 ? batchVideoMode.value : 'parallel'
  batchVideoConfirm.value = { open: false, targets: [] }
  if (!targets.length) return
  if (videoSelectMode.value) toggleVideoSelectMode()
  if (mode === 'relay') {
    void runSerialRelayBatch(targets)
    return
  }
  const ids = targets.map(s => s.id)
  targets.forEach(sb => genVid(sb, { silent: true }))
  toast.success(t('episode.vid.batchStarted', { n: ids.length }))
  watchAsyncResult(() => ids.every(id => {
    if (!isPendingVideo(id)) return true
    const task = latestVideoTask(id)
    if (task?.status === 'completed' || task?.status === 'failed') {
      clearVideoPending(id)
      return true
    }
    return false
  }), 80, 4000)
}

async function runSerialRelayBatch(targets) {
  if (!epId.value) return
  if (serialRelayState.value.running) {
    toast.info('当前已有串行接力任务在运行中')
    return
  }
  const ordered = [...targets].sort((a, b) =>
    Number(a.storyboard_number ?? a.storyboardNumber ?? 0) - Number(b.storyboard_number ?? b.storyboardNumber ?? 0),
  )
  try {
    const payload = {
      model: bareModelName(videoModel.value) || undefined,
      config_id: ownerConfigId(videoModelOptions.value, videoModel.value),
      aspect_ratio: dramaAspectRatio.value,
      resolution: episodeResolution.value || undefined,
      generate_audio: true,
      items: ordered.map((sb, idx) => ({
        storyboard_id: sb.id,
        shot_number: Number(sb.storyboard_number ?? sb.storyboardNumber ?? (idx + 1)),
        prompt: resolveVideoPromptWithVoice(sb),
        duration: Number(sb.duration || 10),
        reference_image_urls: getShotReferenceImages(sb),
        reference_audio_urls: getShotReferenceAudios(sb, { notifySkip: false }),
        first_frame_url: sb.first_frame_image || sb.firstFrameImage || undefined,
        last_frame_url: sb.last_frame_image || sb.lastFrameImage || undefined,
      })),
    }
    const snap = await episodeAPI.startBatchVideoRelay(epId.value, payload)
    applySerialRelaySnapshot(snap)
    toast.success(`已启动后台串行首尾帧接力（共 ${ordered.length} 镜），刷新或切页也不会中断`)
  } catch (e) {
    toastError(e)
  }
}

// 配置变化后校验持久化的模型是否仍存在（配置被删/模型被移除时回退默认，避免把失效模型传给后端）
function pruneStaleModel(modelRef, optionsRef) {
  watch(optionsRef, opts => {
    if (!modelRef.value || !opts.length) return
    if (opts.some(o => o.key === modelRef.value)) return
    // 旧版本地存储只有裸模型名：能对上则升级为复合键，对不上回退默认
    const legacy = opts.filter(o => o.model === modelRef.value)
    modelRef.value = legacy.length ? legacy[0].key : ''
  }, { immediate: true })
}
pruneStaleModel(chatModel, textModelOptions)
pruneStaleModel(imageModel, imageModelOptions)
pruneStaleModel(videoModel, videoModelOptions)
pruneStaleModel(variantImageModel, imageModelOptions)
const textModelMultiCfg = computed(() => hasMultiConfigs(textModelOptions.value))
const imageModelMultiCfg = computed(() => hasMultiConfigs(imageModelOptions.value))
const videoModelMultiCfg = computed(() => hasMultiConfigs(videoModelOptions.value))
/** 顶栏图片模型生效名（造型变体「跟随」默认项展示） */
const effectiveImageModelLabel = computed(() => {
  const explicit = bareModelName(imageModel.value)
  if (explicit) return explicit
  return imageModelOptions.value[0]?.model || t('common.default')
})

// Production step helpers
// ========== 任务列表面板 ==========
function latestTaskByEntityId(tasks, idKey) {
  const latest = new Map()
  for (const t of tasks) {
    const eid = t[idKey]
    if (!eid) continue
    const prev = latest.get(eid)
    if (!prev
      || String(t.created_at || '') > String(prev.created_at || '')
      || (String(t.created_at || '') === String(prev.created_at || '') && t.id > prev.id)) {
      latest.set(eid, t)
    }
  }
  return latest
}

function imagePendingKey(kind, id) {
  return `${kind}:${id}`
}

function imageTaskIdKey(kind) {
  return kind === 'character' ? 'character_id' : kind === 'scene' ? 'scene_id' : 'prop_id'
}

function latestImageTask(kind, id) {
  const idKey = imageTaskIdKey(kind)
  return genTasks.value
    .filter(task => task.type === 'image' && Number(task[idKey]) === Number(id))
    .sort((a, b) => b.id - a.id)[0]
}

function markImagePending(kind, id, minTaskId) {
  if (!id) return
  if (kind === 'character') {
    if (!isPendingCharImage(id)) pendingCharImageIds.value.push(id)
  } else if (kind === 'scene') {
    if (!isPendingSceneImage(id)) pendingSceneImageIds.value.push(id)
  } else if (kind === 'prop') {
    if (!isPendingPropImage(id)) pendingPropImageIds.value.push(id)
  }
  const key = imagePendingKey(kind, id)
  const floor = Math.max(0, Number(minTaskId) || 0)
  const prev = Number(pendingImageMinTaskId.value[key] || 0)
  pendingImageMinTaskId.value = {
    ...pendingImageMinTaskId.value,
    [key]: Math.max(prev, floor),
  }
}

/** 资产图：用 sys_task 收敛「生成中」；失败时退出 pending 并提示（含余额不足弹框） */
function syncAssetImagePendingFromTasks() {
  const imageTasks = genTasks.value.filter(t => t.type === 'image')
  const groups = [
    { kind: 'character', idKey: 'character_id', pendingRef: pendingCharImageIds },
    { kind: 'scene', idKey: 'scene_id', pendingRef: pendingSceneImageIds },
    { kind: 'prop', idKey: 'prop_id', pendingRef: pendingPropImageIds },
  ]

  const failMsgs = []
  const nextMin = {}
  for (const g of groups) {
    const latest = latestTaskByEntityId(imageTasks, g.idKey)
    const wasPending = new Set(g.pendingRef.value)
    const pending = new Set()
    for (const [eid, t] of latest) {
      const minId = Number(pendingImageMinTaskId.value[imagePendingKey(g.kind, eid)] || 0)
      if (t.status === 'processing') {
        // 重绘中：即使旧图还在，也要保持生成中
        pending.add(eid)
        continue
      }
      if (t.status === 'failed') {
        if (wasPending.has(eid) && t.id >= minId) {
          failMsgs.push(t.error_msg || t.errorMsg || 'Generation failed')
        } else if (wasPending.has(eid) && t.id < minId) {
          pending.add(eid)
        }
        continue
      }
      // completed：仍是点击前的旧完成任务 → 继续显示重绘中
      if (wasPending.has(eid) && t.id < minId) pending.add(eid)
    }
    // 刚点击、任务尚未入库时保留本地 pending，避免闪退
    for (const id of wasPending) if (!latest.has(id)) pending.add(id)
    for (const id of pending) {
      const key = imagePendingKey(g.kind, id)
      if (pendingImageMinTaskId.value[key] != null) nextMin[key] = pendingImageMinTaskId.value[key]
    }
    const next = [...pending]
    const prev = g.pendingRef.value
    if (next.length !== prev.length || next.some((id, i) => id !== prev[i])) {
      g.pendingRef.value = next
    }
  }
  pendingImageMinTaskId.value = nextMin
  // 批量失败时余额不足只弹一次；其他错误各提示一次
  let balanceShown = false
  for (const msg of failMsgs) {
    if (classifyError(msg) === 'balance') {
      if (balanceShown) continue
      balanceShown = true
    }
    toastError(msg)
  }
}

async function loadGenTasks() {
  if (!epId.value) return
  try {
    const data = await taskAPI.listByEpisode(epId.value)
    genTasks.value = data?.tasks || []
    genMerges.value = data?.merges || []

    // 生成中/失败状态只存在内存里,页面刷新后丢失;从 sys_task 记录按分镜恢复,
    // 否则已失败的镜头刷新后会退化成"待生成"
    const videoTasks = genTasks.value.filter(t => t.type === 'video' && t.storyboard_id)
    // 每个分镜只取最新一条任务(created_at 降序、id 兜底),旧任务不干预当前状态
    const latestBySb = latestTaskByEntityId(videoTasks, 'storyboard_id')
    // pending/failed 全量重建而非与现有值并集——否则刷新恢复的"生成中"在任务失败后
    // 永不消退(videoTaskState 中 pending 优先于 failed,重试按钮还被禁用)
    const pending = new Set()
    const failed = {}
    for (const [sbId, t] of latestBySb) {
      if (t.status === 'processing') {
        // 重绘中：即使旧视频还在，也要保持生成中
        pending.add(sbId)
        continue
      }
      if (t.status === 'failed') {
        // 重绘失败：保留失败态（可仍播放旧视频），便于再次重试
        failed[sbId] = t.error_msg || 'Task failed'
      }
      // completed：不进 pending/failed；有成片则列表显示已完成
    }
    // 刚点击重绘：新任务未入库，或列表仍是旧 completed（id < minTaskId）时保留 pending
    for (const id of pendingVideoIds.value) {
      const t = latestBySb.get(id)
      const minId = Number(pendingVideoMinTaskId.value[id] || 0)
      if (!t) {
        pending.add(id)
        continue
      }
      // 仍是点击前的旧完成任务 → 继续显示重绘中；新任务已 completed/failed 则不再保留
      if (t.status === 'completed' && t.id < minId) pending.add(id)
    }
    for (const id of Object.keys(failedVideoMessages.value)) {
      if (!latestBySb.has(Number(id))) failed[id] = failedVideoMessages.value[id]
    }
    pendingVideoIds.value = [...pending]
    // 已不在 pending 的分镜清掉 minTaskId，避免脏数据
    const nextMin = {}
    for (const id of pending) {
      if (pendingVideoMinTaskId.value[id] != null) nextMin[id] = pendingVideoMinTaskId.value[id]
    }
    pendingVideoMinTaskId.value = nextMin
    failedVideoMessages.value = failed

    syncAssetImagePendingFromTasks()
    syncVariantImagePendingFromTasks()
  } catch { /* 静默失败,不打断其他刷新 */ }
}

function stopGenTasksPolling() {
  if (genTasksTimer) { clearInterval(genTasksTimer); genTasksTimer = null }
}

const genTaskActiveCount = computed(() =>
  genTasks.value.filter(t => t.status === 'processing').length +
  genMerges.value.filter(m => m.status === 'processing' || m.status === 'pending').length
)
const genTaskDoneCount = computed(() =>
  genTasks.value.filter(t => t.status === 'completed').length +
  genMerges.value.filter(m => m.status === 'completed').length
)
const genTaskFailedCount = computed(() =>
  genTasks.value.filter(t => t.status === 'failed').length +
  genMerges.value.filter(m => m.status === 'failed').length
)

function genTaskTargetLabel(task) {
  if (task.storyboard_id) {
    const sb = sbs.value.find(x => x.id === task.storyboard_id)
    return t('episode.tasks.sbN', { n: sb?.storyboard_number ?? sb?.storyboardNumber ?? task.storyboard_id })
  }
  if (task.character_id) {
    const c = chars.value.find(x => x.id === task.character_id)
    return `${t('common.role')} · ${c?.name || task.character_id}`
  }
  if (task.scene_id) {
    const s = scenes.value.find(x => x.id === task.scene_id)
    return `${t('common.scene')} · ${s?.location || task.scene_id}`
  }
  if (task.prop_id) {
    const p = propItems.value.find(x => x.id === task.prop_id)
    return `${t('common.prop')} · ${p?.name || task.prop_id}`
  }
  return t('episode.tasks.generic')
}

// 统一行结构：image / video / merge 三类合并按时间倒序
const genTaskRows = computed(() => {
  const taskRows = genTasks.value.map(t => ({
    key: `task-${t.id}`,
    kind: t.type, // image | video
    id: t.id,
    targetLabel: genTaskTargetLabel(t),
    provider: t.provider || '',
    model: t.model || '',
    status: t.status || 'processing',
    errorMsg: t.error_msg || '',
    storyboardId: t.storyboard_id,
    recoverable: t.type === 'video' && t.error_code !== 'generation_failed' && !!(t.task_id || t.result_url),
    previewUrl: t.local_path || t.result_url || '',
    prompt: t.prompt || '',
    createdAt: t.created_at || '',
    completedAt: t.completed_at || '',
  }))
  const mergeRows = genMerges.value.map(m => ({
    key: `merge-${m.id}`,
    kind: 'merge',
    id: m.id,
    targetLabel: t('episode.tasks.fullMerge'),
    provider: m.provider || 'ffmpeg',
    model: m.model || '',
    status: m.status || 'pending',
    errorMsg: m.error_msg || '',
    previewUrl: m.merged_url || '',
    prompt: '',
    createdAt: m.created_at || '',
    completedAt: m.completed_at || '',
  }))
  return [...taskRows, ...mergeRows].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
})

function genTaskKindLabel(kind) {
  return kind === 'image' ? t('common.serviceType.image') : kind === 'video' ? t('common.serviceType.video') : t('episode.tasks.mergeKind')
}

function genTaskStatusLabel(status) {
  if (status === 'completed') return t('episode.status.done')
  if (status === 'failed') return t('episode.status.failed')
  return t('episode.status.generating')
}

// 映射到现有 video-task-status 的样式类:is-done / is-pending / is-failed
function genTaskStateClass(status) {
  if (status === 'completed') return 'done'
  if (status === 'failed') return 'failed'
  return 'pending'
}

// local_path 为站内相对路径补 '/',远端 result_url 原样使用
function genTaskPreviewSrc(url) {
  if (!url) return ''
  return /^https?:\/\//.test(url) ? url : '/' + url
}

function genTaskDuration(row) {
  if (!row.createdAt || !row.completedAt) return ''
  const ms = new Date(row.completedAt).getTime() - new Date(row.createdAt).getTime()
  if (!Number.isFinite(ms) || ms < 0) return ''
  return ms >= 60000 ? `${Math.floor(ms / 60000)}m${Math.round((ms % 60000) / 1000)}s` : `${Math.round(ms / 1000)}s`
}

// 后端任务在刷新/重启后仍可能运行，工作台持续同步，不依赖抽屉是否打开。
// 资产图「生成中」也要轮询：余额不足等失败后 sys_task 已 failed，但内存 pending 需靠刷新收敛。
let refreshingTasks = false
watch(
  () => [
    genTaskActiveCount.value,
    pendingCharImageIds.value.length,
    pendingSceneImageIds.value.length,
    pendingPropImageIds.value.length,
    pendingVariantIds.value.length,
  ],
  ([active, charN, sceneN, propN, variantN]) => {
    stopGenTasksPolling()
    const needPoll = active > 0 || charN > 0 || sceneN > 0 || propN > 0 || variantN > 0
    if (!needPoll) return
    genTasksTimer = setInterval(async () => {
      if (refreshingTasks) return
      refreshingTasks = true
      try { await refresh() } finally { refreshingTasks = false }
    }, 4000)
  },
)

const productionBlockMessage = computed(() => {
  if (!scriptContent.value) return t('episode.prod.scriptFirst')
  return ''
})
const productionBlockActionLabel = computed(() => {
  if (!scriptContent.value) return t('episode.export.gotoScript')
  return t('episode.prod.goBack')
})
function goProductionBlockTarget() {
  if (!scriptContent.value) {
    panel.value = 'script'
    scriptStep.value = rawContent.value ? 1 : 0
    return
  }
  panel.value = 'production'
  prodTab.value = 'assets'
}
const stepLabels = computed(() => [t('episode.script.raw'), t('episode.script.rewrite')])

const charImgCount = computed(() => visualChars.value.filter(c => c.image_url || c.imageUrl).length)
const sceneImgCount = computed(() => scenes.value.filter(s => s.image_url || s.imageUrl).length)
const propImgCount = computed(() => propItems.value.filter(p => p.image_url || p.imageUrl).length)
const shotVidCount = computed(() => sbs.value.filter(s => s.video_url || s.videoUrl).length)
const visualCharTotal = computed(() => visualChars.value.length)
const pendingCharacterImageCount = computed(() => Math.max(visualCharTotal.value - charImgCount.value, 0))
const pendingSceneImageCount = computed(() => Math.max(scenes.value.length - sceneImgCount.value, 0))
const pendingAssetImageCount = computed(() => pendingCharacterImageCount.value + pendingSceneImageCount.value)
const assetTotalCount = computed(() => visualCharTotal.value + scenes.value.length + propItems.value.length)
const assetReadyCount = computed(() => charImgCount.value + sceneImgCount.value + propImgCount.value)

const prodTabDefs = computed(() => [
  { id: 'assets', label: t('episode.prod.assets'), icon: FolderKanban, badge: assetTotalCount.value ? `${assetReadyCount.value}/${assetTotalCount.value}` : '' },
  { id: 'videos', label: t('episode.prod.videos'), icon: Clapperboard, badge: sbs.value.length ? `${shotVidCount.value}/${sbs.value.length}` : '' },
])

const mainStageDefs = computed(() => ([
  { id: 'script', label: t('episode.stage.script'), desc: t('episode.stage.scriptDesc'), icon: FileText },
  { id: 'assets', label: t('episode.prod.assets'), desc: t('episode.stage.assetsDesc'), icon: FolderKanban },
  { id: 'videos', label: t('episode.stage.videos'), desc: t('episode.stage.videosDesc'), icon: Clapperboard },
  { id: 'export', label: t('episode.stage.export'), desc: t('episode.stage.exportDesc'), icon: Download },
]))

const sidebarSections = computed(() => ([
  {
    id: 'script',
    label: t('episode.stage.script'),
    items: [
      { key: 'script:raw', label: t('episode.script.raw'), desc: '', icon: FileText },
      { key: 'script:rewrite', label: t('episode.script.rewrite'), desc: '', icon: FileText },
    ],
  },
  {
    id: 'production',
    label: t('episode.stage.production'),
    items: [
      { key: 'prod:assets', label: t('episode.prod.assets'), desc: '', icon: Users },
      { key: 'prod:videos', label: t('episode.prod.videos'), desc: '', icon: Clapperboard },
    ],
  },
  {
    id: 'export',
    label: t('episode.stage.export'),
    items: [
      { key: 'export:merge', label: t('episode.stage.mergeExport'), desc: '', icon: Download },
    ],
  },
]))

// 大环节状态:pending(未开始)/ active(进行中)/ done(已完成)/ none(不显示状态,导出用)
// 进行中 = 环节内有任意进度但未全部完成,或当前正处于该环节
function sectionState(sectionId) {
  if (sectionId === 'export') return 'none'
  const done = sectionId === 'script'
    ? mainStageDone('script')
    : mainStageDone('assets') && mainStageDone('videos')
  if (done) return 'done'

  const hasProgress = sectionId === 'script'
    ? !!(rawContent.value || scriptContent.value)
    : !!(chars.value.length || scenes.value.length || propItems.value.length || sbs.value.length || shotVidCount.value)
  const isCurrent = sectionId === 'script'
    ? panel.value === 'script'
    : panel.value === 'production'
  return (hasProgress || isCurrent) ? 'active' : 'pending'
}

const activeMainStage = computed(() => {
  if (panel.value === 'export') return 'export'
  if (panel.value === 'production') {
    return prodTab.value === 'assets' ? 'assets' : 'videos'
  }
  return 'script'
})

function mainStageDone(stageId) {
  if (stageId === 'script') return !!scriptContent.value
  if (stageId === 'assets') return assetTotalCount.value > 0 && assetReadyCount.value === assetTotalCount.value
  if (stageId === 'videos') {
    return !!sbs.value.length && shotVidCount.value === sbs.value.length
  }
  if (stageId === 'export') return exportDone.value
  return false
}

/** 侧栏子步骤完成态（绿点按子项，不按整段） */
function subStepDone(key) {
  if (key === 'script:raw') return !!rawContent.value
  if (key === 'script:rewrite') return !!scriptContent.value
  if (key === 'prod:assets') return mainStageDone('assets')
  if (key === 'prod:videos') return mainStageDone('videos')
  if (key === 'export:merge') return exportDone.value
  return false
}

function goMainStage(stageId) {
  if (stageId === 'script') {
    panel.value = 'script'
    scriptStep.value = Math.min(scriptStep.value, 1)
    return
  }
  if (stageId === 'assets') {
    panel.value = 'production'
    prodTab.value = 'assets'
    return
  }
  if (stageId === 'videos') {
    panel.value = 'production'
    prodTab.value = 'videos'
    return
  }
  panel.value = 'export'
}

const activeSubStepKey = computed(() => {
  if (panel.value === 'script') {
    if (scriptStep.value === 0) return 'script:raw'
    return 'script:rewrite'
  }
  if (panel.value === 'production') return `prod:${prodTab.value}`
  return 'export:merge'
})

// 步骤跑马灯：四段主流程（剧本 → 资产制作 → 视频制作 → 导出），段点击跳转、当前段流动光效
const mainProgressSteps = computed(() => [
  { id: 'script', label: t('episode.stage.script') },
  { id: 'assets', label: t('episode.prod.assets') },
  { id: 'videos', label: t('episode.stage.videos') },
  { id: 'export', label: t('episode.stage.export') },
])
const currentMainIdx = computed(() => {
  const i = mainProgressSteps.value.findIndex(s => s.id === activeMainStage.value)
  return i < 0 ? 0 : i
})

function goSubStep(key) {
  if (key.startsWith('script:')) {
    panel.value = 'script'
    const stepMap = {
      'script:raw': 0,
      'script:rewrite': 1,
    }
    scriptStep.value = stepMap[key] ?? 0
  } else if (key.startsWith('prod:')) {
    panel.value = 'production'
    prodTab.value = key.replace('prod:', '')
  } else {
    panel.value = 'export'
  }
}

const pipelineTotal = 2
const pipelineProgress = computed(() =>
  ['script', 'production'].filter(id => sectionState(id) === 'done').length
)

const currentStageLabel = computed(() => {
  if (panel.value === 'script') return t('episode.stage.scriptStage', { step: stepLabels.value[scriptStep.value] })
  if (panel.value === 'production') return t('episode.stage.prodStage', { step: prodTabDefs.value[prodTabIdx.value]?.label || t('episode.stage.production') })
  return exportDone.value ? t('episode.stage.exportDone') : t('episode.stage.exportWaiting')
})

const currentMainStageLabel = computed(() => {
  const current = mainStageDefs.value.find(stage => stage.id === activeMainStage.value)
  return current?.label || t('episode.stage.workbench')
})

const currentSubStageLabel = computed(() => currentStageLabel.value)

const totalDuration = computed(() => sbs.value.reduce((s, sb) => s + (sb.duration || 10), 0))
const selectedSb = ref(null)
watch(() => selectedSb.value?.id, () => {
  const dur = Math.min(20, Math.max(2, Number(selectedSb.value?.duration) || 15))
  extractVoiceRange.value = { start: 0, end: dur }
}, { immediate: true })
const selectedVideoTaskNumber = computed(() => {
  const index = videoTaskRows.value.findIndex(task => String(task.id) === String(selectedSb.value?.id))
  return index >= 0 ? index + 1 : 0
})

function updateField(sb, field, value) {
  const current = sb[field] ?? sb[toCamel(field)]
  if (field === 'character_variant_map') {
    if (JSON.stringify(current || {}) === JSON.stringify(value || {})) return
  } else if (current === value) {
    return
  }
  sb[field] = value
  const camelField = toCamel(field)
  if (camelField !== field) sb[camelField] = value
  storyboardAPI.update(sb.id, { [field]: value }).catch(e => toastError(e))
}

function toCamel(field) {
  return field.replace(/_([a-z])/g, (_, c) => c.toUpperCase())
}

function getStoryboardCharacterIds(sb) {
  return sb?.character_ids || sb?.characterIds || []
}

function getStoryboardCharacters(sb) {
  const ids = getStoryboardCharacterIds(sb)
  return visualChars.value.filter(char => ids.includes(char.id))
}

function getStoryboardScene(sb) {
  const sceneId = sb?.scene_id || sb?.sceneId
  if (!sceneId) return null
  return scenes.value.find(s => s.id === sceneId) || null
}

function isStoryboardCharacterSelected(sb, charId) {
  return getStoryboardCharacterIds(sb).includes(charId)
}

function toggleStoryboardCharacter(sb, charId) {
  const currentIds = getStoryboardCharacterIds(sb)
  const nextIds = currentIds.includes(charId)
    ? currentIds.filter(id => id !== charId)
    : [...currentIds, charId]
  updateField(sb, 'character_ids', nextIds)
  if (!nextIds.includes(charId)) {
    const map = { ...getStoryboardCharacterVariantMap(sb) }
    if (String(charId) in map || charId in map) {
      delete map[String(charId)]
      updateField(sb, 'character_variant_map', map)
    }
  }
}

function getStoryboardPropIds(sb) {
  return sb?.prop_ids || sb?.propIds || []
}

function getStoryboardProps(sb) {
  const ids = getStoryboardPropIds(sb)
  return propItems.value.filter(p => ids.includes(p.id))
}

function isStoryboardPropSelected(sb, propId) {
  return getStoryboardPropIds(sb).includes(propId)
}

function toggleStoryboardProp(sb, propId) {
  const currentIds = getStoryboardPropIds(sb)
  const nextIds = currentIds.includes(propId)
    ? currentIds.filter(id => id !== propId)
    : [...currentIds, propId]
  updateField(sb, 'prop_ids', nextIds)
}

function getSceneName(sb) {
  const scene = getStoryboardScene(sb)
  if (!scene) return ''
  return `${scene.location} · ${scene.time || t('episode.asset.noTime')}`
}

const sceneOptions = computed(() => [
  { label: t('episode.sb.unboundScene'), value: '' },
  ...scenes.value.map(s => ({ label: `${s.location} · ${s.time || t('episode.asset.noTime')}`, value: s.id })),
])


function sceneShotCount(sceneId) {
  return sbs.value.filter(sb => String(sb?.scene_id || sb?.sceneId || '') === String(sceneId)).length
}

watch(rawContent, v => { localRaw.value = v }, { immediate: true })
watch(scriptContent, v => { localScript.value = v }, { immediate: true })

// 剧本 / 分镜历史快照弹窗
const snapshotModal = ref({ open: false, type: 'script' })
function openSnapshots(type) {
  snapshotModal.value = { open: true, type }
}

async function refresh() {
  try {
    drama.value = await dramaAPI.get(dramaId)
    const ep = drama.value.episodes?.find(e => (e.episode_number || e.episodeNumber) === episodeNumber)
    if (ep) {
      episode.value = ep
      try { chars.value = await episodeAPI.characters(ep.id) } catch { chars.value = [] }
      try { scenes.value = await episodeAPI.scenes(ep.id) } catch { scenes.value = [] }
      try { propItems.value = await episodeAPI.props(ep.id) } catch { propItems.value = [] }
      sbs.value = await episodeAPI.storyboards(ep.id)
      selectedVideoSbIds.value = selectedVideoSbIds.value.filter(id => sbs.value.some(sb => sb.id === id))
      if (sbs.value.length) {
        const currentSelectedId = selectedSb.value?.id
        selectedSb.value = sbs.value.find(sb => sb.id === currentSelectedId) || sbs.value[0]
      } else {
        selectedSb.value = null
      }
      syncOpenAssetDetailItem()

      const epHasContent = !!(episode.value?.content)
      const epHasScript = !!(episode.value?.script_content || episode.value?.scriptContent)

      if (panelRestored) {
        // 已恢复到上次所在步骤，跳过自动重置（仅首次加载生效）
        panelRestored = false
      } else if (epHasScript || epHasContent) scriptStep.value = 1
      else scriptStep.value = 0
    }
  } catch (e) {
    toastError(e)
  }
  try { mergeData.value = await mergeAPI.status(epId.value) } catch {}
  await Promise.all([loadGenTasks(), loadExportMerges()])
}

function saveRaw() { episodeAPI.update(epId.value, { content: localRaw.value }); episode.value.content = localRaw.value }
function saveScr() { episodeAPI.update(epId.value, { script_content: localScript.value }); episode.value.script_content = localScript.value }
/** 原始内容 → 明确引导进入 AI 改写 */
function goRawNext() {
  const raw = String(localRaw.value || '').trim()
  if (!raw) {
    toast.warning(t('episode.script.rawRequired'))
    return
  }
  saveRaw()
  scriptStep.value = 1
}
/** AI 改写完成 → 资产制作 */
function goRewriteNext() {
  const text = String(localScript.value || scriptContent.value || '').trim()
  if (!text) {
    toast.warning(t('episode.script.rewriteRequired'))
    return
  }
  saveScr()
  panel.value = 'production'
  prodTab.value = 'assets'
}
/** 资产制作 → 视频制作 */
function goAssetsNext() {
  panel.value = 'production'
  prodTab.value = 'videos'
}
/** 视频制作 → 拼接导出 */
function goVideosNext() {
  panel.value = 'export'
}
// 发给 Agent 的 message 是功能性提示词而非 UI 文案：产出语言由后端全局「内容语言」指令控制，
// 这里保持中文不随界面语言变化
function doRewrite() { saveRaw(); runAgent('script_rewriter', '请读取剧本并改写为格式化剧本，然后保存', dramaId, epId.value, refresh, chatModelOverride(), chatConfigId()) }
function skipRewrite() {
  const raw = (localRaw.value || rawContent.value || '').trim()
  if (!raw) {
    toast.warning(t('episode.script.rawRequired'))
    return
  }
  localScript.value = raw
  saveScr()
  toast.success(t('episode.script.skipDone'))
  panel.value = 'production'
  prodTab.value = 'assets'
}
// 资产提取：按类型独立的异步任务（后端任务表驱动），三类可并行；前端轮询状态直到完成
// label 渲染时求值（语言切换即时生效），key 为逻辑值
const EXTRACT_TARGETS = computed(() => [
  { key: 'characters', label: t('common.role') },
  { key: 'scenes', label: t('common.scene') },
  { key: 'props', label: t('common.prop') },
])
const extractingTargets = ref([])
const extractingLabels = computed(() => EXTRACT_TARGETS.value.filter(x => extractingTargets.value.includes(x.key)).map(x => x.label).join(t('common.listJoin')))
function isExtracting(target) { return extractingTargets.value.includes(target) }

function doExtract(target) {
  if (isExtracting(target) || !epId.value) return
  saveScr()
  extractingTargets.value.push(target)
  episodeAPI.extract(epId.value, target, chatModelOverride(), chatConfigId())
    .then(() => pollExtractStatus(target))
    .catch(e => {
      extractingTargets.value = extractingTargets.value.filter(x => x !== target)
      toastError(e)
    })
}
function doExtractAll() { EXTRACT_TARGETS.value.forEach(x => doExtract(x.key)) }

function pollExtractStatus(target, attempts = 150) {
  const label = EXTRACT_TARGETS.value.find(x => x.key === target)?.label || target
  const tick = async (left) => {
    try {
      const st = await episodeAPI.extractStatus(epId.value)
      const task = st?.[target]
      if (task && task.status !== 'running') {
        extractingTargets.value = extractingTargets.value.filter(x => x !== target)
        if (task.status === 'done') {
          toast.success(t('episode.extract.done', { type: label }))
          await refresh()
        } else {
          toastError(task.error, { fallback: 'episode.extract.failed' })
        }
        return
      }
    } catch {}
    if (left > 0) setTimeout(() => tick(left - 1), 2500)
    else extractingTargets.value = extractingTargets.value.filter(x => x !== target)
  }
  setTimeout(() => tick(attempts), 2500)
}

/** 页面加载后恢复仍在运行的提取任务状态（刷新页面不丢进度展示） */
async function syncExtractStatus() {
  if (!epId.value) return
  try {
    const st = await episodeAPI.extractStatus(epId.value)
    for (const x of EXTRACT_TARGETS.value) {
      if (st?.[x.key]?.status === 'running' && !isExtracting(x.key)) {
        extractingTargets.value.push(x.key)
        pollExtractStatus(x.key)
      }
    }
  } catch {}
  try {
    const vp = await episodeAPI.videoPromptsStatus(epId.value)
    if (vp?.status === 'running' && !videoPromptBatch.value.running) {
      videoPromptBatch.value = { running: true, total: vp.total || 0, completed: vp.completed || 0 }
      pollVideoPromptBatch()
    }
  } catch {}
}

// ─── 批量视频提示词：后端异步逐分镜生成，前端轮询进度 ──────────
const videoPromptBatch = ref({ running: false, total: 0, completed: 0 })
// 单个视频提示词生成：按分镜 ID 跟踪，允许不同分镜并行生成（不走全局 rn 锁）
const videoPromptGeneratingIds = ref([])
// 视频制作页多选快捷操作：全选 / 仅选未生成视频（勾选集与批量视频共用 selectedVideoSbIds）
function toggleSelectAllVideos() {
  selectedVideoSbIds.value = selectedVideoSbIds.value.length === sbs.value.length ? [] : sbs.value.map(sb => sb.id)
}
function selectMissingVideos() {
  selectedVideoSbIds.value = sbs.value.filter(sb => !hasVid(sb)).map(sb => sb.id)
}

async function batchVideoPrompts() {
  if (videoPromptBatch.value.running || !epId.value) return
  if (!sbs.value.length) { toast.warning(t('episode.sb.breakFirst')); return }
  // 选择模式下有勾选 → 仅补齐所选；否则全量补齐缺失
  const ids = (videoSelectMode.value && selectedVideoSbIds.value.length) ? [...selectedVideoSbIds.value] : undefined
  try {
    const res = await episodeAPI.generateVideoPrompts(epId.value, chatModelOverride(), chatConfigId(), ids)
    if (!res?.total) {
      if (res?.already_running) {
        videoPromptBatch.value = { running: true, total: 0, completed: 0 }
        pollVideoPromptBatch()
      } else toast.info(ids ? t('episode.sb.selectedMissing') : t('episode.sb.allHavePrompts'))
      return
    }
    videoPromptBatch.value = { running: true, total: res.total, completed: 0 }
    toast.info(t('episode.sb.batchStarted', { n: res.total }))
    pollVideoPromptBatch()
  } catch (e) {
    toastError(e)
  }
}

function pollVideoPromptBatch(attempts = 240) {
  const tick = async (left) => {
    try {
      const st = await episodeAPI.videoPromptsStatus(epId.value)
      if (st && st.status !== 'running') {
        videoPromptBatch.value = { running: false, total: 0, completed: 0 }
        await refresh()
        if (st.status === 'done') {
          toast.success(st.failed ? t('episode.sb.batchDoneFailed', { n: st.failed }) : t('episode.sb.batchDone'))
        } else {
          toastError(st.error, { fallback: 'episode.sb.batchFailed' })
        }
        return
      }
      if (st) {
        const prev = videoPromptBatch.value.completed
        videoPromptBatch.value = { running: true, total: st.total || 0, completed: st.completed || 0 }
        if ((st.completed || 0) !== prev) await refresh() // 每完成一条刷新，提示词逐步出现
      }
    } catch {}
    if (left > 0) setTimeout(() => tick(left - 1), 2500)
    else videoPromptBatch.value = { running: false, total: 0, completed: 0 }
  }
  setTimeout(() => tick(attempts), 2500)
}
const breakdownPaceOpen = ref(false)
const breakdownPace = ref('standard') // standard | fast | long
/** 上次确认拆分用的节奏；重新拆分时默认带回，避免误用标准版缩短时长却沿用旧镜数 */
const lastBreakdownPace = ref('standard')

// 分镜拆分模拟进度（平滑渐进到 95%，完成后瞬间归位，缓解长耗时等待感）
const isBreakingStoryboards = computed(() => rn.value && rt.value === 'storyboard_breaker')
const breakdownProgress = ref(0)
const breakdownElapsed = ref(0)
let breakdownProgressTimer = null

const breakdownStages = [
  { at: 0, short: '通读剧本', text: '正在通读剧本并分析场景与叙事节拍...' },
  { at: 18, short: '绑定资产', text: '正在匹配已提取的角色、场景与关键道具绑定...' },
  { at: 42, short: '规划分镜', text: '正在规划分镜段落时长与子镜头画面调度...' },
  { at: 68, short: '编写提示词', text: '正在为每个分镜编写视频生成提示词（video_prompt）...' },
  { at: 86, short: '校验入库', text: '正在校验时长预算并分批保存分镜列表...' },
]

const breakdownStageIdx = computed(() => {
  const p = breakdownProgress.value
  let idx = 0
  for (let i = 0; i < breakdownStages.length; i++) {
    if (p >= breakdownStages[i].at) idx = i
  }
  return idx
})
const breakdownStageText = computed(() => breakdownStages[breakdownStageIdx.value]?.text || breakdownStages[0].text)

function clearBreakdownProgressTimer() {
  if (breakdownProgressTimer) {
    clearInterval(breakdownProgressTimer)
    breakdownProgressTimer = null
  }
}

watch(isBreakingStoryboards, (active) => {
  clearBreakdownProgressTimer()
  if (active) {
    breakdownProgress.value = 4
    breakdownElapsed.value = 0
    const startTs = Date.now()
    breakdownProgressTimer = setInterval(() => {
      const sec = Math.floor((Date.now() - startTs) / 1000)
      breakdownElapsed.value = sec
      // 渐近曲线：前 15s 快速推进到 ~55%，35s 到 ~82%，60s+ 缓慢逼近 95%
      const target = Math.min(95, Math.round(96 * (1 - Math.exp(-sec / 24))))
      if (target > breakdownProgress.value) breakdownProgress.value = target
    }, 400)
  } else {
    breakdownProgress.value = 0
    breakdownElapsed.value = 0
  }
})
onBeforeUnmount(clearBreakdownProgressTimer)

// AI 改写剧本模拟进度（复用同一套渐近流光进度条）
const isRewritingScript = computed(() => rn.value && rt.value === 'script_rewriter')
const rewriteProgress = ref(0)
const rewriteElapsed = ref(0)
let rewriteProgressTimer = null

const rewriteStages = [
  { at: 0, short: '通读原文', text: '正在通读原始内容与本集目标时长预算...' },
  { at: 22, short: '拆分场景', text: '正在按标准短剧格式拆分场景头与画面动作...' },
  { at: 52, short: '润色对白', text: '正在精修人物对白张力并排查屏蔽词...' },
  { at: 78, short: '校验保存', text: '正在核对字数与时长区间并写入剧本...' },
]

const rewriteStageIdx = computed(() => {
  const p = rewriteProgress.value
  let idx = 0
  for (let i = 0; i < rewriteStages.length; i++) {
    if (p >= rewriteStages[i].at) idx = i
  }
  return idx
})
const rewriteStageText = computed(() => rewriteStages[rewriteStageIdx.value]?.text || rewriteStages[0].text)

function clearRewriteProgressTimer() {
  if (rewriteProgressTimer) {
    clearInterval(rewriteProgressTimer)
    rewriteProgressTimer = null
  }
}

watch(isRewritingScript, (active) => {
  clearRewriteProgressTimer()
  if (active) {
    rewriteProgress.value = 5
    rewriteElapsed.value = 0
    const startTs = Date.now()
    rewriteProgressTimer = setInterval(() => {
      const sec = Math.floor((Date.now() - startTs) / 1000)
      rewriteElapsed.value = sec
      const target = Math.min(95, Math.round(96 * (1 - Math.exp(-sec / 18))))
      if (target > rewriteProgress.value) rewriteProgress.value = target
    }, 400)
  } else {
    rewriteProgress.value = 0
    rewriteElapsed.value = 0
  }
})
onBeforeUnmount(clearRewriteProgressTimer)

function doBreakdown() {
  breakdownPace.value = lastBreakdownPace.value || 'standard'
  breakdownPaceOpen.value = true
}

async function confirmBreakdown() {
  const pace = breakdownPace.value === 'fast'
    ? 'fast'
    : breakdownPace.value === 'long'
      ? 'long'
      : 'standard'
  lastBreakdownPace.value = pace
  breakdownPaceOpen.value = false
  const charList = chars.value.length
    ? chars.value.map(c => `${c.name}(ID:${c.id})`).join('、')
    : '（当前集还没有角色）'
  const sceneList = scenes.value.length
    ? scenes.value.map(s => `${s.location} · ${s.time || '未设时间'}(ID:${s.id})`).join('、')
    : '（当前集还没有场景）'
  const propList = propItems.value.length
    ? propItems.value.map(p => `${p.name}(ID:${p.id})`).join('、')
    : '（当前集还没有道具）'
  // 与页面字数统计一致：去空白后计字；据此算出本集硬预算，避免模型只认「公式」却拆爆
  const charsNoSpace = scriptLen.value || String(scriptContent.value || '').replace(/\s/g, '').length
  const targetSecRaw = pace === 'fast'
    ? (charsNoSpace / 500) * 60 / 1.5
    : (charsNoSpace / 500) * 60
  const avgSegSec = pace === 'fast' ? 8 : pace === 'long' ? 25 : 12
  const targetSec = Math.max(pace === 'fast' ? 24 : 36, Math.round(targetSecRaw))
  const targetSegs = Math.max(pace === 'long' ? 2 : 3, Math.round(targetSec / avgSegSec))
  const minSec = Math.max(1, Math.round(targetSec * 0.8))
  const maxSec = Math.round(targetSec * 1.2)
  const minSegs = Math.max(1, Math.round(targetSegs * 0.8))
  const maxSegs = Math.max(targetSegs, Math.round(targetSegs * 1.2))
  const paceBlock = pace === 'fast'
    ? `节奏版本：快速版（相对标准版整体压缩约 1.5 倍时长）
- 每个段落时长 6-10 秒；过渡段 6-7 秒；叙事段 7-10 秒；爆点段 8-10 秒
- 台词下限仍适用；优先压缩空镜与过渡，保留节拍与爆点信息密度`
    : pace === 'long'
      ? `节奏版本：长镜版（总时长锚定同标准版，用更长段落减少分镜数）
- 每个段落时长 20-30 秒；过渡段 20-22 秒；叙事段 22-28 秒；爆点段 25-30 秒
- 特点：段落更少、场内更连贯、生成次数更少；需视频模型支持约 20–30 秒单次生成
- 优先把同一场连续动作/揭示链收进一段，用【镜头N】内部切镜；仍禁止同一事件再拆第二段
- 注意：长段重跑成本更高，脸部/身份漂移风险也更大，写 video_prompt 时更强调身份与服装锁定`
      : `节奏版本：标准版
- 每个段落时长 8-15 秒；过渡段 8-10 秒；叙事段 10-15 秒；爆点段 12-15 秒`
  const oldCount = sbs.value.length
  // 先物理清空旧分镜，再跑 Agent：否则 read_storyboard_context 会带上旧 6 镜正文，模型仍按长镜结构只改 duration
  if (oldCount) {
    try {
      const toDelete = [...sbs.value]
      for (const sb of toDelete) {
        if (sb?.id != null) await storyboardAPI.del(sb.id)
      }
      sbs.value = []
    } catch (e) {
      toastError(e)
      return
    }
  }
  const rebreakBlock = oldCount
    ? `【重新拆分 — 禁止沿用旧结构】
- 旧分镜（原 ${oldCount} 个）已清空；必须从剧本按本次节奏版全新规划
- 禁止沿用旧的段落数量/切分结构、只把 duration 改短或改长；旧镜数 ${oldCount} 不是目标
- 调用 read_storyboard_context 时必须传 include_existing_storyboards: false`
    : ''

  runAgent('storyboard_breaker', `请基于当前集剧本拆分分镜，并为每个分镜段落同时生成 video_prompt（视频生成提示词）。
本次视频模型：${effectiveVideoModelLabel.value}，请按该模型的特性与时长限制生成 video_prompt。

${paceBlock}

【本集硬预算 — 必须遵守，超出或不足均失败】
- 剧本有效字数：${charsNoSpace}
- 目标总时长：${targetSec} 秒；硬下限：${minSec} 秒；硬上限：${maxSec} 秒（所有段落 duration 之和）
- 目标段落数：${targetSegs}；硬下限：${minSegs}；硬上限：${maxSegs}（shot_number 个数）
- 禁止为同一事件再拆第二段：连续动作、同一揭示链、同一收束放进同一段落用【镜头N】承接
- 保存前自检：若段落数不在 ${minSegs}～${maxSegs} 或总时长不在 ${minSec}～${maxSec}，必须先合并或拆分后再 save_storyboards
- 第一步：read_storyboard_context({ include_existing_storyboards: false })
${rebreakBlock ? `\n${rebreakBlock}\n` : ''}
当前集已有角色：${charList}
当前集已有场景：${sceneList}
当前集已有道具：${propList}

绑定要求：
- 每个镜头必须根据剧本内容，从上述当前集已有角色中选出出场的角色绑定 character_ids（ID 必须来自上述列表；有角色出场就必须绑定，不要遗漏）
- 每个镜头尽量匹配上述已有场景填写 scene_id（ID 必须来自上述列表），不要凭空创造新场景
- 每个镜头出现关键道具（被使用、交接、特写或在画面中明显可见）时，从上述当前集已有道具中绑定 prop_ids（ID 必须来自上述列表）；没有道具出现可传空数组
- 只有纯环境空镜头才可以不绑定角色`, dramaId, epId.value, onBreakdownDone, chatModelOverride(), chatConfigId())
}

/** 拆分完成后刷新并自动补齐缺失的视频提示词（兜住 Agent 漏写/截断） */
async function onBreakdownDone() {
  await refresh()
  const missing = sbs.value.filter(sb => !(sb.video_prompt || sb.videoPrompt || '').trim())
  if (missing.length) batchVideoPrompts()
}

// 按需为单个分镜生成视频提示词：由 prompt_generator 读取分镜字段生成并保存到 video_prompt
async function genVideoPrompt(sb) {
  if (!sb || videoPromptGeneratingIds.value.includes(sb.id)) return
  const idx = sbs.value.indexOf(sb) + 1
  const cfg = selectedVideoConfig.value
  const label = cfg ? `${cfg.name} (${cfg.provider})` : '默认'
  const charNames = getStoryboardCharacters(sb).map(c => c.name).join('、') || '无'
  const propNames = getStoryboardProps(sb).map(p => p.name).join('、') || '无'
  videoPromptGeneratingIds.value.push(sb.id)
  try {
    await api.post(`/agent/prompt_generator/chat`, {
      message: `请为分镜 #${idx}(ID:${sb.id})生成视频提示词(video_prompt)。视频模型:${label},请根据该模型的特性和时长限制生成。

该分镜信息:时长 ${sb.duration || 10}s;场景:${getSceneName(sb) || '未绑定'};角色:${charNames};道具:${propNames}。

请先调用 read_storyboard_context 获取该分镜的画面描述(含【镜头N】子镜头与台词/旁白)、氛围及时长,据此生成 video_prompt(按 3 秒分段换行、用 @角色名/@场景名/@道具名 引用参考素材；段落内允许多镜头切镜,但不跨场景,切镜点对齐 description 的【镜头N】结构),然后调用 update_storyboard 保存到分镜 ID:${sb.id}。只更新 video_prompt 字段,不要改动其他字段,不要重新拆分整集。`,
      drama_id: dramaId,
      episode_id: epId.value,
      model: chatModelOverride() || undefined,
      config_id: chatConfigId() || undefined,
    })
    toast.success(t('episode.sb.promptGenerated', { n: idx }))
    await refresh()
  } catch (e) {
    toastError(e)
  } finally {
    videoPromptGeneratingIds.value = videoPromptGeneratingIds.value.filter(id => id !== sb.id)
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function watchAsyncResult(check, attemptsOrOpts = 24, delay = 2500) {
  const opts = typeof attemptsOrOpts === 'object' && attemptsOrOpts
    ? attemptsOrOpts
    : { attempts: attemptsOrOpts, delay }
  const attempts = opts.attempts ?? 24
  const wait = opts.delay ?? 2500
  const onGiveUp = opts.onGiveUp
  void (async () => {
    for (let i = 0; i < attempts; i++) {
      await sleep(wait)
      await refresh()
      if (check()) return
    }
    onGiveUp?.()
  })()
}

function clearPendingAssetImage(kind, id) {
  if (kind === 'character') pendingCharImageIds.value = pendingCharImageIds.value.filter(item => item !== id)
  else if (kind === 'scene') pendingSceneImageIds.value = pendingSceneImageIds.value.filter(item => item !== id)
  else if (kind === 'prop') pendingPropImageIds.value = pendingPropImageIds.value.filter(item => item !== id)
  const key = imagePendingKey(kind, id)
  if (pendingImageMinTaskId.value[key] != null) {
    const next = { ...pendingImageMinTaskId.value }
    delete next[key]
    pendingImageMinTaskId.value = next
  }
}

function isPendingAssetImage(kind, id) {
  return kind === 'character' ? isPendingCharImage(id)
    : kind === 'scene' ? isPendingSceneImage(id)
      : isPendingPropImage(id)
}

/** 出图成功、任务失败（pending 被 loadGenTasks 清掉）、或轮询耗尽都结束等待 */
function watchAssetImageResult(kind, ids, attempts = 24) {
  const idList = Array.isArray(ids) ? ids : [ids]
  // 重绘时旧图仍在，不能靠 hasImage 结束；看最新任务是否终态 / pending 是否被 sync 清掉
  watchAsyncResult(() => idList.every((id) => {
    if (!isPendingAssetImage(kind, id)) return true
    const task = latestImageTask(kind, id)
    const minId = Number(pendingImageMinTaskId.value[imagePendingKey(kind, id)] || 0)
    if (task && task.id >= minId && (task.status === 'completed' || task.status === 'failed')) {
      clearPendingAssetImage(kind, id)
      return true
    }
    return false
  }), {
    attempts,
    onGiveUp: () => {
      for (const id of idList) clearPendingAssetImage(kind, id)
    },
  })
}

async function genCharImg(id) {
  try {
    const prevTaskId = latestImageTask('character', id)?.id || 0
    markImagePending('character', id, prevTaskId + 1)
    const char = chars.value.find(c => c.id === id)
    if (char && !(char.final_prompt || char.finalPrompt)) {
      toast.info(t('episode.asset.generatingPrompt'))
      try {
        await ensureAssetPrompt('character', id)
      } catch {} // 提示词生成失败不阻断：后端生图前会再兜底生成或回退本地拼接
    }
    const res = await characterAPI.generateImage(id, epId.value, bareModelName(imageModel.value) || undefined, ownerConfigId(imageModelOptions.value, imageModel.value), chatModelOverride(), chatConfigId())
    if (res?.image_generation_id) markImagePending('character', id, res.image_generation_id)
    toast.success(t('episode.image.generatingChar'))
    await refresh()
    watchAssetImageResult('character', id)
  } catch (e) {
    clearPendingAssetImage('character', id)
    toastError(e)
  }
}
async function batchCharImages() {
  if (!visualChars.value.length) { toast.warning(t('episode.prod.batchCharNeedExtract')); return }
  const ids = visualChars.value.filter(c => !(c.image_url || c.imageUrl)).map(c => c.id)
  if (!ids.length) { toast.info(t('episode.image.allCharsDone')); return }
  if (!(await ensureRealApiImageBatchBudget(ids.length))) return
  for (const id of ids) {
    const prevTaskId = latestImageTask('character', id)?.id || 0
    markImagePending('character', id, prevTaskId + 1)
  }
  characterAPI.batchImages(ids, epId.value, bareModelName(imageModel.value) || undefined, ownerConfigId(imageModelOptions.value, imageModel.value), chatModelOverride(), chatConfigId()).then(async () => {
    toast.success(t('episode.image.batchGeneratingChar'))
    await refresh()
    watchAssetImageResult('character', ids, 36)
  }).catch(e => {
    for (const id of ids) clearPendingAssetImage('character', id)
    toastError(e)
  })
}
async function genSceneImg(id) {
  try {
    const prevTaskId = latestImageTask('scene', id)?.id || 0
    markImagePending('scene', id, prevTaskId + 1)
    const scene = scenes.value.find(s => s.id === id)
    if (scene && !(scene.final_prompt || scene.finalPrompt)) {
      toast.info(t('episode.asset.generatingPrompt'))
      try {
        await ensureAssetPrompt('scene', id)
      } catch {} // 提示词生成失败不阻断：后端生图前会再兜底生成或回退本地拼接
    }
    const res = await sceneAPI.generateImage(id, epId.value, bareModelName(imageModel.value) || undefined, ownerConfigId(imageModelOptions.value, imageModel.value), chatModelOverride(), chatConfigId())
    if (res?.image_generation_id) markImagePending('scene', id, res.image_generation_id)
    toast.success(t('episode.image.generatingScene'))
    await refresh()
    watchAssetImageResult('scene', id)
  } catch (e) {
    clearPendingAssetImage('scene', id)
    toastError(e)
  }
}
function isPendingPropImage(id) {
  return pendingPropImageIds.value.includes(id)
}
async function genPropImg(id) {
  try {
    const prevTaskId = latestImageTask('prop', id)?.id || 0
    markImagePending('prop', id, prevTaskId + 1)
    const prop = propItems.value.find(p => p.id === id)
    if (prop && !(prop.final_prompt || prop.finalPrompt)) {
      toast.info(t('episode.asset.generatingPrompt'))
      try {
        await ensureAssetPrompt('prop', id)
      } catch {} // 提示词生成失败不阻断：后端生图前会再兜底生成或回退本地拼接
    }
    const res = await propAPI.generateImage(id, epId.value, bareModelName(imageModel.value) || undefined, ownerConfigId(imageModelOptions.value, imageModel.value), chatModelOverride(), chatConfigId())
    if (res?.image_generation_id) markImagePending('prop', id, res.image_generation_id)
    toast.success(t('episode.image.generatingProp'))
    await refresh()
    watchAssetImageResult('prop', id)
  } catch (e) {
    clearPendingAssetImage('prop', id)
    toastError(e)
  }
}
async function batchSceneImages() {
  if (!scenes.value.length) { toast.warning(t('episode.prod.batchSceneNeedExtract')); return }
  const ids = scenes.value.filter(s => !(s.image_url || s.imageUrl)).map(s => s.id)
  if (!ids.length) { toast.info(t('episode.image.allScenesDone')); return }
  if (!(await ensureRealApiImageBatchBudget(ids.length))) return
  for (const id of ids) {
    const prevTaskId = latestImageTask('scene', id)?.id || 0
    markImagePending('scene', id, prevTaskId + 1)
  }
  ids.forEach(id => {
    sceneAPI.generateImage(id, epId.value, bareModelName(imageModel.value) || undefined, ownerConfigId(imageModelOptions.value, imageModel.value), chatModelOverride(), chatConfigId())
      .then((res) => {
        if (res?.image_generation_id) markImagePending('scene', id, res.image_generation_id)
        return refresh()
      })
      .catch((e) => {
        clearPendingAssetImage('scene', id)
        toastError(e)
      })
  })
  toast.success(t('episode.image.batchGeneratingScene'))
  watchAssetImageResult('scene', ids, 36)
}
async function batchPropImages() {
  if (!propItems.value.length) { toast.warning(t('episode.prod.batchPropNeedExtract')); return }
  const ids = propItems.value.filter(p => !(p.image_url || p.imageUrl)).map(p => p.id)
  if (!ids.length) { toast.info(t('episode.image.allPropsDone')); return }
  if (!(await ensureRealApiImageBatchBudget(ids.length))) return
  for (const id of ids) {
    const prevTaskId = latestImageTask('prop', id)?.id || 0
    markImagePending('prop', id, prevTaskId + 1)
  }
  ids.forEach(id => {
    propAPI.generateImage(id, epId.value, bareModelName(imageModel.value) || undefined, ownerConfigId(imageModelOptions.value, imageModel.value), chatModelOverride(), chatConfigId())
      .then((res) => {
        if (res?.image_generation_id) markImagePending('prop', id, res.image_generation_id)
        return refresh()
      })
      .catch((e) => {
        clearPendingAssetImage('prop', id)
        toastError(e)
      })
  })
  toast.success(t('episode.image.batchGeneratingProp'))
  watchAssetImageResult('prop', ids, 36)
}
const pendingAssetBatchCount = computed(() => {
  const c = visualChars.value.filter(x => !(x.image_url || x.imageUrl)).length
  const s = scenes.value.filter(x => !(x.image_url || x.imageUrl)).length
  const p = propItems.value.filter(x => !(x.image_url || x.imageUrl)).length
  return c + s + p
})
async function batchAllAssetImages() {
  if (!visualChars.value.length && !scenes.value.length && !propItems.value.length) {
    toast.warning(t('episode.prod.batchAllNeedExtract'))
    return
  }
  const charIds = visualChars.value.filter(c => !(c.image_url || c.imageUrl)).map(c => c.id)
  const sceneIds = scenes.value.filter(s => !(s.image_url || s.imageUrl)).map(s => s.id)
  const propIds = propItems.value.filter(p => !(p.image_url || p.imageUrl)).map(p => p.id)
  const total = charIds.length + sceneIds.length + propIds.length
  if (!total) {
    toast.info(t('episode.prod.batchAllDone'))
    return
  }
  if (!(await ensureRealApiImageBatchBudget(total))) return

  const model = bareModelName(imageModel.value) || undefined
  const imgCfgId = ownerConfigId(imageModelOptions.value, imageModel.value)
  const txtModel = chatModelOverride()
  const txtCfgId = chatConfigId()

  if (charIds.length) {
    for (const id of charIds) {
      const prevTaskId = latestImageTask('character', id)?.id || 0
      markImagePending('character', id, prevTaskId + 1)
    }
    characterAPI.batchImages(charIds, epId.value, model, imgCfgId, txtModel, txtCfgId).then(async () => {
      await refresh()
      watchAssetImageResult('character', charIds, 36)
    }).catch(e => {
      for (const id of charIds) clearPendingAssetImage('character', id)
      toastError(e)
    })
  }

  if (sceneIds.length) {
    for (const id of sceneIds) {
      const prevTaskId = latestImageTask('scene', id)?.id || 0
      markImagePending('scene', id, prevTaskId + 1)
    }
    sceneIds.forEach(id => {
      sceneAPI.generateImage(id, epId.value, model, imgCfgId, txtModel, txtCfgId)
        .then((res) => {
          if (res?.image_generation_id) markImagePending('scene', id, res.image_generation_id)
          return refresh()
        })
        .catch((e) => {
          clearPendingAssetImage('scene', id)
          toastError(e)
        })
    })
    watchAssetImageResult('scene', sceneIds, 36)
  }

  if (propIds.length) {
    for (const id of propIds) {
      const prevTaskId = latestImageTask('prop', id)?.id || 0
      markImagePending('prop', id, prevTaskId + 1)
    }
    propIds.forEach(id => {
      propAPI.generateImage(id, epId.value, model, imgCfgId, txtModel, txtCfgId)
        .then((res) => {
          if (res?.image_generation_id) markImagePending('prop', id, res.image_generation_id)
          return refresh()
        })
        .catch((e) => {
          clearPendingAssetImage('prop', id)
          toastError(e)
        })
    })
    watchAssetImageResult('prop', propIds, 36)
  }

  toast.success(t('episode.prod.batchAllStarted', {
    chars: charIds.length,
    scenes: sceneIds.length,
    props: propIds.length,
  }))
}
function getVideoUrl(s) { return s?.video_url || s?.videoUrl || s?.composed_video_url || s?.composedVideoUrl || null }
function hasVid(s) { return !!getVideoUrl(s) }

// ===== 分镜视频历史（一个分镜可能生成多个视频,sys_task 留存全部记录）=====
const sbVideoHistory = ref([])
const previewVideoUrl = ref('') // 空表示当前分镜；历史视频可以是本地路径或远程 URL
const playerLoadFailed = ref(false)
function videoSourceUrl(value) {
  if (!value) return ''
  return /^https?:\/\//i.test(value) ? value : '/' + value.replace(/^\/+/, '')
}
// 未保存完成的新结果先在线播放；下载完成后 refresh 回写的本地视频自动接替。
// 不把临时签名 URL 写入分镜主视频，避免影响本地拼接导出。
const playerVideoUrl = computed(() => {
  if (previewVideoUrl.value) return videoSourceUrl(previewVideoUrl.value)
  const task = latestVideoTask(selectedSb.value?.id)
  const pendingResult = task && task.status !== 'completed' ? taskVideoPath(task) : ''
  return videoSourceUrl(pendingResult || getVideoUrl(selectedSb.value))
})
const playerIsRemote = computed(() => /^https?:\/\//i.test(playerVideoUrl.value))
watch(playerVideoUrl, () => { playerLoadFailed.value = false })

// 注意:/tasks 返回原始行(camelCase),/episodes/:id/generation-tasks 返回 snake_case,两种命名都兼容
function taskVideoPath(t) { return t?.local_path || t?.localPath || t?.result_url || t?.resultUrl || '' }
function taskCreatedAt(t) { return t?.created_at || t?.createdAt || '' }
function isCurrentVideo(t) { const p = taskVideoPath(t); return !!p && p === getVideoUrl(selectedSb.value) }

async function loadSbVideoHistory() {
  previewVideoUrl.value = ''
  if (!selectedSb.value?.id) { sbVideoHistory.value = []; return }
  try {
    const rows = await taskAPI.list({ type: 'video', storyboard_id: selectedSb.value.id })
    sbVideoHistory.value = (Array.isArray(rows) ? rows : [])
      .filter(t => t.status === 'completed' && taskVideoPath(t))
      .sort((a, b) => taskCreatedAt(b).localeCompare(taskCreatedAt(a)))
  } catch { sbVideoHistory.value = [] }
}

watch(() => [selectedSb.value?.id, getVideoUrl(selectedSb.value)], () => { loadSbVideoHistory() })

function previewHistoryVideo(t) {
  previewVideoUrl.value = isCurrentVideo(t) ? '' : taskVideoPath(t)
}

async function setAsMainVideo() {
  const sb = selectedSb.value
  if (!sb || !previewVideoUrl.value || playerIsRemote.value) return
  await setMainVideoByPath(previewVideoUrl.value)
}

const videoCompareOpen = ref(false)
const relayingToNext = ref(false)

const prevShotForSelected = computed(() => {
  if (!selectedSb.value) return null
  const idx = sbs.value.findIndex(s => s.id === selectedSb.value.id)
  return idx > 0 ? sbs.value[idx - 1] : null
})

const nextShotForSelected = computed(() => {
  if (!selectedSb.value) return null
  const idx = sbs.value.findIndex(s => s.id === selectedSb.value.id)
  return idx >= 0 && idx < sbs.value.length - 1 ? sbs.value[idx + 1] : null
})

const prevShotRelayMismatchHint = computed(() => {
  const prev = prevShotForSelected.value
  const curr = selectedSb.value
  if (!prev || !curr) return ''
  const prevSceneId = prev.scene_id ?? prev.sceneId ?? null
  const currSceneId = curr.scene_id ?? curr.sceneId ?? null
  if (prevSceneId != null && currSceneId != null && Number(prevSceneId) !== Number(currSceneId)) {
    return '本镜与上一镜场景不同，接力尾帧容易跳戏，建议改用「抽卡首帧」或清除首帧走多图参考。'
  }
  const prevChars = new Set(getStoryboardCharacters(prev).map(c => Number(c.id)))
  const newChars = getStoryboardCharacters(curr).filter(c => !prevChars.has(Number(c.id)))
  if (newChars.length) {
    const names = newChars.map(c => c.name).slice(0, 3).join('、')
    return `本镜新出场「${names}」未在上一镜出现，首尾帧模式不传角色三视图，直接接力会导致人物错乱；建议先点「抽卡」生成含该角色的首帧，或清除首帧改走多图参考。`
  }
  return ''
})

const videoCompareVersions = computed(() =>
  sbVideoHistory.value.map((h, idx) => {
    const path = taskVideoPath(h)
    const src = videoSourceUrl(path)
    return {
      id: h.id,
      label: `V${sbVideoHistory.value.length - idx}`,
      path,
      src,
      poster: posterOf(src) || undefined,
      model: h.model || '',
      timeLabel: formatHistoryTime(taskCreatedAt(h)),
      isMain: isCurrentVideo(h),
    }
  }),
)

function onFrameStudioUpdated(patch) {
  if (!selectedSb.value || !patch) return
  if ('first_frame_image' in patch) {
    selectedSb.value.first_frame_image = patch.first_frame_image
    selectedSb.value.firstFrameImage = patch.first_frame_image
  }
  if ('last_frame_image' in patch) {
    selectedSb.value.last_frame_image = patch.last_frame_image
    selectedSb.value.lastFrameImage = patch.last_frame_image
  }
}

async function relayCurrentLastFrameToNext() {
  if (!selectedSb.value?.id || !nextShotForSelected.value) return
  relayingToNext.value = true
  try {
    const res = await storyboardAPI.extractLastFrame(selectedSb.value.id, true)
    if (res?.frame_url && nextShotForSelected.value) {
      nextShotForSelected.value.first_frame_image = res.frame_url
      nextShotForSelected.value.firstFrameImage = res.frame_url
      toast.success(`已提取本镜尾帧，自动锁定为分镜 #${res.target_storyboard_number || (selectedVideoTaskNumber.value + 1)} 首帧`)
    }
  } catch (e) {
    toastError(e)
  } finally {
    relayingToNext.value = false
  }
}

async function setMainVideoByPath(path) {
  const sb = selectedSb.value
  if (!sb || !path) return
  try {
    await storyboardAPI.update(sb.id, { video_url: path })
    sb.video_url = path
    sb.videoUrl = path
    previewVideoUrl.value = ''
    toast.success(t('episode.vid.setMainDone'))
  } catch (e) { toastError(e, { fallback: 'episode.vid.setMainFailed' }) }
}

async function removeHistoryVideo(t) {
  try {
    await taskAPI.del(t.id)
    sbVideoHistory.value = sbVideoHistory.value.filter(x => x.id !== t.id)
    if (previewVideoUrl.value === taskVideoPath(t)) previewVideoUrl.value = ''
    toast.success(t('episode.vid.historyDeleted'))
  } catch (e) { toastError(e, { fallback: 'common.deleteFailed' }) }
}

function formatHistoryTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const p = n => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function getShotReferenceImages(sb) {
  const refs = []
  const pushRef = (value) => {
    if (!value || refs.includes(value) || refs.length >= refImageLimit.value) return
    refs.push(value)
  }
  const scene = getStoryboardScene(sb)
  pushRef(scene?.image_url || scene?.imageUrl)
  for (const char of getStoryboardCharacters(sb)) {
    pushRef(characterImageForShot(sb, char))
  }
  for (const prop of getStoryboardProps(sb)) {
    pushRef(prop?.image_url || prop?.imageUrl)
  }
  return refs
}

/** 本镜绑定角色的参考音频（按绑定顺序）；超限时 toast 标明跳过角色 */
function getShotReferenceAudios(sb, { notifySkip = false } = {}) {
  const limit = refAudioLimit.value
  if (limit <= 0) return []
  const refs = []
  const skipped = []
  for (const char of getStoryboardCharacters(sb)) {
    const url = parseCharacterReferenceAudios(char)[0]
    if (!url) continue
    if (refs.includes(url)) continue
    if (refs.length >= limit) {
      skipped.push(char.name || t('episode.asset.unnamedChar'))
      continue
    }
    refs.push(url)
  }
  if (notifySkip && skipped.length) {
    toast.info(t('episode.vid.voiceAudioSkipped', { names: skipped.join('、'), n: limit }))
  }
  return refs
}

/** 生成时追加 Voice lock，不改库内 video_prompt */
function buildVoiceLockPrompt(sb) {
  const parts = []
  for (const char of getStoryboardCharacters(sb)) {
    const name = String(char.name || '').trim()
    if (!name) continue
    const style = characterVoiceStyle(char)
    const hasAudio = characterHasVoiceAudio(char)
    if (!style && !hasAudio) continue
    const detail = style
      ? (hasAudio ? `${style}（match reference audio）` : style)
      : 'match reference audio'
    parts.push(`@${name} — ${detail}`)
  }
  if (!parts.length) return ''
  return `Voice lock: ${parts.join('; ')}`
}

function resolveVideoPromptWithVoice(sb) {
  const base = resolveVideoPromptRefs(sb)
  const voice = buildVoiceLockPrompt(sb)
  if (!voice) return base
  return base ? `${base}\n\n${voice}` : voice
}

// 右侧参考素材面板：本集全部可绑定素材（场景单选、角色/道具多选），bound 标记是否已绑定
// kind 为英文 code（逻辑值）；typeLabel 为显示名（渲染时求值）
function shotBindableAssets(sb) {
  const out = []
  for (const char of visualChars.value) {
    const bound = getStoryboardCharacterIds(sb).includes(char.id)
    const imageUrl = bound ? (characterImageForShot(sb, char) || '') : (char.image_url || char.imageUrl || '')
    out.push({
      key: `character-${char.id}`,
      id: char.id,
      kind: 'character',
      typeLabel: t('common.role'),
      name: char.name || t('episode.asset.unnamedChar'),
      meta: char.role || t('episode.asset.charPortrait'),
      imageUrl,
      ready: !!imageUrl,
      bound,
      hasVoice: characterHasVoiceAudio(char),
      voiceLabel: characterHasVoiceAudio(char) ? characterVoicePillLabel(char) : '',
    })
  }
  for (const scene of scenes.value) {
    const imageUrl = scene.image_url || scene.imageUrl || ''
    out.push({
      key: `scene-${scene.id}`,
      id: scene.id,
      kind: 'scene',
      typeLabel: t('common.scene'),
      name: `${scene.location} · ${scene.time || t('episode.asset.noTime')}`,
      meta: scene.time || t('episode.asset.sceneImage'),
      imageUrl,
      ready: !!imageUrl,
      bound: (sb?.scene_id || sb?.sceneId) === scene.id,
    })
  }
  for (const prop of propItems.value) {
    const imageUrl = prop.image_url || prop.imageUrl || ''
    out.push({
      key: `prop-${prop.id}`,
      id: prop.id,
      kind: 'prop',
      typeLabel: t('common.prop'),
      name: prop.name || t('episode.asset.unnamedProp'),
      meta: prop.type || t('episode.asset.propSingleImage'),
      imageUrl,
      ready: !!imageUrl,
      bound: getStoryboardPropIds(sb).includes(prop.id),
    })
  }
  // 固定顺序（角色→场景→道具，按资产原顺序）：点击绑定/解绑不重排，避免跳动
  return out
}

// 右侧参考素材面板渲染用：当前分镜可绑定的全部素材
const refBindableAssets = computed(() => {
  const sb = selectedSb.value
  return sb ? shotBindableAssets(sb) : []
})

// 右栏「绑定参考图」：当前分镜已绑定素材（生成时作为参考图提交），按分组顺序平铺展示
const boundRefAssets = computed(() => refBindableAssets.value.filter(a => a.bound))

// 参考面板分组顺序（kind code 驱动，label 渲染时求值）
const REF_KINDS = computed(() => ([
  { kind: 'character', label: t('common.role') },
  { kind: 'scene', label: t('common.scene') },
  { kind: 'prop', label: t('common.prop') },
]))

// 右侧面板切换绑定：场景单选（切换/解绑），角色/道具多选（kind code 判断，不依赖显示文案）
function toggleShotBind(sb, asset) {
  if (asset.kind === 'scene') {
    const current = sb?.scene_id || sb?.sceneId
    updateField(sb, 'scene_id', current === asset.id ? null : asset.id)
    return
  }
  if (asset.kind === 'character') {
    toggleStoryboardCharacter(sb, asset.id)
    return
  }
  toggleStoryboardProp(sb, asset.id)
}

// 视频提示词 @ 引用候选：仅当前分镜已绑定的角色与道具（按名字引用）、场景（按地点引用），展示顺序：角色 → 场景 → 道具
// kind 为逻辑值（MentionTextarea 按 kind 着色/选图标），group 为显示文案
const mentionOptions = computed(() => {
  const sb = selectedSb.value
  if (!sb) return []
  const scene = getStoryboardScene(sb)
  return [
    ...getStoryboardCharacters(sb).map(c => ({
      label: c.name,
      value: c.name,
      kind: 'character',
      group: t('common.role'),
      image: thumbOf(assetImageSrc(c)),
    })),
    ...(scene ? [{
      label: `${scene.location} · ${scene.time || t('episode.asset.noTime')}`,
      value: scene.location,
      kind: 'scene',
      group: t('common.scene'),
      image: thumbOf(assetImageSrc(scene)),
    }] : []),
    ...getStoryboardProps(sb).map(p => ({
      label: p.name,
      value: p.name,
      kind: 'prop',
      group: t('common.prop'),
      image: thumbOf(assetImageSrc(p)),
    })),
  ]
})

// 按参考图顺序（场景图在前、角色图居中、道具图在后）为 @名字 建立索引映射，供视频提示词引用替换
function getShotReferenceIndexMap(sb) {
  const ordered = []
  const seen = new Set()
  const push = (name, url) => {
    if (!url || seen.has(url) || ordered.length >= refImageLimit.value) return
    seen.add(url)
    ordered.push({ name, imageUrl: url })
  }
  const scene = getStoryboardScene(sb)
  push(scene?.location || '', scene?.image_url || scene?.imageUrl)
  for (const char of getStoryboardCharacters(sb)) {
    push(char.name || '', char?.image_url || char?.imageUrl)
  }
  for (const prop of getStoryboardProps(sb)) {
    push(prop.name || '', prop?.image_url || prop?.imageUrl)
  }
  const nameToIndex = {}
  ordered.forEach((a, i) => { if (a.name && !(a.name in nameToIndex)) nameToIndex[a.name] = i + 1 })
  return nameToIndex
}

// 将视频提示词里的 @名字 替换为 @图片N名字（N 为参考图序号，1 起）；
// 仅当硬锁首/尾帧（抽卡/上传，非尾帧参考接力）时去掉 @ 保留纯名；
// 尾帧参考接力（relay_/lastframe_）仍走多图参考，保留 @图片N 精确指向角色三视图与场景图。
function isRelayReferenceFrame(sb) {
  const first = sb?.first_frame_image || sb?.firstFrameImage || ''
  const last = sb?.last_frame_image || sb?.lastFrameImage || ''
  return !last && /(?:^|\/)(?:relay|lastframe)_/i.test(first)
}
function resolveVideoPromptRefs(sb) {
  const prompt = sb.video_prompt || sb.videoPrompt || ''
  const hasHardKeyFrame = !isRelayReferenceFrame(sb) && !!(sb.first_frame_image || sb.firstFrameImage || sb.last_frame_image || sb.lastFrameImage)
  const map = getShotReferenceIndexMap(sb)
  const names = Object.keys(map).sort((a, b) => b.length - a.length)
  if (!names.length) return hasHardKeyFrame ? prompt.replace(/@([^\s@]+)/g, '$1') : prompt
  return prompt.replace(/@([^\s@]+)/g, (m, raw) => {
    for (const name of names) {
      if (raw.startsWith(name)) {
        return hasHardKeyFrame ? `${name}${raw.slice(name.length)}` : `@图片${map[name]}${name}${raw.slice(name.length)}`
      }
    }
    return hasHardKeyFrame ? raw : m
  })
}

// 分镜时长（视频生成参数区直接编辑并保存到分镜）：
// 统一限制 2-30s，列表/批量/单次生成统一读取该值；超出厂商支持范围由后端适配器收敛
function onVideoDurationChange(e) {
  const sb = selectedSb.value
  if (!sb) return
  const min = 2
  const max = 30
  let v = Math.round(Number(e.target.value))
  if (!Number.isFinite(v)) v = Number(sb.duration || 10)
  v = Math.min(max, Math.max(min, v))
  e.target.value = v
  updateField(sb, 'duration', v)
}

function pickFile(accept, cb) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = accept
  input.onchange = () => { const f = input.files?.[0]; if (f) cb(f) }
  input.click()
}

// ===== 资产图片手动上传（角色形象 / 场景图 / 道具图）=====
// 上传类型显示名渲染时求值
const assetUploadLabelMap = computed(() => ({
  character: t('episode.asset.charPortrait'),
  scene: t('episode.asset.sceneImage'),
  prop: t('episode.asset.propImage'),
}))
const uploadingAssetKeys = ref([])
function isUploadingAsset(kind, id) { return uploadingAssetKeys.value.includes(`${kind}:${id}`) }
function uploadAssetImage(kind, id) {
  pickFile('image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp', async (file) => {
    const key = `${kind}:${id}`
    if (!uploadingAssetKeys.value.includes(key)) uploadingAssetKeys.value.push(key)
    try {
      const res = await uploadAPI.image(file)
      // 与生图回写保持一致：存相对路径（static/...），前端展示时补前导斜杠
      const payload = { image_url: res.path, local_path: res.path }
      if (kind === 'character') await characterAPI.update(id, payload)
      else if (kind === 'scene') await sceneAPI.update(id, payload)
      else await propAPI.update(id, payload)
      toast.success(t('episode.upload.assetDone', { type: assetUploadLabelMap.value[kind] || '' }))
      await refresh()
    } catch (e) {
      toastError(e)
    } finally {
      uploadingAssetKeys.value = uploadingAssetKeys.value.filter(k => k !== key)
    }
  })
}

async function genVid(sb, opts = {}) {
  if (!opts.forceNew && canRecoverVideo(sb.id)) return recoverVideo(sb)
  const latest = latestVideoTask(sb.id)
  const forceNew = opts.forceNew || latest?.status === 'failed'
  // 批量已有确认框；单条用应用内弹层，避免 window.confirm 与 overlay 互锁卡死
  if (forceNew && !opts.silent) {
    const ok = await askRegenConfirm()
    if (!ok) return
  }
  const referenceImages = getShotReferenceImages(sb)
  const boundChars = getStoryboardCharacters(sb)
  const anyVoiceConfigured = boundChars.some(c => characterHasVoice(c))
  const anyVoiceAudio = boundChars.some(c => characterHasVoiceAudio(c))
  if (!opts.silent && boundChars.length && !anyVoiceConfigured && !voiceMissingHintShown) {
    voiceMissingHintShown = true
    toast.info(t('episode.vid.voiceMissingHint'))
  }
  if (anyVoiceAudio && isComfyVideo.value && !opts.silent) {
    toast.info(t('episode.vid.voiceComfyUnsupported'))
  }
  const referenceAudios = getShotReferenceAudios(sb, { notifySkip: !opts.silent })
  if (referenceAudios.length && !referenceImages.length) {
    toast.error(t('episode.vid.voiceNeedImage'))
    return
  }
  // 方案 2：若首帧槽是上一镜尾帧（relay_/lastframe_），将其追加到参考图末尾与角色三视图共传；
  // 若是抽卡/上传的硬锁首尾帧，则走 first_frame_url / last_frame_url 精准控镜
  const rawFirstFrame = sb.first_frame_image || sb.firstFrameImage || ''
  const lastFrame = sb.last_frame_image || sb.lastFrameImage || ''
  const useRelayRef = isRelayReferenceFrame(sb)
  const finalRefImages = [...referenceImages]
  let finalPrompt = resolveVideoPromptWithVoice(sb)
  if (useRelayRef && rawFirstFrame) {
    if (!finalRefImages.includes(rawFirstFrame)) finalRefImages.push(rawFirstFrame)
    const relayIdx = finalRefImages.indexOf(rawFirstFrame) + 1
    finalPrompt = `${finalPrompt}\n（画面光影、场景色调与镜头衔接参考@图片${relayIdx}，人物五官与全身服装严格以角色参考图为准保持一致）`
  }
  const firstFrame = useRelayRef ? '' : rawFirstFrame
  const params = {
    storyboard_id: sb.id,
    drama_id: dramaId,
    prompt: finalPrompt,
    duration: Number(sb.duration || 10),
    aspect_ratio: dramaAspectRatio.value,
    generate_audio: true,
    model: bareModelName(videoModel.value) || undefined,
    config_id: ownerConfigId(videoModelOptions.value, videoModel.value),
    first_frame_url: firstFrame || undefined,
    last_frame_url: lastFrame || undefined,
    reference_image_urls: finalRefImages,
    reference_audio_urls: referenceAudios.length ? referenceAudios : undefined,
  }
  if (!params.prompt && !finalRefImages.length && !firstFrame) {
    toast.error(t('episode.vid.needRefOrPrompt'))
    return
  }
  try {
    delete failedVideoMessages.value[sb.id]
    // 记录点击前最新任务 id，避免 loadGenTasks 把旧 completed 当成「仍在重绘」或完成后又加回 pending
    const prevTaskId = latestVideoTask(sb.id)?.id || 0
    markVideoPending(sb.id, prevTaskId + 1)
    const generation = await taskAPI.generate({ type: 'video', ...params, force_new: !!forceNew })
    if (generation?.id) markVideoPending(sb.id, generation.id)
    if (!opts.silent) toast.success(t('episode.vid.generating'))
    await refresh()
    const pollPromise = pollVideoGeneration(generation?.id, sb.id, { silent: !!opts.silent })
    if (opts.waitForCompletion) return await pollPromise
  } catch (e) {
    clearVideoPending(sb.id)
    failedVideoMessages.value = {
      ...failedVideoMessages.value,
      [sb.id]: e.message || t('episode.vid.genFailed'),
    }
    toastError(e, { fallback: 'episode.vid.genFailed' })
    return 'failed'
  }
}
async function pollVideoGeneration(generationId, storyboardId, opts = {}) {
  if (!generationId) {
    // 重绘时旧视频仍在，不能用 hasVid 判断结束；看最新任务是否终态
    watchAsyncResult(() => {
      if (!isPendingVideo(storyboardId)) return true
      const task = latestVideoTask(storyboardId)
      const minId = Number(pendingVideoMinTaskId.value[storyboardId] || 0)
      if (task && task.id >= minId && (task.status === 'completed' || task.status === 'failed')) {
        clearVideoPending(storyboardId)
        return true
      }
      return false
    }, 60, 4000)
    return 'unknown'
  }
  for (let i = 0; i < 120; i++) {
    await sleep(4000)
    try {
      const res = await taskAPI.get(generationId)
      await refresh()
      if (res?.status === 'completed') {
        clearVideoPending(storyboardId)
        delete failedVideoMessages.value[storyboardId]
        if (!opts.silent) toast.success(t('episode.vid.genDone'))
        return 'completed'
      }
      if (res?.status === 'failed') {
        clearVideoPending(storyboardId)
        const errMsg = res?.error_msg || res?.errorMsg || t('episode.vid.genFailed')
        failedVideoMessages.value = {
          ...failedVideoMessages.value,
          [storyboardId]: errMsg,
        }
        toastError(errMsg, { fallback: 'episode.vid.genFailed' })
        return 'failed'
      }
    } catch {}
  }
  // 页面等待结束不代表上游失败；后续由任务列表轮询继续跟踪。
  await loadGenTasks()
  return 'timeout'
}
async function doMerge(ids) {
  const storyboardIds = Array.isArray(ids) ? ids : undefined
  if (storyboardIds && !storyboardIds.length) {
    toast.error(t('episode.export.selectFirst'))
    return
  }

  const token = ++mergePollToken
  let mergeId = null
  try {
    const res = await mergeAPI.merge(epId.value, storyboardIds)
    mergeId = res?.merge_id ?? res?.mergeId ?? null
    toast.success(t('episode.export.mergingToast'))
    // 立刻拉列表，成片区先出现「拼接中」卡片
    await loadExportMerges()
  } catch (e) {
    toastError(e, { fallback: 'episode.export.mergeFailed' })
    return
  }

  // 按本次 merge_id 轮询进度；完成后强制刷新列表
  for (let i = 0; i < 300; i++) {
    if (token !== mergePollToken) return
    await sleep(i === 0 ? 800 : 1000)
    if (token !== mergePollToken) return

    let row = null
    try {
      const latest = await mergeAPI.status(epId.value)
      mergeData.value = latest
      if (mergeId != null && latest && Number(latest.id) === Number(mergeId)) {
        row = latest
      } else if (mergeId == null) {
        row = latest
      }
    } catch { /* 静默，下一轮再试 */ }

    if (!row && mergeId != null) {
      await loadExportMerges()
      row = exportMerges.value.find(m => Number(m.id) === Number(mergeId)) || null
      if (row) mergeData.value = row
    }

    if (row) patchExportMergeRow(row)

    const status = row?.status
    if (status !== 'completed' && status !== 'failed') continue

    await loadExportMerges()
    if (status === 'completed') {
      toast.success(t('episode.export.mergeDone'))
    } else {
      toastError(row?.error_msg || row?.errorMsg, { fallback: 'episode.export.mergeFailed' })
    }
    return
  }
}
async function loadConfigs() {
  try {
    const [imgCfgs, vidCfgs, txtCfgs] = await Promise.all([
      aiConfigAPI.list('image'),
      aiConfigAPI.list('video'),
      aiConfigAPI.list('text'),
    ])
    imageConfigs.value = imgCfgs || []
    videoConfigs.value = vidCfgs || []
    textConfigs.value = txtCfgs || []
  } catch (e) { console.error('Failed to load AI configs', e) }
}

onMounted(async () => {
  await refresh()
  loadConfigs()
  syncExtractStatus()
  // 进页强制刷新价格表，避免缓存早于大厅上新模型（如 H3-Lite / Grok）
  void ensureRealApiPrices(true)
})

// ===== 应用内引导（工作台）：沿左侧进度栏走 6 步流水线 =====
const EPISODE_TOUR = [
  { element: '.studio-topbar-main', titleKey: 'tour.episode.topbar.title', descKey: 'tour.episode.topbar.desc', popoverSide: 'bottom' },
  { element: '.pipe-section:nth-of-type(1)', titleKey: 'tour.episode.script.title', descKey: 'tour.episode.script.desc', popoverSide: 'right' },
  { element: '.pipe-section:nth-of-type(2)', titleKey: 'tour.episode.assets.title', descKey: 'tour.episode.assets.desc', popoverSide: 'right' },
  { element: '.pipe-section:nth-of-type(2) .pipe-item:last-child', titleKey: 'tour.episode.videos.title', descKey: 'tour.episode.videos.desc', popoverSide: 'right' },
  { element: '.studio-actions .tour-help-btn', titleKey: 'tour.episode.help.title', descKey: 'tour.episode.help.desc', popoverSide: 'bottom', popoverAlign: 'end' },
]
onMounted(() => setTimeout(() => autoTour('episode', EPISODE_TOUR, t), 900))
</script>

<style scoped>
/* ===== Studio Layout ===== */
.studio {
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  padding: 8px;
  gap: 8px;
  background: var(--surface-base);
  /* 选中态:中性反色(浅色近黑/深色近白),与进行中(蓝脉冲)/已完成(绿勾)区分,
     遵循「颜色只承担状态指示」——选中不是状态,保持无色 */
  --sel: var(--text-0);
  --sel-bg: var(--bg-active);
  --sel-text: var(--text-0);
  --sel-glow: var(--bg-hover);
}

.studio-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
  min-height: 40px;
  padding: 4px 10px;
  border-radius: var(--radius-lg);
  background: var(--header-bg);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-card);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
}

.studio-topbar-main,
.sidebar,
.main {
  background: var(--surface-raised);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-card);
}

.studio-topbar-main {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0;
  border: 0;
  box-shadow: none;
  backdrop-filter: none;
  background: transparent;
  flex: 1 1 auto;
  min-width: 0;
}

.studio-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  padding: 2px 6px 2px 2px;
  border: none;
  border-radius: var(--radius);
  background: transparent;
  cursor: pointer;
  transition: background 0.18s var(--ease-out);
}
.studio-brand:hover { background: var(--bg-hover); }
.studio-brand:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px var(--button-focus);
}
.studio-brand-mark {
  width: 26px;
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 7px;
  overflow: hidden;
  flex-shrink: 0;
}
.studio-brand-logo {
  width: 22px;
  height: 22px;
  object-fit: contain;
  display: block;
}
.studio-brand-fallback {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-0);
  line-height: 1;
}
.studio-brand-text {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  line-height: 1.1;
}
.studio-brand-name {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: -0.01em;
  background: var(--accent-gradient);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.studio-brand-sub {
  font-size: 9px;
  font-weight: 400;
  color: var(--text-3);
  letter-spacing: 0.04em;
  margin-top: 1px;
}

/* 用更高特异性压过后面的 .back-btn{height:40px}，保持顶栏紧凑 */
.studio-topbar .topbar-back {
  width: auto;
  min-width: 72px;
  padding: 0 12px;
  height: 26px;
  border-radius: var(--radius-pill);
  white-space: nowrap;
  flex-shrink: 0;
  font-size: 11px;
}

.studio-identity {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: nowrap;
  overflow: hidden;
}
.studio-overline {
  display: none;
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--text-3);
}

.studio-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: nowrap;
  min-width: 0;
}

.studio-title {
  font-size: 13px;
  line-height: 1.2;
  letter-spacing: -0.04em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

.studio-episode-chip {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  height: 18px;
  padding: 0 8px;
  border-radius: var(--radius-pill);
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: 9px;
  font-weight: 700;
  white-space: nowrap;
}

.studio-meta-row {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: nowrap;
  flex-shrink: 0;
  min-width: 0;
}

.studio-meta-pill {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 8px;
  border-radius: var(--radius-pill);
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: 8px;
  font-weight: 600;
  white-space: nowrap;
}

.studio-meta-pill.is-stage {
  background: var(--accent-bg);
  color: var(--accent-text);
}
.studio-meta-pill.is-progress {
  background: var(--success-bg);
  color: var(--success);
}
.studio-meta-inline {
  font-size: 9px;
  color: var(--text-3);
  font-weight: 600;
  white-space: nowrap;
}

.studio-topbar-side {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 1 auto;
  min-width: 0;
}

.studio-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.studio-topbar .btn {
  height: 26px;
  padding: 0 9px;
  font-size: 10.5px;
  white-space: nowrap;
}

.ep-script-workspace {
  display: flex;
  flex: 1;
  min-height: 0;
  gap: 10px;
}
.ep-script-workspace .fill-textarea {
  flex: 1;
  min-width: 0;
}
.ep-doctor-drawer {
  width: 320px;
  flex-shrink: 0;
  overflow-y: auto;
  padding: 12px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--border);
  background: var(--surface-raised);
}
@media (max-width: 900px) {
  .ep-script-workspace { flex-direction: column; }
  .ep-doctor-drawer { width: 100%; max-height: 420px; }
}
.raw-scope-tip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 7px 14px;
  font-size: 11.5px;
  color: var(--text-2);
  background: var(--bg-subtle, var(--bg-1));
  border-bottom: 1px solid var(--border);
}
.raw-scope-link {
  border: none;
  background: transparent;
  color: var(--accent-text);
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  padding: 0;
}
.raw-scope-link:hover { text-decoration: underline; }
.raw-multi-alert {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin: 10px 14px 0;
  padding: 11px 14px;
  border-radius: var(--radius);
  border: 1px solid rgba(217, 119, 6, 0.45);
  background: rgba(245, 158, 11, 0.1);
}
.rma-body { flex: 1; min-width: 240px; }
.rma-title {
  font-size: 12.5px;
  font-weight: 800;
  color: #b45309;
  margin-bottom: 3px;
}
.rma-desc {
  margin: 0;
  font-size: 11.5px;
  color: var(--text-2);
  line-height: 1.5;
}
.rma-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.sb-progress-card {
  width: min(440px, 100%);
  padding: 14px 16px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--border);
  background: var(--surface-raised);
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.sb-progress-banner {
  padding: 10px 14px;
  border-radius: var(--radius);
  border: 1px solid color-mix(in srgb, var(--accent) 35%, var(--border));
  background: color-mix(in srgb, var(--accent-bg) 30%, var(--surface-raised));
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.sb-pb-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
}
.sb-pb-stage {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 700;
  color: var(--text-0);
}
.sb-pb-pct {
  font-size: 14px;
  font-weight: 800;
  color: var(--accent-text);
}
.sb-pb-meta {
  font-size: 11.5px;
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}
.sb-pb-track {
  height: 7px;
  border-radius: 999px;
  background: var(--bg-2, var(--bg-hover));
  overflow: hidden;
}
.sb-pb-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--accent, #c45a48), #e08e5a, var(--accent, #c45a48));
  background-size: 200% 100%;
  animation: sbShimmer 1.8s linear infinite;
  transition: width 0.35s ease;
}
@keyframes sbShimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
.sb-pb-steps {
  display: flex;
  justify-content: space-between;
  gap: 4px;
  margin-top: 2px;
}
.sb-pb-step {
  font-size: 10.5px;
  color: var(--text-3);
  font-weight: 600;
}
.sb-pb-step.active {
  color: var(--accent-text);
  font-weight: 800;
}
.sb-pb-step.done {
  color: var(--success, #16a34a);
}
.sb-pb-desc {
  font-size: 12px;
  color: var(--text-1);
  text-align: left;
  margin-top: 2px;
}
.sb-pb-tip {
  font-size: 11.5px;
  color: var(--text-3);
  margin-top: 2px;
}
.asset-voice-auto-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 9px;
  margin-left: 6px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--border));
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.asset-voice-auto-btn:hover:not(:disabled) {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.char-voice-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 20px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px dashed var(--border);
  background: var(--bg-subtle, var(--bg-1));
  color: var(--text-3);
  font-size: 10.5px;
  font-weight: 700;
  cursor: pointer;
  flex-shrink: 0;
  transition: all 0.14s ease;
}
.char-voice-pill:hover {
  border-color: var(--accent);
  color: var(--accent-text);
}
.char-voice-pill.is-set {
  border-style: solid;
  border-color: color-mix(in srgb, var(--accent) 42%, var(--border));
  background: var(--accent-bg);
  color: var(--accent-text);
}
.storyboard-ref-voice-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 18px;
  padding: 0 6px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--accent) 38%, var(--border));
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: 10px;
  font-weight: 700;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
}
.storyboard-ref-voice-badge:hover,
.storyboard-ref-voice-badge.playing {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.video-extract-voice-bar {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: var(--bg-subtle, var(--bg-1));
}
.vev-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.vev-range {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--text-3);
}
.vev-sec-in {
  width: 42px;
  height: 22px;
  padding: 0 4px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface-raised);
  color: var(--text-0);
  font-size: 11.5px;
  font-weight: 700;
  text-align: center;
}
.vev-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--text-2);
}
.vev-chips {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.vev-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--accent) 42%, var(--border));
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.vev-chip:hover:not(:disabled) {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.batch-voice-guard {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 12px;
  border-radius: var(--radius);
  border: 1px solid rgba(217, 119, 6, 0.42);
  background: rgba(245, 158, 11, 0.1);
}
.bvg-copy { flex: 1; min-width: 200px; }
.bvg-copy strong { display: block; font-size: 12px; color: #b45309; margin-bottom: 2px; }
.bvg-copy p { margin: 0; font-size: 11px; color: var(--text-2); line-height: 1.45; }
.bvg-btn {
  background: #d97706;
  border-color: transparent;
  color: #fff;
  flex-shrink: 0;
}
.bvg-btn:hover:not(:disabled) { filter: brightness(0.95); }

.studio-body {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);  /* 列宽跟随侧栏实际宽度（收起时 46px） */
  gap: 8px;
  min-height: 0;
  flex: 1;
}

/* ===== Sidebar ===== */
.sidebar {
  width: 208px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-height: 0;
  border-radius: var(--radius);
}
.back-btn {
  min-width: 40px; width: auto; height: 40px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  gap: 6px;
  padding: 0 12px;
  border: none; border-radius: var(--radius-pill);
  background: var(--overlay-track); color: var(--text-1);
  cursor: pointer; transition: all 0.18s var(--ease-out);
  font-size: 12px;
  font-weight: 650;
  line-height: 1;
}
.back-btn:hover {
  background: var(--bg-active);
  color: var(--text-0);
}
.back-btn:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3.5px var(--button-focus);
}

/* Pipeline Nav */
.pipeline { flex: 1; overflow-y: auto; padding: 12px 10px 8px; display: flex; flex-direction: column; gap: 8px; }
.pipe-section { display: flex; flex-direction: column; gap: 2px; }
.pipe-section-label {
  display: flex; align-items: center; gap: 5px;
  font-size: 10.5px; font-weight: 700; color: var(--text-3);
  text-transform: uppercase; letter-spacing: 0.06em;
  padding: 0 7px 2px;
}
/* 分组标题保持中性灰,状态色只在左侧小指示器上 */
.pipe-section-state {
  width: 13px; height: 13px; border-radius: 999px; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
}
.pipe-section.is-done .pipe-section-state {
  background: transparent;
  border: 0;
}
.pipe-section-dot {
  width: 5px; height: 5px; border-radius: 999px;
  background: var(--text-3); opacity: 0.55;
}
.pipe-section-dot.is-done {
  width: 7px; height: 7px;
  background: var(--success);
  opacity: 1;
}
.pipe-section-pulse {
  width: 6px; height: 6px; border-radius: 999px;
  background: var(--accent);
  animation: pipeSectionPulse 1.6s var(--ease-out) infinite;
}
@keyframes pipeSectionPulse {
  0% { box-shadow: 0 0 0 0 var(--accent-glow); }
  70% { box-shadow: 0 0 0 5px transparent; }
  100% { box-shadow: 0 0 0 0 transparent; }
}
.pipe-section-tag {
  font-size: 9.5px; font-weight: 600; letter-spacing: 0.03em;
  color: var(--text-2); background: var(--bg-2);
  border-radius: 999px; padding: 1px 5px;
  text-transform: none;
}
/* 子步骤进行中:与大环节同步的脉冲点 */
.pipe-item.doing { color: var(--text-1); }
.pipe-item.doing .pipe-icon {
  background: var(--accent-bg);
  border-color: var(--accent-glow);
}
.pipe-item-pulse {
  width: 6px; height: 6px; border-radius: 999px;
  background: var(--accent);
  animation: pipeSectionPulse 1.6s var(--ease-out) infinite;
}
.pipe-item {
  position: relative;
  display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 10px;
  padding: 7px 10px;
  border-radius: var(--radius);
  font-size: 13px; font-weight: 600;
  background: transparent; border: 1px solid transparent; color: var(--text-2); cursor: pointer;
  transition: all 0.18s var(--ease-out); width: 100%; text-align: left;
}
.pipe-item:hover {
  background: var(--bg-hover);
  border-color: transparent;
  color: var(--text-0);
}
.pipe-item.active {
  background: var(--sel-bg);
  color: var(--sel-text);
  border-color: transparent;
  box-shadow: none;
}
/* 激活步骤左侧 3px 品牌色圆角指示条 */
.pipe-item.active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 9px;
  bottom: 9px;
  width: 3px;
  border-radius: 999px;
  background: var(--accent);
}
.pipe-item:focus-visible {
  outline: none;
  border-color: var(--action-primary);
  box-shadow: 0 0 0 3px var(--button-focus), var(--button-shadow);
}
.pipe-item.done { color: var(--text-2); }
.pipe-item-sub {
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  padding: 5px 8px;
  position: relative;
  min-height: 34px;
}

.pipe-item-sub:not(:last-child)::after {
  content: '';
  position: absolute;
  left: 15px;
  top: 23px;
  bottom: -6px;
  width: 1px;
  background: var(--border);
}

.pipe-icon {
  width: 16px; height: 16px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  background: var(--bg-2); border: 1px solid var(--border);
  color: var(--text-3); flex-shrink: 0; transition: all 0.15s;
  position: relative;
  z-index: 1;
}
.pipe-item.active .pipe-icon { background: var(--sel); border-color: var(--sel); color: var(--surface-raised); }
.pipe-item.done .pipe-icon {
  background: transparent;
  border-color: transparent;
  color: var(--success);
}
.pipe-item.active.done .pipe-icon {
  background: transparent;
  border-color: transparent;
}
.icon-active { background: var(--sel) !important; border-color: var(--sel) !important; color: var(--surface-raised) !important; }
.icon-done {
  background: transparent !important;
  border-color: transparent !important;
}
.pipe-item-dot.is-done {
  width: 7px; height: 7px; border-radius: 999px;
  background: var(--success);
  display: block;
}
/* 默认隐藏：H5 悬浮文字轨隐藏 pipe-icon 时，用它表示已完成 */
.pipe-status-dot {
  display: none;
  width: 6px; height: 6px; border-radius: 999px;
  background: transparent;
  flex-shrink: 0;
}
.pipe-status-dot.is-done { background: var(--success); }
.pipe-status-dot.is-active {
  background: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-glow);
}
.pipe-status-dot.is-pending {
  background: var(--accent);
  opacity: 0.55;
}

.pipe-label { flex: 1; font-size: 12.5px; }
.pipe-copy { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.pipe-sub {
  display: none;
  font-size: 10px;
  line-height: 1.35;
  color: var(--text-3);
  font-weight: 500;
}
.pipe-badge {
  font-size: 9px; font-weight: 700; padding: 1px 5px;
  border-radius: 99px; background: var(--bg-3); color: var(--text-3);
  font-family: var(--font-mono);
}
.pipe-badge.badge-done { background: var(--success-bg); color: var(--success); }
.pipe-spinner { width: 10px; height: 10px; border: 1.5px solid var(--accent-bg); border-top-color: var(--accent); border-radius: 50%; animation: spin 0.8s linear infinite; }

/* Sidebar Bottom */
.sidebar-bottom {
  padding: 9px 10px 10px;
  border-top: 1px solid var(--border);
  display: flex; flex-direction: column; gap: 7px;
  flex-shrink: 0;
  background: var(--surface-soft);
}
/* 收起/展开按钮 */
.sidebar-toggle {
  display: flex; align-items: center; justify-content: center; gap: 5px;
  width: 100%; min-height: 22px;
  border: none; border-radius: 6px;
  background: transparent; color: var(--text-3);
  font: 600 11px var(--font-body);
  cursor: pointer; transition: background 0.14s, color 0.14s;
}
.sidebar-toggle:hover { background: var(--bg-hover); color: var(--text-0); }
.sidebar-toggle-icon { transition: transform 0.22s var(--ease-out); flex-shrink: 0; }
.sidebar.collapsed .sidebar-toggle-icon { transform: rotate(180deg); }

/* ===== 收起态：窄图标栏 ===== */
.sidebar { transition: width 0.22s var(--ease-out); }
.sidebar.collapsed { width: 46px; }
.sidebar.collapsed .pipeline { padding: 12px 5px 8px; gap: 10px; }
.sidebar.collapsed .pipe-section-label { justify-content: center; padding: 0 0 2px; }
.sidebar.collapsed .pipe-section-label > span:not(.pipe-section-state) { display: none; }
.sidebar.collapsed .pipe-item {
  grid-template-columns: auto; justify-content: center;
  padding: 6px 0; min-height: 0;
}
.sidebar.collapsed .pipe-item .pipe-copy { display: none; }
.sidebar.collapsed .pipe-item-sub:not(:last-child)::after { display: none; }
.sidebar.collapsed .pipe-icon { width: 22px; height: 22px; }
/* 收起态：进行中步骤的角标脉冲点 */
.pipe-mini-pulse {
  position: absolute; top: -3px; right: -3px;
  width: 7px; height: 7px; border-radius: 50%;
  background: var(--accent);
  border: 1.5px solid var(--surface-raised);
  animation: pipeSectionPulse 1.6s var(--ease-out) infinite;
}
.sidebar.collapsed .sidebar-progress { display: none; }
.sidebar.collapsed .sidebar-bottom { padding: 9px 6px 10px; align-items: center; }
.sidebar.collapsed .refresh-btn { width: 28px; min-height: 28px; padding: 0; font-size: 0; gap: 0; }
/* 步骤跑马灯：四段主流程进度条，当前段流动光效 */
.sidebar-progress {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 2px 2px 4px;
}
.sidebar-progress-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.sidebar-progress-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-1);
}
.sidebar-progress-count {
  flex-shrink: 0;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-3);
}
.sidebar-progress-track {
  display: flex;
  gap: 4px;
}
.sidebar-progress-seg {
  position: relative;
  flex: 1;
  height: 5px;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: var(--overlay-track);
  cursor: pointer;
  overflow: hidden;
  transition: background 0.2s var(--ease-out), transform 0.15s var(--ease-out);
}
.sidebar-progress-seg:hover { transform: scaleY(1.6); }
.sidebar-progress-seg:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px var(--button-focus);
}
.sidebar-progress-seg.done { background: var(--success); }
.sidebar-progress-seg.current { background: var(--accent-bg); }
/* 跑马灯流动光：当前段内的渐变高光持续滑动 */
.sidebar-progress-seg.current .sidebar-progress-seg-fill {
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg,
    var(--accent) 0%,
    color-mix(in srgb, var(--accent) 30%, #fff 70%) 50%,
    var(--accent) 100%);
  background-size: 220% 100%;
  animation: seg-marquee 1.5s linear infinite;
}
.sidebar-progress-seg:not(.current) .sidebar-progress-seg-fill { display: none; }
@keyframes seg-marquee {
  from { background-position: 220% 0; }
  to { background-position: -220% 0; }
}
.sidebar-progress-labels {
  display: flex;
  gap: 4px;
}
.sidebar-progress-labels span {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: center;
  font-size: 10.5px;
  color: var(--text-3);
}
.sidebar-progress-labels span.done { color: var(--success); }
.sidebar-progress-labels span.on {
  color: var(--accent-text);
  font-weight: 700;
}
.refresh-btn {
  width: 100%; display: flex; align-items: center; justify-content: center; gap: 6px;
  min-height: 28px;
  padding: 0 10px; font-size: 12.5px; font-weight: 650; color: var(--button-text);
  background: var(--button-bg); border: 1px solid var(--button-border); border-radius: var(--button-radius);
  cursor: pointer; transition: all 0.18s var(--ease-out);
  box-shadow: var(--button-shadow);
}
.refresh-btn:hover {
  background: var(--button-bg-hover);
  border-color: var(--button-border-hover);
  color: var(--button-text-hover);
  box-shadow: var(--button-shadow-hover);
}
.refresh-btn:focus-visible {
  outline: none;
  border-color: var(--action-primary);
  box-shadow: 0 0 0 3px var(--button-focus), var(--button-shadow-hover);
}

/* ===== Main Content ===== */
.main { flex: 1; display: flex; flex-direction: column; overflow: hidden; min-width: 0; min-height: 0; border-radius: var(--radius); }
.content-panel { flex: 1; display: flex; flex-direction: column; overflow: hidden; position: relative; min-height: 0; }
.stage-subnav {
  align-self: flex-start;
  margin: 4px 12px 0;
  max-width: calc(100% - 24px);
  overflow-x: auto;
  flex-shrink: 0;
}
.stage-subnav-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  /* 压过全局 .seg-item{padding:7px 16px}，收紧子导航高度 */
  padding: 4px 13px;
  font-size: 12px;
}
.stage-subnav-item.active {
  background: var(--seg-active-bg);
  color: var(--text-0);
  box-shadow: 0 1px 4px rgba(0,0,0,0.12);
}
.stage-subnav-item.done {
  color: var(--text-1);
}
.stage-subnav-item.active.done {
  color: var(--text-0);
}
.stage-subnav-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--success);
}

/* Toolbar */
.step-toolbar {
  display: flex; align-items: center; gap: 10px;
  min-height: 44px;
  padding: 8px 12px; border-bottom: 1px solid var(--border);
  background: var(--surface-raised); flex-shrink: 0;
}
.prod-toolbar { background: var(--surface-raised); }
.toolbar-left { display: flex; align-items: center; gap: 8px; flex: 1; }
.toolbar-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.step-indicator { display: flex; align-items: center; gap: 8px; }
.step-num {
  width: 26px; height: 26px; border-radius: 10px;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--accent-bg);
  font-family: var(--font-mono); font-size: 10px; font-weight: 800; color: var(--accent-text); letter-spacing: 0.05em;
}
.step-name { font-size: 12.5px; font-weight: 700; color: var(--text-1); font-family: var(--font-display); }
.char-count { font-size: 11px; color: var(--text-3); font-family: var(--font-mono); }

/* Editor Area */
.step-editor { flex: 1; display: flex; flex-direction: column; min-height: 0; }
.step-next-bar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-top: 1px solid var(--border);
  background: color-mix(in srgb, var(--accent-bg) 55%, var(--surface-raised));
}
.step-next-hint {
  margin: 0;
  flex: 1;
  min-width: 0;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--text-2);
}
.step-next-bar .btn { flex-shrink: 0; white-space: nowrap; }
.step-next-bar.is-in-prod {
  margin-top: auto;
  border-radius: 12px;
  border: 1px solid var(--border);
}
@media (max-width: 768px) {
  .step-next-bar {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    padding: 10px 12px max(10px, env(safe-area-inset-bottom));
  }
  .step-next-bar .btn { width: 100%; justify-content: center; }
}
.fill-textarea {
  flex: 1; border: none; border-radius: 0; padding: 26px 28px;
  font-size: 13.5px; line-height: 1.9; resize: none; outline: none;
  font-family: var(--font-body); background: var(--bg-input); color: var(--text-0);
}
.fill-textarea:focus { box-shadow: none; }

/* Step Empty State */
.step-empty {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  flex: 1; min-height: 300px; gap: 10px; padding: 46px;
  animation: fadeIn 0.3s var(--ease-out);
}
.empty-visual {
  width: 72px; height: 72px; border-radius: 22px;
  background: var(--bg-1); color: var(--accent);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-sm);
  display: flex; align-items: center; justify-content: center;
  margin-bottom: 8px;
}
.empty-title { font-size: 22px; font-weight: 700; font-family: var(--font-display); color: var(--text-0); }
.empty-desc { font-size: 13px; color: var(--text-2); max-width: 420px; text-align: center; line-height: 1.8; }
.step-empty-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; justify-content: center; }

/* Step Loading */
.step-loading {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  flex: 1; gap: 12px;
}
.loading-text { font-size: 13px; color: var(--text-2); }

.storyboard-ref-list {
  min-height: 0;
  overflow-y: auto;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
/* 嵌入中栏时：不自带内边距；高度封顶内部滚动，避免把下方提示词顶出首屏 */
.storyboard-ref-list.is-embedded { overflow: visible; padding: 0; }
.video-main-grid .storyboard-ref-list.is-embedded { max-height: 300px; overflow-y: auto; }
/* 视频列表选择模式快捷操作：复用分段芯片样式，去掉顶部虚线分隔 */
.video-quick-actions { margin: 0 12px 10px; padding-top: 0; border-top: none; }
.storyboard-ref-group {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
}
.storyboard-ref-group + .storyboard-ref-group {
  margin-top: 4px;
}
.storyboard-ref-group-label {
  grid-column: 1 / -1;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-3);
  letter-spacing: 0.02em;
  padding: 0 2px;
}
.storyboard-ref-goto {
  flex-shrink: 0;
  align-self: center;
  border: none;
  background: transparent;
  padding: 0 2px;
  border-radius: var(--radius-sm, 6px);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--accent);
  cursor: pointer;
}
.storyboard-ref-goto:hover {
  background: var(--accent-bg);
}
.storyboard-ref-item {
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  padding: 5px 7px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: var(--surface-raised);
  cursor: pointer;
  transition: border-color 0.15s var(--ease-out), opacity 0.15s var(--ease-out);
}
.storyboard-ref-item:hover { border-color: var(--accent); }
.storyboard-ref-item:not(.bound) {
  background: transparent;
  border-color: var(--border);
  opacity: 0.72;
}
.storyboard-ref-item:not(.bound):hover { opacity: 1; border-color: var(--accent); }
.storyboard-ref-item:not(.bound) .storyboard-ref-main .storyboard-ref-name { color: var(--text-2); }
.storyboard-ref-item.bound {
  border-color: var(--accent);
  background: var(--accent-bg);
}
.storyboard-ref-item.bound:hover { border-color: var(--accent); }
.storyboard-ref-thumb {
  width: 30px;
  aspect-ratio: 1;
  border-radius: var(--radius-sm);
  border: 1px solid var(--surface-outline);
  overflow: hidden;
  background: var(--bg-2);
  color: var(--text-3);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 800;
}
.storyboard-ref-thumb:disabled { cursor: default; }
.storyboard-ref-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.storyboard-ref-main { min-width: 0; display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 6px; }
.storyboard-ref-name {
  flex: none;
  max-width: 42%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-0);
}
.storyboard-ref-state {
  flex-shrink: 0;
  margin-left: auto;
  font-size: 10px;
  color: var(--text-3);
}
.storyboard-ref-state.is-ready { color: var(--success); }
.storyboard-ref-meta {
  flex: 1;
  min-width: 0;
  font-size: 10.5px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.storyboard-ref-empty {
  padding: 14px 10px;
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.5;
  border: 1px dashed var(--surface-outline);
  border-radius: var(--radius);
}
.detail-panel { flex: 1; display: flex; flex-direction: column; overflow-y: auto; min-width: 0; }
.detail-head { display: flex; align-items: center; gap: 8px; padding: 9px 14px; border-bottom: 1px solid var(--border); flex-shrink: 0; }
.detail-head-copy { display: flex; flex-direction: column; gap: 2px; }
.detail-head-title { font-size: 14px; font-weight: 700; color: var(--text-0); }
.detail-body { padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; }
.detail-hero {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(220px, 0.9fr);
  gap: 12px;
  padding: 12px;
  border-radius: var(--radius-lg);
  background: var(--surface-raised);
  border: 1px solid var(--border);
}
.detail-hero-copy { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.detail-hero-label {
  font-size: 10px; font-weight: 700; letter-spacing: 0.12em;
  text-transform: uppercase; color: var(--text-3);
}
.detail-hero-text { font-size: 13px; color: var(--text-1); line-height: 1.7; }
.detail-status-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.detail-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--radius-lg);
  background: var(--surface-raised);
  border: 1px solid var(--border);
}
.detail-section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.detail-section-title { font-size: 12px; font-weight: 700; color: var(--text-0); }
.detail-section-copy { font-size: 11px; color: var(--text-3); }

/* Field */
.field { display: flex; flex-direction: column; gap: 5px; }
.field-label { font-size: 12px; font-weight: 500; color: var(--text-1); }
.field-row { display: flex; gap: 12px; }
.field-grid { display: grid; gap: 12px; }
.field-grid-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.field-grid-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.locked-config {
  display: inline-flex;
  align-items: center;
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  background: var(--surface-muted);
  border: 1px solid var(--surface-outline);
  color: var(--text-1);
  font-size: 11px;
  font-weight: 600;
}
.locked-config-banner {
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--text-2);
}

/* Production tabs */
.prod-tabs { display: flex; gap: 4px; background: var(--bg-2); border-radius: var(--radius); padding: 2px; }
.prod-tab {
  display: flex; align-items: center; gap: 4px; min-height: 26px; padding: 0 10px; font-size: 11px;
  border: 1px solid transparent; background: transparent; color: var(--text-2); cursor: pointer;
  border-radius: calc(var(--radius) - 2px); transition: all 0.18s var(--ease-out); font-weight: 650;
  line-height: 1;
}
.prod-tab:hover { color: var(--text-0); background: var(--button-bg); border-color: var(--button-border); }
.prod-tab.active { background: var(--accent-bg); color: var(--accent-text); font-weight: 650; border-color: var(--accent-glow); box-shadow: none; }
.prod-tab:focus-visible {
  outline: none;
  border-color: var(--action-primary);
  box-shadow: 0 0 0 3px var(--button-focus), var(--button-shadow);
}
.prod-tab-badge { font-size: 10px; font-family: var(--font-mono); padding: 0 4px; background: var(--bg-3); border-radius: 99px; }
.prod-tab.active .prod-tab-badge { background: var(--accent-bg); color: var(--accent-text); }

/* Production content */
.prod-content { flex: 1; overflow-y: auto; padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 10px; }
.prod-section-bar { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.video-section-bar {
  align-items: center;
  gap: 8px;
}
.video-section-heading {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  min-width: 0;
}
.video-section-title { font-size: 12px; }
.video-section-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-left: auto;
}
.asset-section-bar { gap: 8px; }
.asset-section-meta {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-shrink: 0;
}

/* 资产栏动作：提取（虚线中性）与批量生成（强调色）视觉分组 */
.asset-bar-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-left: auto;
}
.asset-bar-divider { width: 1px; height: 16px; margin: 0 2px; background: var(--surface-outline-strong); flex-shrink: 0; }
.asset-btn-text-short { display: none; }
.asset-btn-extract {
  background: transparent;
  color: var(--text-2);
  box-shadow: none;
  border: 1px dashed var(--surface-outline-strong);
}
.asset-btn-extract:hover { background: var(--surface-muted); color: var(--text-1); }
.asset-btn-batch {
  background: var(--accent-bg);
  color: var(--accent-text);
  box-shadow: none;
}
.asset-btn-batch:hover { background: var(--accent); color: var(--on-accent); }

/* 资产分区标题：新增入口 + 卡片删除按钮 */
.asset-section-title { display: flex; align-items: center; gap: 8px; }
.asset-add-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px dashed var(--surface-outline-strong);
  background: transparent;
  color: var(--text-3);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s;
}
.asset-add-btn:hover { color: var(--accent-text); border-color: var(--accent-text); }
.character-asset-card, .asset-click-card { position: relative; }
.asset-del-btn {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 3;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: rgba(0, 0, 0, 0.5);
  color: #fff;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.15s, background 0.15s;
}
.asset-del-btn:hover { background: var(--action-danger); }
.character-asset-card:hover .asset-del-btn,
.asset-click-card:hover .asset-del-btn { opacity: 1; }

/* 分镜勾选：选择后批量生成视频提示词 */
.shot-check {
  flex: none;
  width: 14px;
  height: 14px;
  border-radius: 4px;
  border: 1.5px solid var(--surface-outline-strong);
  background: transparent;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--on-accent);
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}
.shot-check:hover { border-color: var(--accent); }
.shot-check.on { background: var(--accent); border-color: var(--accent); }
.shot-quick-btn {
  border: none;
  background: transparent;
  color: var(--accent-text);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  padding: 0;
  white-space: nowrap;
}
.shot-quick-btn:hover { text-decoration: underline; }
/* 多选模式：头部快捷操作独立一行，分段芯片样式 */
.shot-quick-actions {
  display: flex;
  gap: 6px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed var(--surface-outline);
}
.shot-quick-actions .shot-quick-btn {
  flex: 1;
  padding: 5px 0;
  border-radius: 6px;
  background: var(--bg-2);
  color: var(--text-2);
  text-align: center;
  transition: background 0.15s, color 0.15s;
}
.shot-quick-actions .shot-quick-btn:hover {
  background: var(--accent-bg);
  color: var(--accent-text);
  text-decoration: none;
}

/* 新增资产弹窗 */
.asset-create-dialog { width: 440px; max-width: calc(100vw - 48px); }
.asset-create-body { display: flex; flex-direction: column; gap: 10px; }

/* Asset grid */
.asset-section-title {
  margin-top: 2px;
  font-size: 12px;
  font-weight: 800;
  color: var(--text-1);
  letter-spacing: 0.04em;
}
.prop-name-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.prop-name-row .asset-name {
  min-width: 0;
}
.asset-props-empty {
  padding: 14px;
  border: 1px dashed var(--surface-outline);
  border-radius: var(--radius);
  color: var(--text-3);
  font-size: 12px;
  text-align: center;
}
.asset-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 12px; align-items: stretch; }
.character-asset-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 260px));
  justify-content: start;
  gap: 10px;
}
.asset-card {
  display: flex; flex-direction: column; overflow: hidden;
  transition: transform 0.18s var(--ease-out), box-shadow 0.18s var(--ease-out), border-color 0.18s var(--ease-out);
}
.asset-card:hover { transform: translateY(-2px); box-shadow: var(--shadow-lift); }
.asset-click-card,
.character-asset-card {
  cursor: pointer;
}
.asset-click-card:focus-visible,
.character-asset-card:focus-visible {
  outline: none;
  border-color: var(--accent-glow);
  box-shadow: 0 0 0 3px var(--button-focus), var(--shadow-panel);
}
.character-asset-card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-height: 0;
  transition: transform 0.18s var(--ease-out), box-shadow 0.18s var(--ease-out), border-color 0.18s var(--ease-out);
}
.character-asset-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-lift);
  border-color: var(--border-strong);
}
.character-portrait {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  align-self: start;
  margin: 0;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--bg-2);
  overflow: hidden;
}
.character-portrait img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.character-portrait-empty {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
}
.character-asset-main {
  min-width: 0;
  width: 100%;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.character-asset-overview {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.character-asset-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}
.character-title-block {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.character-name-row {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  flex-wrap: wrap;
}
.character-name {
  font-size: 13px;
  line-height: 1.25;
  color: var(--text-0);
}
.character-asset-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.character-gen-btn { flex-shrink: 0; }
.character-looks {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--surface-muted);
}
.character-looks-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.character-looks-label {
  font-size: 10px;
  font-weight: 780;
  letter-spacing: 0.04em;
  color: var(--text-3);
}
.character-looks-count {
  font-size: 10px;
  color: var(--text-3);
}
.character-looks-wall {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}
.character-look-tile {
  appearance: none;
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 0;
  border: 1px solid var(--surface-outline);
  border-radius: calc(var(--radius) - 1px);
  background: var(--bg);
  overflow: hidden;
  cursor: pointer;
  text-align: left;
}
.character-look-tile.is-primary {
  border-color: color-mix(in srgb, var(--accent) 60%, var(--surface-outline));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 22%, transparent);
}
.character-look-tile img {
  width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
  object-position: center top;
  display: block;
  background: var(--bg-2);
}
.character-look-tile span {
  display: block;
  padding: 4px 6px;
  font-size: 10px;
  font-weight: 650;
  line-height: 1.25;
  color: var(--text-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.character-look-tile:hover {
  border-color: var(--accent);
}
.character-look-tile:hover span {
  color: var(--text-0);
}
.studio-model-picks {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-right: 6px;
  padding-right: 10px;
  border-right: 1px solid var(--border);
  min-width: 0;
}
.studio-model-picks :deep(.model-select-picker) {
  max-width: 185px;
}
.asset-final-prompt {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-top: 7px;
  border-top: 1px solid var(--border);
  font-size: 10.5px;
  line-height: 1.5;
}
.afp-label {
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.05em;
  color: var(--text-3);
}
.afp-text {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  word-break: break-word;
  color: var(--text-2);
}
.afp-text.dim { color: var(--text-3); }
.asset-final {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  word-break: break-word;
  color: var(--text-2);
}
.asset-final .afp-label { margin-right: 4px; }
.character-visual-summary {
  max-width: 100%;
  display: flex;
  gap: 8px;
  overflow: hidden;
  color: var(--text-3);
  font-size: 10.5px;
  line-height: 1.45;
  white-space: nowrap;
}
.character-visual-summary span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.asset-cover { position: relative; aspect-ratio: 1; background: var(--bg-2); overflow: hidden; }
.asset-cover.wide { aspect-ratio: 16/9; }
.asset-cover img { width: 100%; height: 100%; object-fit: cover; }
.previewable-image { cursor: zoom-in; transition: transform 0.18s var(--ease-out), filter 0.18s var(--ease-out); }
.previewable-image:hover { transform: scale(1.015); filter: saturate(1.04); }
.asset-cover-badge {
  position: absolute;
  top: 7px;
  left: 7px;
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(255,255,255,0.85);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  box-shadow: 0 1px 4px rgba(0,0,0,0.08);
  color: var(--text-2);
  font-size: 9.5px;
  font-weight: 700;
}
.asset-cover-badge.is-ready {
  background: var(--success-bg);
  color: var(--tag-success-text);
}
.asset-cover-badge.is-pending {
  background: var(--accent-bg);
  color: var(--accent-text);
}
.asset-cover-empty { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: var(--text-3); }
.asset-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 9px 11px 8px;
  min-width: 0;
}
.asset-name {
  font-size: 13px;
  font-weight: 650;
  color: var(--text-0);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.asset-meta { font-size: 11px; line-height: 1.5; }
.asset-desc {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  word-break: break-word;
}
.asset-light {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.asset-foot { display: flex; align-items: center; gap: 4px; padding: 7px 11px; border-top: 1px solid var(--border); }

/* Frame grid */
.frame-grid { display: flex; flex-direction: column; gap: 8px; }
.frame-row {
  display: flex; align-items: center; gap: 14px;
  padding: 12px 14px; cursor: pointer;
  border-radius: var(--radius-lg);
  transition: all 0.15s;
  border: 1.5px solid transparent;
}
.frame-row:hover { background: var(--bg-0); border-color: var(--border); }
.frame-row.active {
  background: var(--bg-0);
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-glow);
}
.frame-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.frame-top { display: flex; align-items: center; gap: 8px; }
.frame-num {
  font-size: 13px; font-family: var(--font-mono); font-weight: 800;
  color: var(--accent);
}
.frame-badge {
  font-size: 11px; font-weight: 600; padding: 2px 8px;
  border-radius: 20px;
  background: var(--accent-bg); color: var(--accent);
  border: 1px solid var(--accent-glow);
  white-space: nowrap;
}
.frame-desc {
  font-size: 12px; line-height: 1.5; color: var(--text-1);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
  overflow: hidden;
}
.frame-meta { display: flex; align-items: center; gap: 6px; }
.frame-thumbs { display: flex; gap: 8px; flex-shrink: 0; }
.frame-thumb-wrap { display: flex; flex-direction: column; gap: 3px; align-items: center; }
.frame-thumb-label { font-size: 10px; font-weight: 600; color: var(--text-3); }
.frame-thumb {
  position: relative; width: 130px; aspect-ratio: 16/9;
  border-radius: 6px; overflow: hidden;
  background: var(--bg-2); cursor: pointer;
  transition: all 0.15s; border: 1.5px solid var(--border);
}
.frame-thumb:hover { border-color: var(--accent); box-shadow: 0 2px 8px rgba(0,0,0,0.2); }
.frame-thumb img { width: 100%; height: 100%; object-fit: cover; }
.frame-thumb-empty { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: var(--text-3); }
.frame-re {
  position: absolute; top: 3px; right: 3px; width: 18px; height: 18px;
  border-radius: 50%; background: rgba(0,0,0,0.5); color: #fff;
  display: none; align-items: center; justify-content: center;
}
.frame-thumb:hover .frame-re { display: flex; }
.frame-scroll { flex: 1; overflow-y: auto; padding: 10px 12px; }
.dot { width: 7px; height: 7px; border-radius: 50%; background: var(--bg-3); flex-shrink: 0; }
.dot.ok { background: var(--success); }
.dot.pending {
  background: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-glow);
}

/* Video tasks */
.video-task-workbench {
  position: relative;
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(460px, 55%);
  overflow: hidden;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius-lg);
  background: var(--surface-raised);
}
.video-task-workbench.has-player {
  grid-template-columns: var(--vleft, 236px) minmax(0, 1fr);
}
.video-task-side {
  min-width: 0;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) var(--vright, 340px);
  border-left: 1px solid var(--border);
  background: var(--surface-muted);
}
/* 三栏拖拽分隔条：透明热区覆盖分界，悬停/拖动时亮起 */
.video-col-divider {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 9px;
  z-index: 6;
  cursor: col-resize;
  touch-action: none;
}
.video-col-divider.is-left { left: calc(var(--vleft, 236px) - 4px); }
.video-col-divider.is-right { right: calc(var(--vright, 340px) - 4px); }
.video-col-divider::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 4px;
  width: 1px;
  background: transparent;
  transition: background 0.15s, box-shadow 0.15s;
}
.video-col-divider:hover::after,
.video-col-divider:active::after {
  background: var(--accent);
  box-shadow: 0 0 6px var(--accent-glow);
}
:global(body.is-video-col-dragging) { cursor: col-resize; user-select: none; }
/* 中列：纯编辑区（分镜描述/氛围/视频提示词），占满高度 */
.video-main-col {
  min-width: 0;
  min-height: 0;
  display: flex;
}
.video-main-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 14px 16px 16px;
  background: var(--surface-raised);
}
/* 生成前检查动线集中一屏：上双栏（画面描述/氛围 ｜ 参考绑定），下整宽（视频提示词） */
.video-main-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
.video-remote-source {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 12px;
  font-size: 12px;
  color: var(--text-2);
}
.video-remote-source a { max-width: 100%; overflow-wrap: anywhere; color: var(--accent); }

.video-player-history {
  min-height: 0;
  padding: 8px 12px 10px;
  border-bottom: 1px solid var(--border);
  background: var(--surface-raised);
}
.video-player-history-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 7px;
  font-size: 11px;
  font-weight: 700;
  color: var(--text-2);
}
.video-compare-btn {
  margin-left: auto;
  height: 22px;
  padding: 0 8px;
  font-size: 10.5px;
  gap: 4px;
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
  color: var(--accent-text);
  background: var(--accent-bg);
}
.video-compare-btn:hover {
  background: var(--accent);
  color: #fff;
}
.video-relay-next-btn {
  gap: 4px;
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
  color: var(--accent-text);
  background: var(--accent-bg);
}
.video-relay-next-btn:hover:not(:disabled) {
  background: var(--accent);
  color: #fff;
}
.video-history-ver {
  position: absolute;
  top: 4px;
  left: 4px;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(16, 14, 12, 0.74);
  color: #fff;
  font-size: 9.5px;
  font-weight: 700;
  font-family: var(--font-mono);
  pointer-events: none;
}
.serial-relay-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--accent) 42%, var(--border));
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: 11.5px;
  font-weight: 650;
}
.srp-stop {
  border: none;
  background: var(--surface-raised);
  color: var(--accent-text);
  border-radius: 999px;
  padding: 1px 7px;
  font-size: 10.5px;
  font-weight: 700;
  cursor: pointer;
}
.srp-stop:hover {
  background: var(--accent);
  color: #fff;
}
.batch-mode-picker {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 2px;
}
.bmp-label {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--text-2);
}
.bmp-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.bmp-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 9px 10px;
  text-align: left;
  border-radius: 10px;
  border: 1.5px solid var(--border);
  background: var(--surface-raised);
  cursor: pointer;
  transition: border-color 0.14s ease, background 0.14s ease;
}
.bmp-card:hover {
  border-color: color-mix(in srgb, var(--accent) 48%, var(--border));
}
.bmp-card.active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent-bg) 55%, var(--surface-raised));
}
.bmp-title {
  font-size: 12px;
  font-weight: 750;
  color: var(--text-0);
}
.bmp-desc {
  font-size: 11px;
  line-height: 1.45;
  color: var(--text-2);
}
.video-player-history-count {
  padding: 0 6px;
  border-radius: 999px;
  background: var(--overlay-track);
  color: var(--text-3);
  font-size: 10px;
  font-weight: 750;
}
.video-player-history-list {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding-bottom: 2px;
}
.video-history-item {
  position: relative;
  flex: 0 0 auto;
  width: 96px;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border: 1.5px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--media-surface);
  cursor: pointer;
  transition: border-color 0.16s var(--ease-out), box-shadow 0.16s var(--ease-out);
}
.video-history-item:hover { border-color: var(--border-strong); }
.video-history-item video {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.video-history-item.current {
  border-color: var(--accent);
}
.video-history-item.viewing {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-glow);
}
.video-history-time {
  position: absolute;
  left: 4px;
  bottom: 4px;
  padding: 1px 4px;
  border-radius: 3px;
  background: rgba(0,0,0,0.6);
  color: #fff;
  font-family: var(--font-mono);
  font-size: 9px;
}
.video-history-badge {
  position: absolute;
  right: 4px;
  top: 4px;
  padding: 1px 5px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 9px;
  font-weight: 700;
}
.video-history-del {
  position: absolute;
  right: 3px;
  top: 3px;
  width: 16px;
  height: 16px;
  display: none;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 50%;
  background: rgba(0,0,0,0.62);
  color: #fff;
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
}
.video-history-item:hover .video-history-del { display: flex; }
.video-task-player {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-bottom: 1px solid var(--border);
  background: var(--surface-raised);
}
.video-player-head {
  min-height: 44px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 12px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--surface-outline);
}
.video-player-head-info {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}
.video-player-title { color: var(--text-0); font-size: 13px; font-weight: 700; white-space: nowrap; }
.video-player-sub { color: var(--text-3); font-size: 11px; white-space: nowrap; }
.video-player-stage {
  flex: none;
  aspect-ratio: 16 / 9;
  max-height: 220px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--media-surface);
}
.video-player-video {
  width: 100%;
  height: 100%;
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  display: block;
}
/* 空态：保留 16:9 播放框，内容居中（图标 + 文案 + 生成按钮） */
.video-player-empty {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 6px;
  padding: 14px 16px;
  color: var(--text-3);
}
.video-player-empty-copy { display: flex; flex-direction: column; align-items: center; }
.video-player-empty-title { color: var(--text-1); font-size: 12.5px; font-weight: 700; }
.video-player-empty-desc { margin-top: 2px; font-size: 11px; line-height: 1.5; }
.video-player-empty-action { flex-shrink: 0; margin-top: 4px; }
.video-task-list {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  border: 0;
  border-radius: 0;
  background: var(--surface-raised);
}
.video-task-head {
  min-height: 48px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--surface-outline);
}
.video-task-title {
  font-size: 13px;
  line-height: 1.2;
  font-weight: 850;
  color: var(--text-0);
}
.video-task-meta {
  margin-top: 3px;
  font-size: 11px;
  line-height: 1.35;
  color: var(--text-3);
}
.video-task-metrics {
  margin-left: auto;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  flex-wrap: wrap;
}
.video-task-metric,
.video-task-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 22px;
  padding: 0 8px;
  border: 1px solid var(--surface-outline);
  border-radius: 999px;
  background: var(--overlay-track);
  color: var(--text-2);
  font-size: 11px;
  font-weight: 750;
  white-space: nowrap;
}
.video-task-metric.is-done,
.video-task-status.is-done {
  color: var(--success);
  border-color: var(--success-bg);
  background: var(--success-bg);
}
.video-task-metric.is-pending,
.video-task-status.is-pending,
.video-task-status.is-ready {
  color: var(--accent-text);
  border-color: var(--accent-glow);
  background: var(--accent-bg);
}
.video-task-metric.is-failed,
.video-task-status.is-failed,
.video-task-status.is-blocked {
  color: var(--warning);
  border-color: var(--warning-bg);
  background: var(--warning-bg);
}
.video-task-table {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}
/* 统计徽章兼作筛选器 */
button.video-task-metric { cursor: pointer; font-family: inherit; transition: box-shadow 0.15s; }
button.video-task-metric:hover { box-shadow: 0 0 0 2px var(--sel-glow); }
button.video-task-metric.on { box-shadow: 0 0 0 2px var(--accent); }
/* 批量视频：选择模式 */
.btn.is-on { border-color: var(--accent); color: var(--accent-text); background: var(--accent-bg); }
.video-retry-failed { color: var(--warning); border-color: var(--warning-bg); }
.video-task-row.is-selected { background: var(--sel-bg); box-shadow: inset 0 0 0 1.5px var(--sel); }
.video-task-check {
  position: absolute;
  top: 5px;
  right: 5px;
  z-index: 2;
  background: rgba(0,0,0,0.45);
  border-color: rgba(255,255,255,0.55);
}
.video-task-check.on { background: var(--accent); border-color: var(--accent); }
/* 生成前生效配置小结 */
.video-inspector-effective {
  margin: 0;
  padding: 4px 8px;
  border: 1px solid var(--accent-glow);
  border-radius: var(--radius);
  background: var(--accent-bg);
  color: var(--accent-text);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.4;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* 生成参数：强调卡片，时长是当前分镜生成的核心参数 */
.video-params-card {
  padding: 7px 10px;
  border: 1px solid var(--accent-glow);
  border-radius: var(--radius-lg);
  background: var(--accent-bg);
}
/* 审核失败引导 */
.video-task-error-hint {
  margin-top: 3px;
  color: var(--accent-text);
  font-weight: 600;
}
/* 批量生成确认弹窗 */
.batch-video-dialog { width: 420px; max-width: calc(100vw - 48px); }
.batch-video-body { display: flex; flex-direction: column; gap: 10px; }
.pace-options { display: flex; flex-direction: column; gap: 8px; }
.pace-card {
  display: flex; flex-direction: column; gap: 4px; align-items: flex-start;
  width: 100%; text-align: left; padding: 12px 14px; border-radius: var(--radius);
  border: 1px solid var(--border); background: var(--surface-raised); color: var(--text-0); cursor: pointer;
}
.pace-card strong { font-size: 14px; }
.pace-card span { font-size: 12px; color: var(--text-3); line-height: 1.45; }
.pace-card.on { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, var(--surface-raised)); }
.pace-card:hover { border-color: color-mix(in srgb, var(--accent) 45%, var(--border)); }
.batch-video-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
  color: var(--text-2);
  padding: 8px 12px;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--bg-input);
}
.batch-video-row strong { color: var(--text-0); font-weight: 600; }
.batch-video-note { margin: 4px 0 0; font-size: 11px; color: var(--text-3); line-height: 1.6; }
.batch-balance-alert {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  margin-top: 4px;
  padding: 12px 14px;
  border-radius: var(--radius);
  border: 1px solid color-mix(in srgb, var(--warning, #d97706) 35%, var(--surface-outline));
  background: color-mix(in srgb, var(--warning, #d97706) 12%, var(--surface-raised));
}
.batch-balance-alert-icon {
  flex: 0 0 auto;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--warning, #d97706) 18%, transparent);
  color: var(--warning, #d97706);
}
.batch-balance-alert-body {
  flex: 1;
  min-width: 0;
  text-align: left;
}
.batch-balance-alert-body strong {
  display: block;
  font-size: 13px;
  font-weight: 700;
  color: var(--warning, #d97706);
}
.batch-balance-alert-body p {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-1);
}
.batch-balance-recharge {
  margin-top: 10px;
  background: var(--warning, #d97706);
  color: #fff;
  border-color: transparent;
}
.batch-balance-recharge:hover {
  filter: brightness(0.95);
  color: #fff;
}
.video-task-row {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-top: 1px solid var(--surface-outline);
  transition: background 0.16s var(--ease-out), border-color 0.16s var(--ease-out);
  cursor: pointer;
}
.video-task-row:first-child {
  border-top: 0;
}
.video-task-row:hover,
.video-task-row.is-pending {
  background: var(--bg-hover);
}
.video-task-row.is-failed {
  background: var(--error-bg);
}
.video-task-row.active {
  background: var(--sel-bg);
  box-shadow: inset 0 0 0 1.5px var(--sel), 0 0 0 3px var(--sel-glow);
}
.video-task-row:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.video-task-preview {
  position: relative;
  width: 56px;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius-sm);
  background: var(--bg-2);
}
.video-task-preview video,
.video-task-preview img {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}
.video-task-empty {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
}
.video-task-index {
  position: absolute;
  left: 3px;
  top: 3px;
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(0,0,0,0.56);
  color: #fff;
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 800;
}
.video-task-main {
  min-width: 0;
}
.video-task-line {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}
.video-task-name {
  min-width: 0;
  font-size: 12px;
  line-height: 1.35;
  color: var(--text-0);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.video-task-meta-line {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 2px;
  font-size: 10.5px;
  color: var(--text-3);
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
}
.video-task-loc {
  color: var(--text-2);
}
.video-task-sep { color: var(--text-3); opacity: 0.5; }
.video-task-error {
  margin-top: 5px;
  font-size: 11px;
  line-height: 1.45;
  color: var(--error);
}
.video-task-error-hint {
  margin-top: 3px;
  color: var(--accent-text, var(--accent));
  font-weight: 600;
}
.video-task-status {
  justify-self: end;
  align-self: center;
}
/* 行内紧凑状态（窄列表用）：小圆点 + 文字 */
.video-task-state {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-3);
  white-space: nowrap;
}
.video-task-state.is-done { color: var(--success); }
.video-task-state.is-pending { color: var(--accent-text); }
.video-task-state.is-failed { color: var(--warning); }
.video-task-action {
  justify-self: end;
  align-self: center;
  min-width: 0;
  width: 24px;
  height: 24px;
  padding: 0;
}
.video-task-inspector {
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  border-left: 1px solid var(--border);
  background: var(--surface-muted);
}
.video-task-inspector .video-task-player,
.video-task-inspector .video-player-history {
  flex: none;
}
.video-inspector-head {
  min-height: 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--surface-outline);
}
.video-inspector-title { color: var(--text-0); font-size: 14px; font-weight: 700; }
.video-inspector-sub { margin-top: 2px; color: var(--text-3); font-size: 11px; }
.video-inspector-body { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; padding: 16px 18px 18px; }
/* 时长参数 + 生成操作常驻底部：不随检查器滚动 */
.video-inspector-footer {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 9px 14px 11px;
  border-top: 1px solid var(--border);
  background: var(--surface-muted);
}
.video-inspector-section { display: flex; flex-direction: column; gap: 7px; }
.video-inspector-label { color: var(--text-0); font-size: 12px; font-weight: 700; }
.video-inspector-label-hero {
  color: var(--accent);
  font-size: 13px;
  display: flex;
  align-items: center;
  gap: 6px;
}
.video-inspector-label-hero::before {
  content: '';
  width: 3px;
  height: 13px;
  border-radius: 2px;
  background: var(--accent);
}
.video-inspector-prompt-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
/* MentionTextarea 内部元素需 :deep 穿透（scoped 样式默认到不了子组件内部） */
:deep(.video-inspector-prompt) {
  min-height: 176px;
  font-size: 13px;
  line-height: 1.6;
}
.video-inspector-params { display: grid; gap: 8px; }
.video-inspector-params div { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; }
.video-inspector-params dt { color: var(--text-3); }
.video-inspector-params dd { margin: 0; color: var(--text-1); text-align: right; }
.video-inspector-action { width: 100%; min-height: 32px; height: 32px; padding: 0 12px; font-size: 12.5px; }
/* 绑定参考图：当前分镜已绑定素材的图片平铺（生成时作为参考图提交） */
.video-bound-refs { display: grid; grid-template-columns: repeat(auto-fill, minmax(64px, 1fr)); gap: 8px; }
.video-bound-ref {
  position: relative;
  aspect-ratio: 1;
  overflow: hidden;
  padding: 0;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--bg-2);
  color: var(--text-3);
  cursor: pointer;
  transition: border-color 0.15s var(--ease-out);
}
.video-bound-ref:hover { border-color: var(--accent); }
.video-bound-ref:disabled { cursor: default; }
.video-bound-ref:disabled:hover { border-color: var(--surface-outline); }
.video-bound-ref img { width: 100%; height: 100%; object-fit: cover; display: block; }
.video-bound-ref small {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 2px 5px;
  background: rgba(0,0,0,0.58);
  color: #fff;
  font-size: 9.5px;
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.video-bound-ref-empty { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; font-size: 11px; }
.video-bound-refs-empty { padding: 10px; border: 1px dashed var(--surface-outline); border-radius: var(--radius); color: var(--text-3); font-size: 11px; line-height: 1.5; }
.video-param-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 12px; white-space: nowrap; }
.video-param-name { color: var(--text-1); font-weight: 600; flex-shrink: 0; }
.video-param-value { color: var(--text-1); text-align: right; font-size: 11px; }
.video-param-control { display: inline-flex; align-items: center; gap: 6px; }
.video-param-unit { font-size: 11px; color: var(--text-2); }
.video-duration-input { width: 56px; height: 24px; padding: 2px 6px; font-size: 12px; font-weight: 700; font-family: var(--font-mono); text-align: center; }

/* Prod grid */
.prod-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 12px; }
.prod-card {
  display: flex; flex-direction: column; overflow: hidden;
  transition: transform 0.18s var(--ease-out), box-shadow 0.18s var(--ease-out), border-color 0.18s var(--ease-out);
  border-radius: 20px;
  background: var(--surface-raised);
  border: 1px solid var(--surface-outline);
}
.prod-card:hover { transform: translateY(-2px); box-shadow: var(--shadow-lift); }
.prod-cover { position: relative; aspect-ratio: 16/9; background: var(--bg-2); overflow: hidden; }
.prod-cover img { width: 100%; height: 100%; object-fit: cover; }
.prod-video { width: 100%; height: 100%; object-fit: cover; background: #000; display: block; }
.prod-cover-empty { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: var(--text-3); }
.prod-idx {
  position: absolute; top: 5px; left: 5px; font-size: 10px; font-weight: 700;
  font-family: var(--font-mono); background: rgba(0,0,0,0.5); color: #fff; padding: 1px 5px; border-radius: 3px;
}
.prod-overlay-badge {
  position: absolute; bottom: 5px; right: 5px; font-size: 10px; font-weight: 600;
  background: var(--success); color: var(--on-accent); padding: 1px 5px; border-radius: 3px;
}
.prod-info { padding: 10px 12px 8px; }
.prod-desc { font-size: 12px; line-height: 1.4; }
.prod-meta-line { margin-top: 5px; font-size: 10px; color: var(--text-3); }
.prod-dots { display: flex; align-items: center; gap: 4px; margin-top: 5px; color: var(--text-3); }
.prod-error {
  margin-top: 6px;
  font-size: 11px;
  line-height: 1.45;
  color: var(--error);
}
.prod-actions { display: flex; gap: 6px; padding: 8px 10px 10px; border-top: 1px solid var(--surface-outline); }
.prod-actions .btn { flex: 1; justify-content: center; }

/* Asset detail dialog */
.asset-detail-overlay {
  z-index: 118;
  padding: 28px;
}
.custom-variant-overlay {
  z-index: 130;
}
.asset-detail-dialog {
  width: min(1040px, calc(100vw - 56px));
  max-height: calc(100vh - 56px);
}
.asset-detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--surface-outline);
}
.asset-detail-title-block {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.asset-detail-kicker {
  color: var(--text-3);
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.asset-detail-title {
  margin: 0;
  color: var(--text-0);
  font-size: 18px;
  line-height: 1.2;
  font-family: var(--font-display);
}
.asset-detail-head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.asset-detail-body {
  min-height: 0;
  overflow: auto;
  padding: 16px;
}
.asset-detail-shell {
  display: grid;
  grid-template-columns: minmax(280px, 380px) minmax(0, 1fr);
  gap: 14px;
  align-items: start;
}
.asset-detail-preview-panel,
.asset-detail-editor-panel {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.asset-ref-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 4px;
  border-top: 1px solid var(--border);
}
.asset-ref-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.asset-ref-thumb {
  width: 72px;
  height: 72px;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
  background: var(--surface-sunken, var(--bg-muted));
  cursor: pointer;
}
.asset-ref-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.asset-ref-empty {
  min-width: 120px;
  min-height: 40px;
  display: grid;
  place-items: center;
  padding: 8px 12px;
  border: 1px dashed var(--border);
  border-radius: 10px;
  color: var(--text-3);
  font-size: 12px;
}
.asset-ref-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.asset-voice-panel .asset-detail-edit-field {
  margin-top: 2px;
}
.asset-voice-player {
  flex: 1;
  min-width: 180px;
  max-width: 360px;
}
.asset-voice-player audio {
  width: 100%;
  height: 36px;
}
.tag-voice {
  background: var(--accent-bg);
  color: var(--accent-text);
  border: none;
}
.video-bound-ref-voice {
  display: inline-block;
  margin-left: 4px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: 9px;
  font-weight: 760;
  vertical-align: middle;
}
.asset-detail-preview-panel {
  position: sticky;
  top: 0;
}
.asset-detail-section-title {
  min-height: 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: var(--text-1);
  font-size: 12px;
  font-weight: 820;
  letter-spacing: 0.02em;
}
.asset-detail-section-title .dim {
  font-size: 11px;
  font-weight: 560;
  letter-spacing: 0;
  text-align: right;
}
.asset-detail-state {
  min-height: 20px;
  display: inline-flex;
  align-items: center;
  padding: 0 7px;
  border-radius: 999px;
  background: var(--overlay-track);
  color: var(--text-3);
  font-size: 10px;
  font-weight: 760;
  white-space: nowrap;
}
.asset-detail-state.is-ready {
  color: var(--success);
  background: var(--success-bg);
}
.asset-detail-state.is-pending {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.asset-detail-media-frame {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  display: block;
  padding: 0;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--bg-2);
  color: var(--text-3);
  overflow: hidden;
  cursor: zoom-in;
}
.asset-detail-media-frame:disabled {
  cursor: default;
  opacity: 1;
}
.asset-detail-media-frame:focus-visible {
  outline: none;
  border-color: var(--action-primary);
  box-shadow: 0 0 0 3px var(--button-focus);
}
.asset-detail-media-frame img {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}
.asset-detail-media-empty {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
}
.asset-detail-desc {
  margin: 0;
  color: var(--text-1);
  font-size: 13px;
  line-height: 1.7;
}
.asset-detail-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.asset-detail-field {
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--surface-muted);
}
.asset-detail-field span,
.asset-detail-edit-field span,
.asset-detail-text-block span,
.asset-detail-shot-head {
  display: block;
  color: var(--text-3);
  font-size: 10px;
  font-weight: 780;
  letter-spacing: 0.04em;
}
.asset-detail-field strong {
  display: block;
  margin-top: 5px;
  min-width: 0;
  overflow: hidden;
  color: var(--text-0);
  font-size: 12px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.asset-detail-text-block {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.asset-detail-edit-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.asset-detail-edit-grid--character,
.asset-detail-edit-grid--scene {
  grid-template-columns: 1fr;
}
.asset-detail-edit-field {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.asset-detail-textarea {
  min-height: 138px;
  resize: vertical;
}
.asset-detail-edit-grid--character .asset-detail-textarea,
.asset-detail-edit-grid--scene .asset-detail-textarea {
  min-height: 164px;
}
.asset-detail-meta-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.asset-variant-panel {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--surface-outline);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.asset-variant-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}
.asset-variant-head-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.asset-variant-head-text strong {
  font-size: 12px;
  color: var(--text-0);
  letter-spacing: 0.02em;
}
.asset-variant-head-text .dim {
  font-size: 11px;
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.asset-variant-upload {
  flex-shrink: 0;
  gap: 5px;
}
.asset-variant-gallery {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding-bottom: 2px;
  scrollbar-width: thin;
}
.asset-variant-card {
  width: 148px;
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.asset-variant-card.is-primary .asset-variant-thumb {
  border-color: color-mix(in srgb, var(--accent) 70%, var(--surface-outline));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 28%, transparent);
}
.asset-variant-card.is-pending .asset-variant-thumb {
  opacity: 0.75;
}
.asset-variant-thumb {
  position: relative;
  width: 148px;
  height: 84px;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--surface-muted);
  overflow: hidden;
  display: grid;
  place-items: center;
  padding: 0;
  cursor: pointer;
}
.asset-variant-thumb:disabled {
  cursor: default;
  opacity: 0.7;
}
.asset-variant-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center top;
}
.asset-variant-badge {
  position: absolute;
  left: 6px;
  bottom: 6px;
  max-width: calc(100% - 12px);
  padding: 2px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--bg) 82%, transparent);
  color: var(--text-0);
  font-size: 10px;
  font-weight: 700;
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  pointer-events: none;
}
.asset-variant-empty {
  color: var(--text-3);
  font-size: 12px;
}
.asset-variant-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
}
.asset-variant-action {
  appearance: none;
  border: 1px solid var(--surface-outline);
  border-radius: calc(var(--radius) - 2px);
  background: var(--surface-muted);
  color: var(--text-2);
  font-size: 10px;
  font-weight: 650;
  line-height: 1.2;
  padding: 4px 2px;
  cursor: pointer;
  text-align: center;
}
.asset-variant-action:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--text-0);
}
.asset-variant-action.is-danger:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--danger, #c44) 55%, var(--surface-outline));
  color: var(--danger, #c44);
}
.asset-variant-action:disabled {
  opacity: 0.45;
  cursor: default;
}
.asset-variant-empty-hint {
  margin: 0;
  font-size: 11px;
  color: var(--text-3);
}
.asset-variant-presets-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.asset-variant-model {
  width: 100%;
}
.asset-variant-model :deep(.model-select) {
  width: 100%;
  min-width: 0;
}
.asset-variant-model :deep(.model-select-trigger) {
  flex: 1;
  min-width: 0;
  max-width: none;
}
.asset-variant-presets-label {
  font-size: 10px;
  font-weight: 780;
  letter-spacing: 0.04em;
  color: var(--text-3);
}
.asset-variant-presets {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}
.asset-variant-chip {
  appearance: none;
  min-width: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 6px 4px;
  border: 1px solid var(--surface-outline);
  border-radius: 999px;
  background: var(--surface-muted);
  color: var(--text-1);
  font-size: 11px;
  font-weight: 650;
  cursor: pointer;
}
.asset-variant-chip:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--text-0);
}
.asset-variant-chip:disabled {
  opacity: 0.45;
  cursor: default;
}
.asset-variant-chip.is-custom {
  border-style: dashed;
}
.storyboard-ref-outfits {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.storyboard-ref-outfits-label {
  font-size: 10px;
  color: var(--text-3);
  font-weight: 700;
}
.storyboard-ref-outfits-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.storyboard-ref-outfit {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px 2px 2px;
  border: 1px solid var(--surface-outline);
  border-radius: 999px;
  background: var(--surface-muted);
  color: var(--text-2);
  font-size: 10px;
  cursor: pointer;
}
.storyboard-ref-outfit img {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  object-fit: cover;
}
.storyboard-ref-outfit.active {
  border-color: var(--accent);
  color: var(--text-0);
  background: color-mix(in srgb, var(--accent) 12%, var(--surface-muted));
}
.asset-detail-meta-item {
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--surface-muted);
}
.asset-detail-meta-item span {
  display: block;
  color: var(--text-3);
  font-size: 10px;
  font-weight: 780;
  letter-spacing: 0.04em;
}
.asset-detail-meta-item strong {
  display: block;
  margin-top: 4px;
  min-width: 0;
  color: var(--text-0);
  font-size: 12px;
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.asset-detail-text-block > div,
.asset-detail-shot-list {
  padding: 10px;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--surface-muted);
}
.asset-detail-text-block p {
  margin: 5px 0 0;
  color: var(--text-2);
  font-size: 12px;
  line-height: 1.55;
}
.asset-detail-shot-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.asset-detail-shot-items {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.asset-detail-shot-row {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  color: var(--text-2);
  font-size: 11px;
}
.asset-detail-shot-row strong {
  min-width: 0;
  overflow: hidden;
  color: var(--text-1);
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.asset-detail-shot-row small,
.asset-detail-empty {
  color: var(--text-3);
  font-size: 11px;
}
.asset-detail-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid var(--surface-outline);
}
.asset-detail-secondary-actions,
.asset-detail-primary-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.asset-detail-prompt-panel {
  min-width: 0;
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--surface-outline);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.asset-detail-prompt-head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.asset-detail-copy-btn {
  gap: 5px;
}
.asset-detail-prompt-textarea {
  min-height: 96px;
  max-height: 260px;
  overflow: auto;
  padding: 12px 14px;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--surface-muted);
  color: var(--text-1);
  font-size: 12px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
  resize: vertical;
  width: 100%;
}
.asset-detail-prompt-hint {
  margin: 0;
  color: var(--text-3);
  font-size: 11px;
  line-height: 1.5;
}
.asset-detail-readonly-grid {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.asset-detail-readonly {
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--surface-outline);
  border-radius: var(--radius);
  background: var(--surface-muted);
}
.asset-detail-readonly span {
  display: block;
  color: var(--text-3);
  font-size: 10px;
  font-weight: 780;
  letter-spacing: 0.04em;
}
.asset-detail-readonly p {
  margin: 6px 0 0;
  color: var(--text-1);
  font-size: 12px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
  user-select: text;
}
.asset-detail-readonly p.dim {
  color: var(--text-3);
}

/* Image viewer */
.image-viewer-overlay {
  z-index: 120;
  padding: 28px;
}
.image-viewer-dialog {
  width: min(1100px, calc(100vw - 56px));
  max-height: calc(100vh - 56px);
  background: var(--header-bg);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
}
.image-viewer-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 18px;
  border-bottom: 1px solid var(--surface-outline);
}
.image-viewer-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-1);
  font-family: var(--font-display);
}
.image-viewer-body {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  overflow: auto;
  min-height: 0;
}
.image-viewer-img {
  display: block;
  max-width: 100%;
  max-height: calc(100vh - 140px);
  border-radius: 18px;
  box-shadow: var(--shadow-xl);
  background: var(--surface-muted);
}

/* Export */
.export-split { flex: 1; display: flex; min-height: 0; }
.export-main { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; align-items: stretch; gap: 18px; padding: 16px 20px 24px; }
.export-section { display: flex; flex-direction: column; min-height: 0; }
.export-section-grow { flex: 1; }
.export-section-head {
  display: flex;
  align-items: center;
  gap: 8px 12px;
  margin-bottom: 10px;
  flex-wrap: wrap;
}
.export-section-heading {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  flex: 1;
}
.export-section-title { font-size: 13px; font-weight: 800; color: var(--text-0); }
.export-section-meta { font-size: 11px; white-space: nowrap; }
.export-tools-section .export-section-meta { white-space: normal; }
.export-section-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  margin-left: auto;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.export-merge-strip { display: flex; gap: 12px; overflow-x: auto; padding-bottom: 4px; }
.merge-card {
  flex: 0 0 auto;
  width: 260px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border-radius: var(--radius);
  background: var(--surface-raised);
  border: 1px solid var(--border);
}
.merge-card video {
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 6px;
  background: var(--media-surface);
  display: block;
}
.merge-card-pending {
  width: 100%;
  aspect-ratio: 16 / 9;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 0 12px;
  border-radius: 6px;
  background: var(--surface-muted);
  color: var(--text-3);
  font-size: 11px;
  text-align: center;
  box-sizing: border-box;
}
.merge-card-pending.is-failed { color: var(--error); background: var(--error-bg); }
.merge-progress-track {
  width: 72%;
  height: 4px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--text-3) 18%, transparent);
  overflow: hidden;
}
.merge-progress-fill {
  height: 100%;
  border-radius: inherit;
  background: var(--accent, #c45c26);
  transition: width 0.35s ease;
}
.merge-card-meta { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--text-3); min-width: 0; }
.merge-card-actions { display: flex; align-items: center; gap: 4px; margin-left: auto; flex-shrink: 0; }
.merge-card.playable { cursor: pointer; }
.merge-card.playable:hover { border-color: var(--border-strong); box-shadow: var(--shadow-card); }
.merge-card-thumb { position: relative; }
.merge-card-play {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: rgba(0,0,0,0.28);
  color: #fff;
  opacity: 0;
  transition: opacity 0.15s var(--ease-out);
  pointer-events: none;
}
.merge-card.playable:hover .merge-card-play { opacity: 1; }
.merge-viewer-dialog { width: min(1080px, calc(100vw - 56px)); }
.merge-viewer-body {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  min-height: 0;
}
.merge-viewer-video {
  width: 100%;
  max-height: calc(100vh - 220px);
  border-radius: var(--radius);
  background: #000;
  display: block;
}
.export-merge-empty {
  padding: 14px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  color: var(--text-3);
  font-size: 12px;
  text-align: center;
}
.export-grid {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  align-content: start;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 12px;
}
.exp-card { display: flex; flex-direction: column; align-items: stretch; gap: 6px; padding: 8px; border-radius: var(--radius); background: var(--surface-raised); border: 1px solid var(--border); }
.exp-card:hover { border-color: var(--border-strong); box-shadow: var(--shadow-card); }
.exp-card.playable { cursor: pointer; }
.exp-card.selected { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-glow); }
.exp-check {
  position: absolute;
  right: 6px;
  top: 6px;
  width: 18px;
  height: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  border: 1.5px solid rgba(255,255,255,0.9);
  background: rgba(0,0,0,0.35);
  color: #fff;
}
.exp-check.on { background: var(--accent); border-color: var(--accent); }
.exp-thumb {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border: 1px solid var(--surface-outline);
  border-radius: 6px;
  background: var(--media-surface);
}
.exp-thumb video { width: 100%; height: 100%; object-fit: cover; display: block; }
.exp-thumb-empty { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: var(--text-3); }
.exp-thumb-index {
  position: absolute;
  left: 5px;
  top: 5px;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(0,0,0,0.56);
  color: #fff;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 800;
}
.exp-thumb-duration {
  position: absolute;
  right: 5px;
  bottom: 5px;
  padding: 1px 4px;
  border-radius: 3px;
  background: rgba(0,0,0,0.6);
  color: #fff;
  font-family: var(--font-mono);
  font-size: 9px;
}
/* 镜头预览：悬停浮现的居中播放钮，点击打开预览弹窗（不影响卡片勾选） */
.exp-play {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%) scale(0.9);
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: rgba(0,0,0,0.62);
  color: #fff;
  opacity: 0;
  cursor: pointer;
  transition: opacity 0.15s, transform 0.15s, background 0.15s;
}
.exp-card:hover .exp-play { opacity: 1; transform: translate(-50%, -50%) scale(1); }
.exp-play:hover { background: var(--accent); }
/* 导出完成手动标记按钮 */
.export-done-btn.on {
  background: var(--success-bg, var(--accent-bg));
  color: var(--success, var(--accent-text));
  border-color: transparent;
  font-weight: 600;
}
.exp-row-line { display: flex; align-items: center; gap: 8px; min-width: 0; }

/* Shared */
.dim { color: var(--text-3); }

/* 笔记本 / 中等桌面屏幕（1280~1600px，含 1080p 125%/150% 缩放）：顶栏双行 Grid，避免标题与集数徽章被挤压错位 */
@media (max-width: 1600px) {
  .studio-topbar {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      "main actions"
      "models models";
    align-items: center;
    gap: 6px 12px;
    padding: 6px 10px;
  }

  .studio-topbar-main {
    grid-area: main;
    min-width: 0;
  }

  .studio-topbar-side {
    display: contents;
  }

  .studio-actions {
    grid-area: actions;
    flex-shrink: 0;
    justify-self: end;
  }

  .studio-model-picks {
    grid-area: models;
    display: flex;
    align-items: center;
    flex-wrap: nowrap;
    gap: 10px;
    margin-right: 0;
    padding-right: 0;
    border-right: 0;
    padding-top: 6px;
    border-top: 1px solid var(--border);
    min-width: 0;
  }

  .studio-model-picks :deep(.model-select) {
    flex: 0 1 auto;
    min-width: 0;
  }

  .studio-model-picks :deep(.model-select-picker) {
    max-width: 220px;
  }
}

@media (max-width: 1080px) {
  .studio-body {
    grid-template-columns: 1fr;
  }

  .video-task-workbench.has-player {
    grid-template-columns: var(--vleft, 208px) minmax(0, 1fr);
  }

  .video-task-side {
    grid-template-columns: minmax(0, 1fr) var(--vright, 260px);
  }

  .video-main-grid {
    grid-template-columns: 1fr;
  }

  .split-layout,
  .export-split {
    flex-direction: column;
  }

  .sb-scene-select { max-width: none; flex: 1; }

  .detail-panel {
    min-height: 420px;
  }

  .field-grid-4 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .character-asset-grid {
    grid-template-columns: repeat(auto-fill, minmax(420px, 1fr));
  }

  .video-task-head {
    align-items: flex-start;
    flex-direction: column;
  }

  .video-task-metrics {
    width: 100%;
    margin-left: 0;
    justify-content: flex-start;
  }

  .video-task-row {
    grid-template-columns: 56px minmax(0, 1fr);
  }

  .video-task-action {
    justify-self: start;
  }

  .image-viewer-overlay {
    padding: 16px;
  }

  .image-viewer-dialog {
    width: calc(100vw - 32px);
    max-height: calc(100vh - 32px);
  }

  .asset-detail-overlay {
    padding: 16px;
  }

  .asset-detail-dialog {
    width: calc(100vw - 32px);
    max-height: calc(100vh - 32px);
  }

  .asset-detail-shell {
    grid-template-columns: 1fr;
  }

  .asset-detail-preview-panel {
    position: static;
  }

  .asset-detail-grid,
  .asset-detail-edit-grid,
  .asset-detail-text-block {
    grid-template-columns: 1fr;
  }

}

/* ===== 任务列表面板 ===== */
.gen-task-row {
  grid-template-columns: 72px minmax(0, 1fr);
  align-items: start;
  gap: 10px 12px;
  cursor: default;
}
.gen-task-row .video-task-preview {
  width: 72px;
  aspect-ratio: 1;
  border-radius: 12px;
}
.gen-task-row .video-task-preview img {
  cursor: zoom-in;
}
.gen-task-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.gen-task-title-row .video-task-name {
  flex: 1;
  min-width: 0;
}
.gen-task-title-row .video-task-status {
  flex-shrink: 0;
}
.gen-task-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  margin-top: 4px;
}
.gen-task-chip {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  min-height: 20px;
  padding: 0 7px;
  border-radius: 999px;
  background: var(--overlay-track, var(--bg-2));
  border: 1px solid var(--surface-outline);
  color: var(--text-2);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.2;
}
.gen-task-chip.is-id {
  font-family: var(--font-mono);
  color: var(--text-3);
}

/* 任务触发按钮(顶栏) */
.task-drawer-trigger {
  position: relative;
}
.task-drawer-badge {
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--action-primary-text);
  font-size: 10px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}

/* 右侧抽屉 */
.task-drawer-overlay {
  position: fixed;
  inset: 0;
  z-index: 118;
  display: flex;
  justify-content: flex-end;
  background: var(--scrim);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  animation: fadeIn 0.18s var(--ease-out);
}
.task-drawer {
  width: min(560px, 100vw);
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--panel-bg);
  border-left: 1px solid var(--panel-border);
  box-shadow: var(--shadow-xl);
  animation: taskDrawerIn 0.22s var(--ease-out);
}
@keyframes taskDrawerIn {
  from { transform: translateX(24px); opacity: 0; }
  to { transform: translateX(0); opacity: 1; }
}
.task-drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--surface-outline);
}
.task-drawer-head-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.task-drawer-metrics {
  padding: 10px 16px;
  border-bottom: 1px solid var(--surface-outline);
}
.task-drawer-body {
  flex: 1;
  overflow-y: auto;
}
.task-drawer-empty {
  flex: 1;
  justify-content: center;
}

@media (max-width: 768px) {
  .task-drawer-overlay {
    align-items: flex-end;
    justify-content: stretch;
  }
  .task-drawer {
    position: relative;
    width: 100%;
    height: min(88vh, 100%);
    max-height: calc(100dvh - 8px);
    border-left: 0;
    border-radius: 18px 18px 0 0;
    padding-bottom: env(safe-area-inset-bottom);
    animation: taskDrawerUp 0.24s var(--ease-out);
  }
  @keyframes taskDrawerUp {
    from { transform: translateY(28px); opacity: 0.72; }
    to { transform: translateY(0); opacity: 1; }
  }
  .task-drawer-head {
    position: relative;
    padding: 18px 14px 10px;
    gap: 8px;
  }
  .task-drawer-head::before {
    content: '';
    position: absolute;
    top: 8px;
    left: 50%;
    width: 36px;
    height: 4px;
    border-radius: 99px;
    background: color-mix(in srgb, var(--text-3) 35%, transparent);
    transform: translateX(-50%);
  }
  .task-drawer-head .video-task-title {
    font-size: 15px;
    font-weight: 800;
  }
  .task-drawer-metrics {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
    padding: 8px 14px 12px;
  }
  .task-drawer-metrics .video-task-metric {
    justify-content: center;
    width: 100%;
    min-height: 28px;
    font-size: 11px;
  }
  .task-drawer-body {
    padding: 0 12px 16px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    background:
      linear-gradient(180deg, color-mix(in srgb, var(--surface-muted, #ede6d6) 55%, transparent), transparent 18px),
      var(--panel-bg);
  }
  .task-drawer-body .gen-task-row,
  .task-drawer-body .gen-task-row:first-child,
  .task-drawer-body .gen-task-row + .gen-task-row {
    grid-template-columns: 64px minmax(0, 1fr);
    gap: 10px;
    margin: 0;
    padding: 10px;
    border: 1px solid var(--surface-outline);
    border-radius: 14px;
    background: var(--surface-raised, #fffdf8);
    box-shadow: 0 1px 0 rgba(20, 17, 12, 0.03);
  }
  .task-drawer-body .gen-task-row.is-pending {
    border-color: color-mix(in srgb, var(--accent) 28%, var(--surface-outline));
    background: color-mix(in srgb, var(--accent-bg) 42%, var(--surface-raised, #fffdf8));
  }
  .task-drawer-body .gen-task-row.is-failed {
    border-color: color-mix(in srgb, var(--warning, #d97706) 28%, var(--surface-outline));
  }
  .task-drawer-body .gen-task-row .video-task-preview {
    width: 64px;
    border-radius: 10px;
  }
  .task-drawer-body .gen-task-title-row .video-task-name {
    font-size: 13px;
    font-weight: 750;
  }
  .task-drawer-body .video-task-status {
    min-height: 20px;
    padding: 0 7px;
    font-size: 10px;
  }
  .task-drawer-body .gen-task-chip {
    max-width: 100%;
  }
  .task-drawer-body .gen-task-chip:first-child {
    max-width: min(100%, 52vw);
  }
}

@media (max-width: 860px) {
  .studio {
    padding: 8px;
    gap: 8px;
  }

  .studio-meta-inline {
    display: none;
  }

  .studio-model-picks {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
  }

  .studio-model-picks :deep(.model-select) {
    width: 100%;
    min-width: 0;
  }

  .studio-model-picks :deep(.model-select-picker) {
    max-width: none;
  }

  .sidebar {
    max-height: 340px;
  }

  .studio-actions {
    flex-wrap: nowrap;
  }

  .toolbar-right,
  .export-bar {
    flex-wrap: wrap;
  }

  .asset-grid,
  .character-asset-grid,
  .prod-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .character-asset-card {
    min-height: 0;
  }

  .character-asset-overview {
    grid-template-columns: 1fr;
  }

  .character-portrait {
    width: auto;
  }

  .character-asset-main {
    padding: 10px;
  }

  .character-asset-head {
    align-items: stretch;
    flex-direction: column;
  }
  .character-asset-actions {
    width: 100%;
    flex-wrap: nowrap;
  }
  .character-asset-actions .btn {
    flex: 1 1 0;
    justify-content: center;
  }

  .video-task-workbench {
    grid-template-columns: 1fr;
    overflow-y: auto;
  }
  /* 盖过 1080 的 .has-player + --vleft，避免 H5 左栏过宽 */
  .video-task-workbench.has-player {
    grid-template-columns: min(128px, 34vw) minmax(0, 1fr);
    overflow: hidden;
  }

  /* 窄屏纵向堆叠后无栏间分界，隐藏拖拽分隔条 */
  .video-col-divider { display: none; }

  .video-task-inspector {
    border-top: 1px solid var(--surface-outline);
    border-left: 0;
  }

  .video-task-side {
    display: flex;
    flex-direction: column;
    border-top: 1px solid var(--surface-outline);
    border-left: 0;
  }

  /* 窄屏：中列改为纵向堆叠，由外层 workbench 整体滚动 */
  .video-main-col {
    display: flex;
    flex-direction: column;
    flex: none;
  }

  .video-main-scroll {
    flex: none;
    overflow: visible;
  }

  .video-task-side .video-task-inspector {
    flex: none; /* 窄屏下由外层 workbench 整体滚动，检查器按内容撑开，不参与 flex 收缩 */
    border-top: 0;
    display: flex;
    flex-direction: column;
    overflow: visible;
  }

  .video-inspector-body {
    overflow: visible;
  }

  .video-task-player {
    flex: none; /* 禁止收缩：否则 stage 的 min-height 会使其溢出播放器并遮挡下方检查器 */
  }

  .video-player-stage {
    flex: none;
    max-height: 220px;
  }

  .frame-row {
    flex-direction: column;
    align-items: stretch;
  }

  .detail-hero {
    grid-template-columns: 1fr;
  }

  .field-grid-2,
  .field-grid-4 {
    grid-template-columns: 1fr;
  }

  .frame-thumbs {
    width: 100%;
  }

  .frame-thumb {
    width: 100%;
  }

}
@media (max-width: 768px) {
  .studio {
    padding: 6px;
    padding-bottom: max(6px, env(safe-area-inset-bottom));
    gap: 6px;
    overflow-x: hidden;
  }
  .main,
  .content-panel,
  .prod-content {
    overflow-x: hidden;
    max-width: 100%;
    min-width: 0;
  }
  .studio-topbar {
    display: grid;
    grid-template-columns: auto auto minmax(0, 1fr) auto;
    grid-template-areas:
      "brand back title actions"
      "models models models models";
    align-items: center;
    gap: 6px 8px;
    padding: 6px 8px;
  }
  .studio-topbar-main,
  .studio-topbar-side { display: contents; }
  .studio-brand { grid-area: brand; padding: 0; }
  .studio-brand-text { display: none; }
  .studio-topbar .topbar-back {
    grid-area: back;
    min-width: 32px;
    width: 32px;
    padding: 0;
    font-size: 0;
    gap: 0;
  }
  .studio-identity {
    grid-area: title;
    flex-wrap: nowrap;
    min-width: 0;
  }
  .studio-title-row {
    flex: 1;
    min-width: 0;
  }
  .studio-title {
    flex: 1;
    min-width: 0;
    max-width: none;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .studio-meta-row { display: none; }
  /* 三类模型等分一屏可见：上标签、下截断模型名；分辨率落第二行 */
  .studio-model-picks {
    grid-area: models;
    display: grid;
    /* 文本 / 图片 / 视频 / 分辨率 同一行 */
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px 6px;
    margin: 0;
    padding: 0;
    border-right: 0;
    border-top: 0;
    overflow: visible;
    width: 100%;
  }
  .studio-model-picks :deep(.model-select) {
    flex-direction: column;
    align-items: stretch;
    gap: 3px;
    width: 100%;
    max-width: none;
    min-width: 0;
  }
  .studio-model-picks :deep(.model-select-label) {
    font-size: 10px;
    line-height: 1.1;
  }
  .studio-model-picks :deep(.model-select-trigger) {
    width: 100%;
    max-width: none;
    min-width: 0;
    height: 28px;
    padding: 0 6px;
    gap: 4px;
  }
  .studio-model-picks :deep(.model-select-provider),
  .studio-model-picks :deep(.model-select-local) {
    display: none;
  }
  .studio-model-picks :deep(.model-select-value) {
    flex: 1;
    min-width: 0;
  }
  .studio-actions {
    grid-area: actions;
    width: auto;
    flex-wrap: nowrap;
  }
  .studio-actions :deep(.locale-current) { display: none; }
  .studio-actions :deep(.locale-trigger) {
    width: 32px;
    min-width: 32px;
    min-height: 32px;
    padding: 0;
    justify-content: center;
  }
  .studio-actions .btn:not(.btn-icon) {
    width: 32px;
    min-width: 32px;
    height: 32px;
    padding: 0;
    font-size: 0;
    gap: 0;
  }
  .studio-actions .task-drawer-badge { font-size: 10px; }
  .studio-body {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    align-content: stretch;
  }
  /* 进度左侧悬浮：叠在主内容上，不占栅格宽度；顶部手柄可拖动 */
  .sidebar,
  .sidebar.collapsed,
  .sidebar.is-float {
    position: fixed;
    left: max(8px, env(safe-area-inset-left));
    top: 50%;
    transform: translateY(-50%);
    z-index: 55;
    grid-column: 1;
    grid-row: 1;
    width: 96px;
    height: auto;
    max-height: min(72vh, 560px);
    margin: 0;
    border: 1px solid var(--border);
    border-radius: 16px;
    background: var(--surface-raised, #fffdf8);
    box-shadow: var(--shadow-elevated, 0 12px 36px rgba(20, 17, 12, 0.16));
    overflow: hidden;
    pointer-events: auto;
    touch-action: none;
  }
  .sidebar.is-float.is-float-placed,
  .sidebar.is-float.is-float-dragging {
    transform: none;
  }
  .sidebar.is-float-dragging {
    box-shadow: 0 16px 40px rgba(20, 17, 12, 0.28);
    opacity: 0.96;
    user-select: none;
  }
  .sidebar-float-handle {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    padding: 8px 6px 6px;
    border-bottom: 1px solid var(--border);
    cursor: grab;
    touch-action: none;
    user-select: none;
    background: color-mix(in srgb, var(--surface-muted, #ede6d6) 55%, var(--surface-raised, #fffdf8));
  }
  .sidebar-float-handle:active { cursor: grabbing; }
  .sidebar-float-grip {
    width: 22px;
    height: 3px;
    border-radius: 99px;
    background: color-mix(in srgb, var(--text-3) 55%, transparent);
  }
  .sidebar-float-handle-text {
    font-size: 9px;
    font-weight: 650;
    letter-spacing: 0.06em;
    color: var(--text-3);
    line-height: 1;
  }
  .sidebar.is-float .pipeline {
    flex: 1 1 auto;
    height: auto;
    max-height: min(62vh, 480px);
    flex-direction: column;
    align-items: stretch;
    overflow-x: hidden;
    overflow-y: auto;
    padding: 8px 6px 10px;
    gap: 10px;
  }
  .sidebar.is-float .pipe-section {
    flex-direction: column;
    align-items: stretch;
    flex-shrink: 0;
    gap: 2px;
    padding-bottom: 6px;
    border-bottom: 1px dashed color-mix(in srgb, var(--border) 85%, transparent);
  }
  .sidebar.is-float .pipe-section:last-child {
    border-bottom: 0;
    padding-bottom: 0;
  }
  /* 章节：圆点在左，文字在右 */
  .sidebar.is-float .pipe-section-label {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 5px;
    white-space: nowrap;
    padding: 3px 4px 3px 2px;
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.02em;
    text-transform: none;
    color: var(--text-1);
  }
  .sidebar.is-float .pipe-section-state {
    width: 10px;
    height: 10px;
  }
  .sidebar.is-float .pipe-section-tag { display: none; }
  /* 子步骤：缩进 + 圆点在文字前 */
  .sidebar.is-float .pipe-item {
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: flex-start;
    gap: 5px;
    width: 100%;
    min-height: 26px;
    margin: 0;
    padding: 4px 4px 4px 12px;
    grid-template-columns: none;
    text-align: left;
    border-radius: 9px;
  }
  .sidebar.is-float .pipe-item.active::before {
    left: 2px;
    top: 7px;
    bottom: 7px;
    width: 2px;
  }
  .sidebar.is-float .pipe-icon { display: none; }
  .sidebar.is-float .pipe-status-dot {
    display: block;
    width: 6px;
    height: 6px;
    flex-shrink: 0;
    background: color-mix(in srgb, var(--text-3) 45%, transparent);
  }
  .sidebar.is-float .pipe-status-dot.is-done {
    background: var(--success);
  }
  .sidebar.is-float .pipe-copy {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0;
    min-width: 0;
    flex: 1;
  }
  .sidebar.is-float .pipe-label {
    font-size: 10px;
    font-weight: 650;
    line-height: 1.2;
    white-space: normal;
    text-align: left;
  }
  .sidebar.is-float .pipe-item-sub:not(:last-child)::after { display: none; }
  .sidebar.is-float .pipe-sub { display: none; }
  .sidebar.is-float .sidebar-bottom { display: none; }
  /* 主栏独占整页，侧栏只做视口浮层 */
  .main {
    grid-column: 1;
    grid-row: 1;
    padding-left: 0;
    width: 100%;
    min-width: 0;
    height: 100%;
    min-height: 0;
  }
  .step-toolbar { flex-wrap: wrap; align-items: flex-start; height: auto; gap: 8px; }
  .toolbar-right { width: 100%; min-width: 0; overflow-x: auto; flex-wrap: nowrap; -webkit-overflow-scrolling: touch; }
  .toolbar-right .btn { flex: 0 0 auto; }
  .prod-section-bar { align-items: flex-start; }
  .video-section-bar {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    padding: 10px;
    border: 1px solid var(--border);
    border-radius: 14px;
    background: var(--surface-raised);
  }
  .video-section-heading {
    width: 100%;
  }
  .video-section-actions {
    width: 100%;
    margin-left: 0;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }
  .video-section-actions .btn {
    width: 100%;
    min-width: 0;
    justify-content: center;
    min-height: 34px;
    padding: 0 8px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .video-section-actions .btn svg:not(.animate-spin) {
    flex-shrink: 0;
  }
  .video-task-empty-state {
    padding: 28px 16px;
    border-radius: 14px;
    border: 1px dashed var(--border);
    background: color-mix(in srgb, var(--surface-muted, #ede6d6) 35%, var(--surface-raised));
  }
  .video-task-empty-state .btn-primary {
    width: min(100%, 280px);
    min-height: 40px;
    justify-content: center;
  }
  .batch-video-dialog {
    width: calc(100vw - 20px);
    max-width: calc(100vw - 20px);
    border-radius: 16px;
  }
  .pace-card {
    text-align: left;
    padding: 12px;
    border-radius: 12px;
  }
  .asset-section-bar {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }
  .asset-bar-actions {
    margin-left: 0;
    width: 100%;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }
  .asset-bar-divider { display: none; }
  .asset-bar-actions .btn {
    width: 100%;
    min-width: 0;
    justify-content: center;
    padding: 6px 4px;
    min-height: 36px;
    height: auto;
    font-size: 11px;
    line-height: 1.25;
    white-space: normal;
    text-align: center;
    gap: 0;
  }
  .asset-bar-actions .btn svg { display: none; }
  .asset-bar-actions .btn .animate-spin { display: inline-block; }
  .asset-btn-text-full { display: none; }
  .asset-btn-text-short { display: inline; }
  .export-main {
    padding: 12px 12px max(72px, calc(56px + env(safe-area-inset-bottom)));
    gap: 14px;
  }
  .export-section {
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: 14px;
    background: var(--surface-raised);
  }
  .export-section-head {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    margin-bottom: 10px;
    padding: 0;
  }
  .export-section-heading {
    flex-wrap: wrap;
    row-gap: 2px;
  }
  .export-section-meta {
    white-space: normal;
    line-height: 1.35;
  }
  .export-section-actions {
    width: 100%;
    margin-left: 0;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }
  .export-section-actions .btn {
    width: 100%;
    min-width: 0;
    justify-content: center;
    min-height: 34px;
    white-space: nowrap;
  }
  .export-merge-strip {
    gap: 10px;
    margin: 0 -4px;
    padding: 0 4px 6px;
    scrollbar-width: none;
  }
  .export-merge-strip::-webkit-scrollbar { display: none; }
  .merge-card {
    width: min(220px, 72vw);
    border-radius: 12px;
  }
  .merge-card-meta {
    flex-wrap: wrap;
    gap: 4px 6px;
  }
  .merge-card-actions {
    margin-left: 0;
    width: 100%;
  }
  .merge-card-actions .btn {
    flex: 1;
    justify-content: center;
  }
  .export-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .exp-card {
    padding: 6px;
    border-radius: 12px;
    min-width: 0;
  }
  .exp-row-line { gap: 4px; }
  .exp-row-line .truncate { font-size: 10.5px; }
  .detail-head { flex-wrap: wrap; }
  .storyboard-ref-group { grid-template-columns: 1fr; }
  .toolbar-left { flex-wrap: wrap; min-width: 0; }
  .fill-textarea { padding: 16px; font-size: 16px; }
  .prod-content { padding: 8px; }
  /* 视频页锁死外层滚动，让右侧栏自己滚，生成按钮可 sticky 可见 */
  .prod-content:has(.video-task-workbench) {
    overflow: hidden;
  }
  .video-task-workbench.has-player {
    flex: 1;
    min-height: 0;
    grid-template-columns: min(112px, 30vw) minmax(0, 1fr);
    overflow: hidden;
  }
  .video-task-list {
    max-height: none;
    min-height: 0;
    overflow: hidden;
  }
  .video-task-table {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }
  /* 右侧整栏可滚，避免生成按钮被 overflow:hidden 裁掉 */
  .video-task-side {
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    padding-bottom: max(72px, calc(56px + env(safe-area-inset-bottom)));
  }
  .video-task-side .video-task-inspector {
    flex: none;
    overflow: visible;
  }
  .video-inspector-footer {
    position: sticky;
    bottom: 0;
    z-index: 5;
    padding-bottom: max(12px, env(safe-area-inset-bottom));
    box-shadow: 0 -10px 24px rgba(20, 17, 12, 0.08);
  }
  .video-task-head {
    padding: 8px 6px;
    gap: 6px;
  }
  .video-task-title { font-size: 12px; }
  .video-task-meta { font-size: 10px; }
  .video-task-metrics {
    width: 100%;
    gap: 4px;
  }
  .video-task-metric {
    min-height: 20px;
    padding: 0 6px;
    font-size: 10px;
  }
  .video-task-row {
    grid-template-columns: 40px minmax(0, 1fr);
    gap: 6px;
    padding: 5px 6px;
  }
  .video-task-preview {
    width: 40px;
  }
  .video-task-name { font-size: 11px; }
  .video-task-action { display: none; }
  .video-main-scroll { padding: 12px; }
  .video-main-scroll .textarea { font-size: 16px; }
  .video-inspector-prompt-head { flex-wrap: wrap; align-items: flex-start; }
  .frame-thumbs { flex-wrap: wrap; }
  .frame-thumb { width: calc(50% - 4px); }
  .asset-foot { flex-wrap: nowrap; }
  .asset-foot .btn { flex: 1 1 0; justify-content: center; min-width: 0; }
  .asset-del-btn,
  .merge-card-play { opacity: 1; }
  .exp-play { opacity: 1; transform: translate(-50%, -50%) scale(1); }
  .image-viewer-dialog,
  .asset-detail-dialog,
  .merge-viewer-dialog { width: calc(100vw - 16px); }

  /* ===== H5 整体美化补强 ===== */
  .studio {
    background:
      radial-gradient(120% 55% at 50% -8%, color-mix(in srgb, var(--accent-bg) 48%, transparent), transparent 56%),
      var(--surface-base);
  }
  .studio-topbar {
    gap: 8px 10px;
    padding: 8px 10px;
    border-radius: 16px;
    box-shadow: var(--shadow-card), 0 1px 0 rgba(255, 255, 255, 0.35) inset;
  }
  .studio-brand-mark {
    width: 30px;
    height: 30px;
    border-radius: 10px;
  }
  .studio-episode-chip {
    flex-shrink: 0;
    font-size: 10px;
    padding: 2px 7px;
  }
  .studio-model-picks {
    gap: 6px;
    padding-top: 2px;
  }
  .studio-model-picks :deep(.model-select-trigger) {
    border-radius: 10px;
    background: var(--surface-muted, var(--bg-2));
  }
  .main {
    border-radius: 16px;
    overflow: hidden;
  }
  .content-panel {
    border-radius: 16px;
  }
  .step-toolbar,
  .prod-toolbar {
    padding: 10px 12px;
    gap: 8px;
    background: color-mix(in srgb, var(--surface-raised) 92%, var(--surface-muted, #ede6d6));
  }
  .step-num {
    width: 24px;
    height: 24px;
    border-radius: 8px;
  }
  .step-name { font-size: 13px; }
  .toolbar-right {
    gap: 6px;
    padding-bottom: 2px;
    scrollbar-width: none;
  }
  .toolbar-right::-webkit-scrollbar { display: none; }
  .toolbar-right .btn {
    min-height: 32px;
    border-radius: 999px;
    padding: 0 12px;
  }
  .step-next-bar {
    margin: 8px 10px 10px;
    border-radius: 14px;
    border: 1px solid var(--border);
    background: color-mix(in srgb, var(--accent-bg) 42%, var(--surface-raised));
    box-shadow: 0 1px 0 rgba(20, 17, 12, 0.04);
  }
  .step-next-hint { font-size: 12px; }
  .step-next-bar .btn {
    min-height: 40px;
    border-radius: 12px;
  }
  .fill-textarea {
    padding: 16px 14px;
    line-height: 1.75;
  }
  .prod-content {
    padding: 10px;
    gap: 12px;
    background:
      linear-gradient(180deg, color-mix(in srgb, var(--surface-muted, #ede6d6) 35%, transparent), transparent 40px),
      transparent;
  }
  .asset-section-title {
    margin-top: 2px;
    font-size: 13px;
  }
  .asset-section-bar {
    padding: 10px;
    border-radius: 14px;
    border: 1px solid var(--border);
    background: var(--surface-raised);
  }
  .asset-bar-actions {
    gap: 6px;
  }
  .asset-bar-actions .btn {
    border-radius: 12px;
    background: var(--surface-muted, var(--bg-2));
  }
  .asset-grid,
  .character-asset-grid,
  .prod-grid {
    gap: 8px;
  }
  .asset-card,
  .character-asset-card {
    border-radius: 14px;
    box-shadow: 0 1px 0 rgba(20, 17, 12, 0.03);
  }
  .character-asset-main { padding: 8px; gap: 6px; }
  .character-name { font-size: 12.5px; }
  .character-visual-summary {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    font-size: 10.5px;
    line-height: 1.35;
  }
  .character-asset-actions .btn {
    min-height: 30px;
    font-size: 11px;
    border-radius: 999px;
    padding: 0 8px;
  }
  .asset-cover-badge {
    font-size: 9.5px;
    padding: 2px 6px;
    border-radius: 999px;
  }
  .asset-body { padding: 8px 10px; gap: 4px; }
  .asset-name { font-size: 12.5px; }
  .asset-meta { font-size: 10.5px; }
  .asset-foot {
    padding: 6px 8px;
    gap: 6px;
  }
  .asset-foot .btn {
    min-height: 30px;
    border-radius: 999px;
    font-size: 11px;
  }
  .video-task-workbench {
    border-radius: 14px;
    overflow: hidden;
  }
  .video-task-list {
    background: color-mix(in srgb, var(--surface-muted, #ede6d6) 40%, var(--surface-raised));
  }
  .video-task-head {
    background: var(--surface-raised);
  }
  .video-task-row {
    border-radius: 0;
  }
  .video-task-row.active {
    box-shadow: inset 3px 0 0 var(--accent);
  }
  .video-inspector-footer {
    border-radius: 12px 12px 0 0;
    background: color-mix(in srgb, var(--surface-raised) 94%, var(--surface-muted, #ede6d6));
  }
  .video-inspector-action {
    min-height: 40px;
    border-radius: 12px;
  }
  .sidebar.is-float {
    border-radius: 18px;
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
  }
  .sidebar.is-float .pipe-item.active {
    background: color-mix(in srgb, var(--accent-bg) 70%, var(--surface-raised));
    border-radius: 10px;
  }
  .locked-config-banner,
  .step-empty {
    border-radius: 14px;
  }
  .dialog,
  .asset-detail-dialog,
  .image-viewer-dialog,
  .merge-viewer-dialog {
    border-radius: 18px;
  }
}
</style>
