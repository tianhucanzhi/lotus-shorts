<template>
  <div class="settings-page">
    <div class="settings-layout">
      <aside class="settings-nav">
        <div class="nav-group">
          <div class="nav-group-label">{{ t('settings.groupBase') }}</div>
          <button v-for="nt in baseTabs" :key="nt.id" :class="['nav-item', { active: tab === nt.id }]" @click="tab = nt.id">
            <component :is="nt.icon" :size="14" />
            {{ nt.label }}
          </button>
        </div>
      </aside>

      <div class="settings-content">

        <!-- ===== 通用（内容语言） ===== -->
        <div v-if="tab === 'general'" class="settings-scroll">
          <div class="settings-head">
            <h2 class="settings-title">{{ t('settings.general.title') }}</h2>
            <p class="settings-desc">{{ t('settings.general.desc') }}</p>
          </div>
          <section class="card svc-group">
            <div class="svc-group-head">
              <div class="svc-group-heading">
                <span class="svc-group-title">{{ t('settings.general.contentLanguage') }}</span>
                <div class="svc-group-sub">{{ t('settings.general.contentLanguageSub') }}</div>
              </div>
            </div>
            <div class="config-row">
              <div class="provider-badge" style="background:var(--accent-bg);color:var(--accent)"><Languages :size="15" /></div>
              <div class="config-main">
                <div class="config-line"><span class="config-name">{{ t('settings.general.languageLabel') }}</span></div>
                <div class="config-sub">{{ t('settings.general.languageNote') }}</div>
              </div>
              <div class="lang-picker">
                <button
                  v-for="l in contentLangOptions"
                  :key="l.value"
                  type="button"
                  :class="['lang-option', { on: contentLanguage === l.value }]"
                  @click="setContentLanguage(l.value)"
                >{{ l.label }}</button>
              </div>
            </div>
            <p class="config-empty">{{ t('settings.general.languageHint') }}</p>
          </section>

          <!-- AI 改写屏蔽词（按用户） -->
          <section class="card svc-group">
            <div class="svc-group-head">
              <div class="svc-group-heading">
                <span class="svc-group-title">{{ t('settings.general.bannedTitle') }}</span>
                <div class="svc-group-sub">{{ t('settings.general.bannedSub') }}</div>
              </div>
            </div>
            <div class="banned-body">
              <textarea
                v-model="bannedText"
                class="textarea mono banned-input"
                rows="8"
                :placeholder="t('settings.general.bannedPlaceholder')"
              />
              <div class="banned-foot">
                <span class="banned-hint">{{ t('settings.general.bannedHint', { n: parsedBannedWords.length }) }}</span>
                <button class="btn btn-primary btn-sm" :disabled="bannedSaving || !bannedDirty" @click="saveBannedWords">
                  <Loader2 v-if="bannedSaving" :size="13" class="animate-spin" />
                  {{ t('common.save') }}
                </button>
              </div>
            </div>
          </section>

          <!-- 外观主题 -->
          <section class="card svc-group">
            <div class="svc-group-head">
              <div class="svc-group-heading">
                <span class="svc-group-title">{{ t('settings.general.appearance') }}</span>
                <div class="svc-group-sub">{{ t('settings.general.appearanceSub') }}</div>
              </div>
            </div>
            <div class="config-row">
              <div class="provider-badge" style="background:var(--accent-bg);color:var(--accent)"><SunMoon :size="15" /></div>
              <div class="config-main">
                <div class="config-line"><span class="config-name">{{ t('settings.general.appearanceLabel') }}</span></div>
                <div class="config-sub">{{ t('settings.general.appearanceNote') }}</div>
              </div>
              <div class="lang-picker">
                <button
                  v-for="o in themeOptions"
                  :key="o.value"
                  type="button"
                  :class="['lang-option', { on: themeMode === o.value }]"
                  @click="setThemeMode(o.value)"
                >{{ o.label }}</button>
              </div>
            </div>
          </section>
        </div>

        <!-- ===== AI 服务配置 ===== -->
        <div v-if="tab === 'ai'" class="settings-scroll">
          <div class="settings-head">
            <h2 class="settings-title">{{ t('settings.ai.title') }}</h2>
            <p class="settings-desc">{{ t('settings.ai.desc') }}</p>
          </div>
          <section class="card quick-card">
            <div class="quick-card-head">
              <div class="setup-title">{{ t('settings.ai.quickTitle') }}</div>
              <span class="tag tag-accent">{{ t('settings.ai.recommended') }}</span>
            </div>
            <p class="setup-desc">{{ t('settings.ai.quickDesc') }}</p>

            <div class="lotus-mode-tabs">
              <button type="button" class="lotus-mode-tab" :class="{ on: lotusKeyMode === 'new' }" @click="lotusKeyMode = 'new'">
                {{ t('settings.ai.noAccountTab') }}
              </button>
              <button type="button" class="lotus-mode-tab" :class="{ on: lotusKeyMode === 'existing' }" @click="lotusKeyMode = 'existing'">
                {{ t('settings.ai.hasAccountTab') }}
              </button>
            </div>

            <template v-if="lotusKeyMode === 'existing' && !lotusProvisioned">
              <p class="setup-desc lotus-mode-hint">
                {{ t('settings.ai.existingKeyOnlyHint') }}
                <button type="button" class="lotus-site-link" :disabled="lotusConsoleOpening" @click="openRealApiConsole()">
                  {{ lotusConsoleOpening ? t('settings.ai.openingConsole') : t('settings.ai.getKey') }}
                  <ExternalLink :size="12" :stroke-width="1.8" />
                </button>
              </p>
              <div class="lotus-quick-row">
                <div class="lotus-key-wrap">
                  <input v-model="lotusApiKey" class="input" :type="lotusApiKeyVisible ? 'text' : 'password'" placeholder="Real-API Key" />
                  <button type="button" class="lotus-key-toggle" :title="lotusApiKeyVisible ? '隐藏' : '查看'" @click="lotusApiKeyVisible = !lotusApiKeyVisible">
                    <EyeOff v-if="lotusApiKeyVisible" :size="15" :stroke-width="1.8" />
                    <Eye v-else :size="15" :stroke-width="1.8" />
                  </button>
                </div>
                <button class="btn btn-primary" :disabled="lotusSaving" @click="applyLotusQuickConfig">
                  <Loader2 v-if="lotusSaving" :size="13" class="animate-spin" />
                  <Sparkles v-else :size="13" />
                  {{ t('settings.ai.applyQuick') }}
                </button>
              </div>
            </template>

            <template v-else-if="lotusKeyMode === 'new' && !lotusProvisioned">
              <p class="setup-desc lotus-mode-hint">{{ t('settings.ai.autoRegisterHint') }}</p>
              <label v-if="!auth.isSaas.value" class="lotus-username-field">
                <span>{{ t('settings.ai.autoRegisterUsername') }}</span>
                <input v-model.trim="lotusRegisterUsername" class="input" maxlength="32" :placeholder="t('settings.ai.autoRegisterUsernameHint')" />
              </label>
              <div class="lotus-quick-row lotus-quick-row-new">
                <button class="btn btn-primary" :disabled="lotusRegistering" @click="autoRegisterRealApi">
                  <Loader2 v-if="lotusRegistering" :size="13" class="animate-spin" />
                  <Sparkles v-else :size="13" />
                  {{ lotusRegistering ? t('settings.ai.autoRegistering') : t('settings.ai.autoRegisterBtn') }}
                </button>
              </div>
            </template>

            <!-- 账号/余额：仅开户信息落库后可查；与「只填 Key」无关，两种 Tab 下都显示 -->
            <div v-if="lotusProvisioned" class="lotus-account-card">
              <div class="lotus-account-title">{{ t('settings.ai.accountCreatedTitle') }}</div>
              <div class="lotus-account-row">
                <span class="lotus-account-label">{{ t('settings.ai.accountUsername') }}</span>
                <code class="mono">{{ lotusProvisioned.username }}</code>
              </div>
              <div class="lotus-account-row">
                <span class="lotus-account-label">{{ t('settings.ai.accountPassword') }}</span>
                <code class="mono">{{ lotusProvisioned.password || '—' }}</code>
              </div>
              <div class="lotus-account-row">
                <span class="lotus-account-label">{{ t('settings.ai.accountBalance') }}</span>
                <code class="mono">
                  <template v-if="lotusBalanceLoading">{{ t('settings.ai.accountBalanceLoading') }}</template>
                  <template v-else-if="lotusProvisioned.balance_usd != null">${{ Number(lotusProvisioned.balance_usd).toFixed(4) }}</template>
                  <template v-else>—</template>
                </code>
                <button type="button" class="btn btn-ghost btn-sm" :disabled="lotusBalanceLoading" @click="refreshRealApiBalance">
                  {{ t('settings.ai.refreshBalance') }}
                </button>
                <button type="button" class="btn btn-primary btn-sm" :disabled="lotusConsoleOpening" @click="openRealApiConsole('/console/recharge')">
                  {{ lotusConsoleOpening ? t('settings.ai.openingConsole') : t('settings.ai.goRecharge') }}
                </button>
              </div>
              <p class="lotus-account-warn">{{ lotusProvisioned.password ? t('settings.ai.accountPasswordHint') : t('settings.ai.accountPasswordUnknownHint') }}</p>
              <p class="lotus-account-filled" v-html="t('settings.ai.accountKeyFilled')"></p>
              <div class="lotus-account-actions">
                <button type="button" class="btn btn-ghost btn-sm" @click="copyProvisionedAccount">{{ t('settings.ai.copyAccount') }}</button>
                <button type="button" class="lotus-site-link" :disabled="lotusConsoleOpening" @click="openRealApiConsole()">
                  {{ lotusConsoleOpening ? t('settings.ai.openingConsole') : t('settings.ai.getKey') }}
                  <ExternalLink :size="12" :stroke-width="1.8" />
                </button>
              </div>
              <div class="lotus-quick-row" style="margin-top: 12px">
                <div class="lotus-key-wrap">
                  <input v-model="lotusApiKey" class="input" :type="lotusApiKeyVisible ? 'text' : 'password'" placeholder="Real-API Key" />
                  <button type="button" class="lotus-key-toggle" :title="lotusApiKeyVisible ? '隐藏' : '查看'" @click="lotusApiKeyVisible = !lotusApiKeyVisible">
                    <EyeOff v-if="lotusApiKeyVisible" :size="15" :stroke-width="1.8" />
                    <Eye v-else :size="15" :stroke-width="1.8" />
                  </button>
                </div>
                <button class="btn btn-primary" :disabled="lotusSaving" @click="applyLotusQuickConfig">
                  <Loader2 v-if="lotusSaving" :size="13" class="animate-spin" />
                  <Sparkles v-else :size="13" />
                  {{ t('settings.ai.applyQuick') }}
                </button>
              </div>
            </div>

            <div class="lotus-quick-models">
              <div v-for="q in lotusQuickConfigs" :key="q.name" class="hqm-row">
                <span class="hqm-label">{{ serviceMeta[q.service_type].label }}</span>
                <span class="hqm-provider">
                  <img v-if="providerIconUrl(q.provider)" :src="providerIconUrl(q.provider)" class="hqm-provider-icon" alt="" />
                  {{ q.provider }}
                </span>
                <span class="hqm-models mono">
                  <span v-for="(m, i) in q.model" :key="m" :class="['hqm-model', { 'is-default': i === 0 }]">
                    {{ m }}<em v-if="i === 0">{{ t('common.default') }}</em>
                  </span>
                </span>
              </div>
            </div>
          </section>
          <section class="card setup-panel">
            <div class="setup-panel-head compact">
              <div>
                <div class="setup-title">{{ t('settings.ai.manualTitle') }}</div>
                <div class="setup-desc">{{ t('settings.ai.manualDesc') }}</div>
              </div>
            </div>
            <div class="template-row">
              <button
                v-for="st in serviceTypes"
                :key="st.type"
                class="template-type-chip"
                @click="startAddCfg(st.type)"
              >
                {{ st.label }}
              </button>
            </div>
          </section>
          <div class="sections">
            <section v-for="st in serviceTypes" :key="st.type" class="card svc-group">
              <div class="svc-group-head">
                <div class="svc-group-heading">
                  <span class="svc-group-title">{{ st.label }}</span>
                  <div class="svc-group-sub">{{ serviceMeta[st.type].desc }}</div>
                </div>
                <span v-if="countActive(st.type)" class="tag tag-accent">{{ t('settings.ai.activeCount', { n: countActive(st.type) }) }}</span>
                <button class="btn btn-ghost btn-sm ml-auto" @click="startAddCfg(st.type)"><Plus :size="13" /> {{ t('common.add') }}</button>
              </div>
              <div v-for="c in byType(st.type)" :key="c.id" class="config-row">
                <div class="provider-badge" :class="{ 'has-icon': !!providerIconUrl(c.provider) }" :data-provider="c.provider">
                  <img v-if="providerIconUrl(c.provider)" class="provider-badge-icon" :src="providerIconUrl(c.provider)" alt="" />
                  <template v-else>{{ c.provider.slice(0, 1).toUpperCase() }}</template>
                </div>
                <div class="config-main">
                  <div class="config-line">
                    <span class="config-name">{{ c.name || `${c.provider}-${c.service_type}` }}</span>
                    <span :class="['tag', c.api_key ? 'tag-success' : 'tag-error']">{{ c.api_key ? t('settings.ai.hasKey') : t('settings.ai.noKey') }}</span>
                    <span v-if="!c.is_active" class="tag">{{ t('settings.common.disabled') }}</span>
                  </div>
                  <div class="config-models">
                    <button
                      v-for="m in c.model" :key="m" type="button"
                      :class="['cfg-model-chip mono', { 'is-default': isDefaultModel(st.type, c, m) }]"
                      :title="isDefaultModel(st.type, c, m) ? t('settings.ai.currentDefault') : t('settings.ai.setDefault')"
                      @click="setDefaultModel(st.type, c, m)"
                    >
                      <Star v-if="isDefaultModel(st.type, c, m)" :size="9" class="cfg-model-star" />
                      {{ m }}
                    </button>
                  </div>
                  <div class="config-sub mono truncate">{{ c.base_url || t('settings.ai.noBaseUrl') }}</div>
                </div>
                <div class="config-actions">
                  <button v-if="st.type === 'text'" class="btn btn-ghost btn-sm" @click="testExistingCfg(c)">{{ t('settings.ai.test') }}</button>
                  <label class="config-switch">
                    <input type="checkbox" class="sr-only" :checked="c.is_active" @change="toggleCfg(c)">
                    <span class="switch" :class="{ on: c.is_active }"></span>
                  </label>
                  <button class="btn btn-ghost btn-icon btn-sm" @click="startEditCfg(c)"><Pencil :size="13" /></button>
                  <button class="btn btn-danger btn-icon btn-sm" @click="delCfg(c.id)"><Trash2 :size="13" /></button>
                </div>
              </div>
              <p v-if="!byType(st.type).length" class="config-empty">{{ t('settings.common.empty') }}</p>
            </section>
          </div>
        </div>

        <!-- ===== 风格预设 ===== -->
        <div v-else-if="tab === 'styles'" class="settings-scroll">
          <div class="settings-head">
            <h2 class="settings-title">{{ t('settings.styles.title') }}</h2>
            <p class="settings-desc">{{ t('settings.styles.desc') }}</p>
          </div>
          <section class="card svc-group">
            <div class="svc-group-head">
              <div class="svc-group-heading">
                <span class="svc-group-title">{{ t('settings.styles.allTitle') }}</span>
                <div class="svc-group-sub">{{ t('settings.styles.count', { active: stylePresets.filter(p => p.is_active).length, total: stylePresets.length }) }}</div>
              </div>
              <button class="btn btn-ghost btn-sm ml-auto" @click="startAddStyle"><Plus :size="13" /> {{ t('common.add') }}</button>
            </div>
            <div v-for="p in stylePresets" :key="p.id" class="config-row">
              <div class="provider-badge style-badge"><Palette :size="15" /></div>
              <div class="config-main">
                <div class="config-line">
                  <span class="config-name">{{ p.name }}</span>
                  <span class="tag mono">{{ p.value }}</span>
                  <span v-if="!p.is_active" class="tag">{{ t('settings.common.disabled') }}</span>
                </div>
                <div class="config-sub mono truncate">{{ p.prompt }}</div>
                <div v-if="p.description" class="config-sub truncate">{{ p.description }}</div>
              </div>
              <div class="config-actions">
                <label class="config-switch">
                  <input type="checkbox" class="sr-only" :checked="p.is_active" @change="toggleStyle(p)">
                  <span class="switch" :class="{ on: p.is_active }"></span>
                </label>
                <button class="btn btn-ghost btn-icon btn-sm" @click="startEditStyle(p)"><Pencil :size="13" /></button>
                <button class="btn btn-danger btn-icon btn-sm" @click="styleToDelete = p"><Trash2 :size="13" /></button>
              </div>
            </div>
            <p v-if="!stylePresets.length" class="config-empty">{{ t('settings.styles.empty') }}</p>
          </section>
        </div>

        <!-- ===== 存储位置 ===== -->
        <div v-else-if="tab === 'storage'" class="settings-scroll">
          <div class="settings-head">
            <h2 class="settings-title">{{ t('settings.storage.title') }}</h2>
            <p class="settings-desc">{{ t('settings.storage.desc') }}</p>
          </div>
          <section class="card svc-group">
            <div class="svc-group-head">
              <div class="svc-group-heading">
                <span class="svc-group-title">{{ t('settings.storage.currentDir') }}</span>
                <div v-if="storageInfo?.computedAt" class="svc-group-sub">{{ t('settings.storage.computedAt', { time: new Date(storageInfo.computedAt).toLocaleString() }) }}</div>
              </div>
              <button v-if="isDesktopMode" class="btn btn-primary btn-sm ml-auto" :disabled="migrating" @click="pickTarget">
                <HardDrive :size="13" /> {{ t('settings.storage.changeLocation') }}
              </button>
            </div>
            <div class="config-row">
              <div class="provider-badge style-badge"><HardDrive :size="15" /></div>
              <div class="config-main">
                <div class="config-line"><span class="config-name">{{ t('settings.storage.dataDir') }}</span><span class="tag mono">{{ storageInfo?.mode === 'desktop' ? t('settings.storage.desktopMode') : t('settings.storage.serverMode') }}</span></div>
                <div class="config-sub mono truncate">{{ storageInfo?.dataDir || t('common.loading') }}</div>
                <div class="config-sub mono truncate">{{ storageInfo?.sqlitePath || '' }}</div>
              </div>
            </div>
            <div v-if="storageInfo?.usage" class="config-row">
              <div class="provider-badge style-badge"><Database :size="15" /></div>
              <div class="config-main">
                <div class="config-line">
                  <span class="config-name">{{ t('settings.storage.totalUsage', { size: formatBytes(storageInfo.usage.total) }) }}</span>
                  <span v-if="storageInfo.usageStale" class="tag">{{ t('settings.storage.counting') }}</span>
                </div>
                <div class="storage-breakdown">
                  <span class="tag mono">{{ t('settings.storage.breakdown.db') }} {{ formatBytes(storageInfo.usage.db) }}</span>
                  <span class="tag mono">{{ t('settings.storage.breakdown.images') }} {{ formatBytes(storageInfo.usage.images) }}</span>
                  <span class="tag mono">{{ t('settings.storage.breakdown.videos') }} {{ formatBytes(storageInfo.usage.videos) }}</span>
                  <span class="tag mono">{{ t('settings.storage.breakdown.merged') }} {{ formatBytes(storageInfo.usage.merged) }}</span>
                  <span class="tag mono">{{ t('settings.storage.breakdown.uploads') }} {{ formatBytes(storageInfo.usage.uploads) }}</span>
                  <span v-if="storageInfo.usage.temp" class="tag mono">{{ t('settings.storage.breakdown.temp') }} {{ formatBytes(storageInfo.usage.temp) }}</span>
                  <span v-if="storageInfo.usage.other" class="tag mono">{{ t('settings.storage.breakdown.other') }} {{ formatBytes(storageInfo.usage.other) }}</span>
                </div>
                <div v-if="storageInfo.freeBytes != null" class="config-sub">{{ t('settings.storage.diskFree', { size: formatBytes(storageInfo.freeBytes) }) }}</div>
              </div>
            </div>
            <p class="config-empty">{{ t('settings.storage.note') }}</p>
            <p v-if="!isDesktopMode" class="config-empty">{{ t('settings.storage.serverNote') }}</p>
          </section>
        </div>

        <!-- ===== 关于与授权（激活码、剩余时间、客服微信升级永久版） ===== -->
        <div v-else-if="tab === 'about'" class="settings-scroll">
          <SettingsAboutLicense />
        </div>

        <!-- ===== 本地 ComfyUI 工作流（文生图 / 参考生视频） ===== -->
        <div v-else-if="tab === 'comfyui'" class="skills-layout comfyui-layout">
          <aside class="skills-agent-list">
            <div class="skills-agent-title">{{ t('settings.comfyui.kindList') }}</div>
            <button
              v-for="k in comfyuiKinds"
              :key="k.kind"
              type="button"
              :class="['skills-agent-item', { active: comfyuiKind === k.kind }]"
              @click="selectComfyuiKind(k.kind)"
            >
              <span class="agent-type-badge comfyui-kind-badge">
                <ImageIcon v-if="k.kind === 't2i' || k.kind === 't2i_qwen21' || k.kind === 't2i_minimax'" :size="14" />
                <Images v-else-if="k.kind === 'i2i'" :size="14" />
                <Clapperboard v-else :size="14" />
              </span>
              <span class="skills-agent-label">{{ t(`settings.comfyui.kinds.${k.kind}.label`) }}</span>
            </button>
          </aside>

          <div class="settings-scroll skills-main">
            <div class="settings-head skills-head">
              <div class="provider-badge skills-head-badge" data-provider="comfyui">
                <ImageIcon v-if="comfyuiKind === 't2i' || comfyuiKind === 't2i_qwen21' || comfyuiKind === 't2i_minimax'" :size="16" />
                <Images v-else-if="comfyuiKind === 'i2i'" :size="16" />
                <Clapperboard v-else :size="16" />
              </div>
              <div class="skills-head-copy">
                <h2 class="settings-title">{{ t(`settings.comfyui.kinds.${comfyuiKind}.label`) }}</h2>
                <p class="settings-desc comfyui-head-desc">{{ t(`settings.comfyui.kinds.${comfyuiKind}.desc`) }}</p>
              </div>
            </div>

            <section class="card comfyui-panel">
              <div class="comfyui-meta">
                <div class="comfyui-meta-main">
                  <div class="comfyui-meta-line">
                    <span class="comfyui-meta-title">{{ t('settings.comfyui.fileTitle') }}</span>
                    <span v-if="comfyuiIsDefault" class="tag">{{ t('common.default') }}</span>
                    <span v-else class="tag tag-success">{{ t('settings.common.custom') }}</span>
                  </div>
                  <div class="comfyui-meta-path mono" :title="comfyuiAbsolutePath">{{ comfyuiAbsolutePath || comfyuiRelPath }}</div>
                </div>
                <label class="btn btn-ghost btn-sm comfyui-import">
                  <Upload :size="13" />
                  <input type="file" accept="application/json,.json" class="sr-only" @change="onComfyuiFilePick" />
                  {{ t('settings.comfyui.importFile') }}
                </label>
              </div>

              <div class="comfyui-section">
                <div class="comfyui-section-label">{{ t('settings.comfyui.nodesTitle') }}</div>
                <div v-if="comfyuiNodes && comfyuiKind === 't2i'" class="comfyui-node-grid">
                  <div class="comfyui-node-card">
                    <span class="comfyui-node-key">positive</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.positive }}</span>
                  </div>
                  <div v-if="comfyuiNodes.negative" class="comfyui-node-card">
                    <span class="comfyui-node-key">negative</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.negative }}</span>
                  </div>
                  <div class="comfyui-node-card">
                    <span class="comfyui-node-key">sampler</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.sampler }}</span>
                  </div>
                  <div class="comfyui-node-card">
                    <span class="comfyui-node-key">latent</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.latent }}</span>
                  </div>
                </div>
                <div v-else-if="comfyuiNodes && comfyuiKind === 't2i_qwen21'" class="comfyui-node-grid">
                  <div class="comfyui-node-card">
                    <span class="comfyui-node-key">encode</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.encode }}</span>
                  </div>
                  <div class="comfyui-node-card">
                    <span class="comfyui-node-key">prompt</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.prompt }}</span>
                  </div>
                  <div class="comfyui-node-card">
                    <span class="comfyui-node-key">sampler</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.sampler }}</span>
                  </div>
                  <div v-if="comfyuiNodes.resolution" class="comfyui-node-card">
                    <span class="comfyui-node-key">resolution</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.resolution }}</span>
                  </div>
                </div>
                <div v-else-if="comfyuiNodes && comfyuiKind === 't2i_minimax'" class="comfyui-node-grid">
                  <div class="comfyui-node-card">
                    <span class="comfyui-node-key">conditioning</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.conditioning }}</span>
                  </div>
                  <div class="comfyui-node-card">
                    <span class="comfyui-node-key">prompt</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.prompt }}</span>
                  </div>
                  <div class="comfyui-node-card">
                    <span class="comfyui-node-key">sampler</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.sampler }}</span>
                  </div>
                  <div v-if="comfyuiNodes.resolution" class="comfyui-node-card">
                    <span class="comfyui-node-key">resolution</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.resolution }}</span>
                  </div>
                </div>
                <div v-else-if="comfyuiNodes && comfyuiKind === 'i2i'" class="comfyui-node-grid">
                  <div class="comfyui-node-card">
                    <span class="comfyui-node-key">loadImage</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.loadImage }}</span>
                  </div>
                  <div class="comfyui-node-card">
                    <span class="comfyui-node-key">positive</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.positive }}</span>
                  </div>
                  <div v-if="comfyuiNodes.negative" class="comfyui-node-card">
                    <span class="comfyui-node-key">negative</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.negative }}</span>
                  </div>
                  <div class="comfyui-node-card">
                    <span class="comfyui-node-key">sampler</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.sampler }}</span>
                  </div>
                </div>
                <div v-else-if="comfyuiNodes && (comfyuiKind === 'i2v' || comfyuiKind === 'i2v_cloud')" class="comfyui-node-grid">
                  <div v-if="comfyuiNodes.mode" class="comfyui-node-card">
                    <span class="comfyui-node-key">mode</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.mode }}</span>
                  </div>
                  <div class="comfyui-node-card">
                    <span class="comfyui-node-key">videoNode</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.videoNode || comfyuiNodes.imageToVideo }}</span>
                  </div>
                  <div class="comfyui-node-card">
                    <span class="comfyui-node-key">loadImages</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.loadImages || comfyuiNodes.loadImage }}</span>
                  </div>
                  <div v-if="comfyuiNodes.prompt" class="comfyui-node-card">
                    <span class="comfyui-node-key">prompt</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.prompt }}</span>
                  </div>
                  <div v-if="comfyuiNodes.duration" class="comfyui-node-card">
                    <span class="comfyui-node-key">duration</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.duration }}</span>
                  </div>
                  <div v-if="comfyuiNodes.seed" class="comfyui-node-card">
                    <span class="comfyui-node-key">seed</span>
                    <span class="comfyui-node-val mono">{{ comfyuiNodes.seed }}</span>
                  </div>
                </div>
                <div v-else-if="comfyuiParseError" class="comfyui-alert">{{ comfyuiParseError }}</div>
                <div v-else class="comfyui-alert is-muted">{{ t('settings.comfyui.nodesEmpty') }}</div>
              </div>

              <div class="comfyui-section comfyui-editor">
                <div class="comfyui-section-label">{{ t('settings.comfyui.jsonLabel') }}</div>
                <textarea
                  v-model="comfyuiContent"
                  class="textarea comfyui-json mono"
                  rows="16"
                  spellcheck="false"
                  :placeholder="t('settings.comfyui.jsonPlaceholder')"
                />
              </div>

              <div class="comfyui-foot">
                <div class="comfyui-foot-left">
                  <button class="btn btn-ghost btn-sm" :disabled="comfyuiBusy" @click="validateComfyuiWorkflow">{{ t('settings.comfyui.validate') }}</button>
                  <button class="btn btn-ghost btn-sm" :disabled="comfyuiBusy || comfyuiIsDefault" @click="resetComfyuiWorkflow">{{ t('settings.comfyui.reset') }}</button>
                  <span v-if="comfyuiSavedFlash" class="tag tag-success">
                    <Check :size="10" /> {{ t('common.saved') }}
                  </span>
                </div>
                <button class="btn btn-primary btn-sm" :disabled="comfyuiBusy" @click="saveComfyuiWorkflow">
                  <Loader2 v-if="comfyuiBusy" :size="12" class="animate-spin" />
                  {{ t('common.save') }}
                </button>
              </div>
              <p class="comfyui-hint">{{ t(`settings.comfyui.kinds.${comfyuiKind}.hint`) }}</p>
            </section>
          </div>
        </div>

        <!-- ===== Agent 配置（左侧 tab 切换，Prompt 与 Skills 整合在同一 Agent 下） ===== -->
        <div v-else-if="tab === 'agents'" class="skills-layout">
          <!-- Agent 左侧 tab 列表 -->
          <aside class="skills-agent-list">
            <div class="skills-agent-title">{{ t('settings.skills.agentList') }}</div>
            <button
              v-for="a in agentDefs"
              :key="a.type"
              :class="['skills-agent-item', { active: selectedAgent === a.type }]"
              @click="selectAgent(a.type)"
            >
              <span class="agent-type-badge">{{ a.icon }}</span>
              <span class="skills-agent-label">{{ a.label }}</span>
              <span v-if="agentSkillCount(a.type) > 0" class="skill-count-badge">{{ agentSkillCount(a.type) }}</span>
            </button>
          </aside>

          <!-- 右侧主区域 -->
          <div class="settings-scroll skills-main">
            <div class="settings-head skills-head">
              <span class="agent-type-badge skills-head-badge">{{ selectedAgentIcon }}</span>
              <div class="skills-head-copy">
                <h2 class="settings-title">{{ selectedAgentLabel }}</h2>
                <div class="dim" style="font-size:12px;margin-top:2px;display:flex;align-items:center;gap:6px">
                  {{ selectedAgentType }}
                  <span v-if="getAgentCfg(selectedAgent) && !getAgentCfg(selectedAgent).is_default" class="tag tag-success">{{ t('settings.common.custom') }}</span>
                  <span v-else class="tag">{{ t('common.default') }}</span>
                </div>
              </div>
              <button v-if="agentPane === 'skills'" class="btn btn-primary btn-sm ml-auto" @click="startAddSkill">
                <Plus :size="13" /> {{ t('settings.skills.add') }}
              </button>
            </div>

            <!-- Prompt 面板（子 tab 作为卡片头，与卡片同宽对齐） -->
            <div v-if="agentPane === 'prompt'" class="card agent-card">
              <div class="agent-pane-tabs">
                <div class="agent-pane-tabs-nav">
                  <button :class="['agent-pane-tab', { active: agentPane === 'prompt' }]" @click="agentPane = 'prompt'">System Prompt</button>
                  <button :class="['agent-pane-tab', { active: agentPane === 'skills' }]" @click="agentPane = 'skills'">
                    Skills<template v-if="agentSkillCount(selectedAgent) > 0"> ({{ agentSkillCount(selectedAgent) }})</template>
                  </button>
                </div>
                <span class="agent-lang-follow dim">
                  {{ t('settings.agents.followContentLang', { lang: contentLangLabel }) }}
                </span>
              </div>
              <div class="agent-card-body">
                <label class="field">
                  <span class="field-label">System Prompt <span class="dim">({{ t('settings.agents.promptHint', { file: promptFileName }) }})</span>
                    <span v-if="agentPromptFallback" class="tag agent-fallback-tag">{{ t('settings.agents.langFallback') }}</span>
                  </span>
                  <textarea v-model="agentForm.system_prompt" class="textarea agent-prompt-input" rows="16" :placeholder="t('settings.agents.promptPlaceholder')" />
                </label>
                <div class="agent-card-foot">
                  <button class="btn btn-ghost btn-sm" @click="resetAgentPrompt(selectedAgent)">{{ t('settings.agents.reset') }}</button>
                  <span v-if="agentSaved === selectedAgent" class="tag tag-success" style="margin-left:8px">
                    <Check :size="10" /> {{ t('common.saved') }}
                  </span>
                  <button class="btn btn-primary btn-sm ml-auto" :disabled="agentSaving" @click="saveAgentCfg(selectedAgent)">
                    <Loader2 v-if="agentSaving" :size="12" class="animate-spin" />
                    {{ t('common.save') }}
                  </button>
                </div>
              </div>
            </div>

            <!-- Skills 面板（子 tab 同为卡片头） -->
            <template v-else>
              <div class="agent-pane-tabs-wrap card">
                <div class="agent-pane-tabs">
                  <div class="agent-pane-tabs-nav">
                    <button :class="['agent-pane-tab', { active: agentPane === 'prompt' }]" @click="agentPane = 'prompt'">System Prompt</button>
                    <button :class="['agent-pane-tab', { active: agentPane === 'skills' }]" @click="agentPane = 'skills'">
                      Skills<template v-if="agentSkillCount(selectedAgent) > 0"> ({{ agentSkillCount(selectedAgent) }})</template>
                    </button>
                  </div>
                  <span class="agent-lang-follow dim">
                    {{ t('settings.agents.followContentLang', { lang: contentLangLabel }) }}
                  </span>
                </div>
              </div>
              <p class="settings-desc" style="margin-top:0">{{ t('settings.skills.desc') }}</p>

              <!-- 无 skill 提示 -->
              <div v-if="!currentSkills.length" class="card skills-empty">
                <div class="skills-empty-icon">
                  <FileText :size="24" />
                </div>
                <div class="skills-empty-title">{{ t('settings.skills.emptyTitle') }}</div>
                <div class="skills-empty-desc">{{ t('settings.skills.emptyDesc') }}</div>
              </div>

              <!-- Skill 列表 -->
              <div class="skill-list" v-else>
                <div v-for="s in currentSkills" :key="s.id" class="card skill-card">
                  <div class="skill-card-head" @click="toggleSkillEdit(s.id)">
                    <FileText :size="14" style="color:var(--accent);flex-shrink:0" />
                    <div style="flex:1;min-width:0">
                      <div style="font-weight:600;font-size:13px">{{ s.name }}</div>
                      <div class="dim" style="font-size:11px">{{ s.description }}</div>
                    </div>
                    <button class="btn btn-danger btn-icon btn-sm" style="margin-right:4px" @click.stop="skillToDelete = s.id">
                      <Trash2 :size="13" />
                    </button>
                    <ChevronDown :size="14" :style="{ transform: editingSkill === s.id ? 'rotate(180deg)' : '', transition: '0.2s' }" />
                  </div>
                  <div v-if="editingSkill === s.id" class="skill-card-body">
                    <textarea
                      v-model="skillContent"
                      class="textarea mono skill-content-input"
                      rows="20"
                      style="font-size:12px;line-height:1.6"
                      :placeholder="t('settings.skills.contentPlaceholder')"
                    />
                    <div class="skill-card-foot">
                      <span class="dim" style="font-size:11px">skills/{{ s.id }}/{{ skillFileName }}</span>
                      <span v-if="skillContentFallback" class="tag agent-fallback-tag">{{ t('settings.agents.langFallback') }}</span>
                      <span v-if="skillSaved === s.id" class="tag tag-success" style="margin-left:8px">
                        <Check :size="10" /> {{ t('common.saved') }}
                      </span>
                      <button class="btn btn-primary btn-sm ml-auto" :disabled="skillSaving" @click="saveSkill(s.id)">
                        <Loader2 v-if="skillSaving" :size="12" class="animate-spin" />
                        {{ t('common.save') }}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </template>
          </div>
        </div>
      </div>
    </div>

    <!-- AI Config Dialog -->
    <div v-if="cfgDialog" class="overlay">
      <form class="dialog config-dialog" @submit.prevent="saveCfg">
        <div class="dialog-head">
          <div>
            <div class="dialog-title">{{ cfgEditId ? t('settings.cfg.editTitle') : t('settings.cfg.addTitle', { type: serviceMeta[cfgForm.service_type].label }) }}</div>
            <div class="dialog-sub">{{ t('settings.cfg.sub') }}</div>
          </div>
          <span class="tag tag-accent">{{ serviceMeta[cfgForm.service_type].label }}</span>
          <button type="button" class="btn btn-ghost btn-icon dialog-close" :aria-label="t('common.close')" @click="cfgDialog = false">
            <X :size="14" />
          </button>
        </div>
        <div class="dialog-body config-dialog-body">
          <div class="preset-picker">
            <button
              v-for="preset in presetsByType(cfgForm.service_type)"
              :key="`${cfgForm.service_type}-${preset.provider}`"
              type="button"
              class="preset-pill"
              @click="applyProviderPreset(cfgForm.service_type, preset.provider)"
            >
              {{ preset.label }}
            </button>
          </div>
          <label class="field">
            <span class="field-label">{{ t('settings.cfg.name') }}</span>
            <input v-model="cfgForm.name" class="input" :placeholder="t('settings.cfg.namePlaceholder')" />
          </label>
          <label class="field"><span class="field-label">{{ t('settings.cfg.provider') }}</span>
            <BaseSelect v-model="cfgForm.provider" :options="providerSelectOptions" :placeholder="t('settings.cfg.providerPlaceholder')" searchable />
          </label>
          <label class="field">
            <span class="field-label">{{ t('settings.cfg.priority') }}</span>
            <input v-model.number="cfgForm.priority" class="input" type="number" min="0" max="999" />
            <span class="field-hint">{{ t('settings.cfg.priorityHint') }}</span>
          </label>
          <label class="field"><span class="field-label">API Key</span><input v-model="cfgForm.api_key" class="input" type="password" placeholder="sk-..." /></label>
          <label class="field"><span class="field-label">Base URL</span><input v-model="cfgForm.base_url" class="input" placeholder="https://..." /></label>
          <div class="field">
            <span class="field-label">{{ t('settings.cfg.models') }}</span>
            <div v-if="cfgForm.models.length" class="model-chips">
              <span
                v-for="(m, i) in cfgForm.models" :key="`${m}-${i}`"
                :class="['model-chip', { 'is-default': i === 0 }]"
                :title="t('settings.cfg.modelChipHint')"
                @click="pinModelTop(i)"
              >
                {{ m }}<em v-if="i === 0">{{ t('common.default') }}</em>
                <button type="button" class="model-chip-x" :title="t('common.delete')" @click.stop="removeModel(i)"><X :size="11" /></button>
              </span>
            </div>
            <div class="model-add-row">
              <input
                v-model="modelInput" class="input" :placeholder="t('settings.cfg.modelPlaceholder')"
                @keydown.enter.prevent="addModel"
                @paste="onModelPaste"
              />
              <button type="button" class="btn btn-sm" :disabled="!modelInput.trim()" @click="addModel">{{ t('common.add') }}</button>
            </div>
            <span class="field-hint">{{ t('settings.cfg.modelsHint') }}</span>
          </div>
          <label v-if="cfgForm.service_type === 'text'" class="field">
            <span class="field-label">Temperature <span class="dim">({{ t('settings.cfg.tempHint') }})</span></span>
            <input v-model="cfgForm.temperature" class="input" type="number" step="0.1" min="0" max="2" :placeholder="t('settings.cfg.tempPlaceholder')" />
            <span class="field-hint">{{ t('settings.cfg.tempNote') }}</span>
          </label>
          <div v-if="cfgTestResult" class="test-result" :class="{ ok: cfgTestResult.reachable, bad: !cfgTestResult.reachable }">
            <div class="test-result-head">
              <span class="tag" :class="cfgTestResult.reachable ? 'tag-success' : 'tag-error'">{{ cfgTestResult.status || 'ERROR' }}</span>
              <span>{{ cfgTestResult.message }}</span>
            </div>
            <div class="mono test-result-url">{{ cfgTestResult.method }} {{ cfgTestResult.url }}</div>
            <div v-if="cfgTestResult.response_preview" class="mono test-result-preview">{{ cfgTestResult.response_preview }}</div>
          </div>
        </div>
        <div class="dialog-foot">
          <button type="button" class="btn btn-ghost test-draft-btn" :disabled="cfgTesting" @click="testDraftCfg">
            <Loader2 v-if="cfgTesting" :size="12" class="animate-spin" />
            <span v-else>{{ t('settings.cfg.test') }}</span>
          </button>
          <button type="button" class="btn" @click="cfgDialog = false">{{ t('common.cancel') }}</button>
          <button type="submit" class="btn btn-primary">{{ t('common.save') }}</button>
        </div>
      </form>
    </div>

    <!-- Add Skill Dialog -->
    <div v-if="addSkillDialog" class="overlay">
      <form class="dialog skill-dialog" @submit.prevent="confirmAddSkill">
        <div class="dialog-head">
          <div class="dialog-title">{{ t('settings.skills.addTitle', { agent: selectedAgentLabel }) }}</div>
          <button type="button" class="btn btn-ghost btn-icon dialog-close" :aria-label="t('common.close')" @click="addSkillDialog = false">
            <X :size="14" />
          </button>
        </div>
        <div class="dialog-body skill-dialog-body">
          <label class="field">
            <span class="field-label">{{ t('settings.skills.dirName') }} <span class="dim">({{ t('settings.skills.dirNameHint') }})</span></span>
            <input v-model="newSkillForm.id" class="input" :placeholder="t('settings.skills.dirNamePlaceholder')" />
          </label>
          <label class="field">
            <span class="field-label">{{ t('settings.skills.name') }}</span>
            <input v-model="newSkillForm.name" class="input" :placeholder="t('settings.skills.namePlaceholder')" />
          </label>
          <label class="field">
            <span class="field-label">{{ t('settings.skills.description') }}</span>
            <input v-model="newSkillForm.description" class="input" :placeholder="t('settings.skills.descPlaceholder')" />
          </label>
        </div>
        <div class="dialog-foot">
          <button type="button" class="btn" @click="addSkillDialog = false">{{ t('common.cancel') }}</button>
          <button type="submit" class="btn btn-primary" :disabled="!newSkillForm.id">{{ t('settings.skills.create') }}</button>
        </div>
      </form>
    </div>

    <!-- Style Preset Dialog -->
    <div v-if="styleDialog" class="overlay">
      <form class="dialog config-dialog" @submit.prevent="saveStyle">
        <div class="dialog-head">
          <div>
            <div class="dialog-title">{{ styleEditId ? t('settings.styleDialog.editTitle') : t('settings.styleDialog.addTitle') }}</div>
            <div class="dialog-sub">{{ t('settings.styleDialog.sub') }}</div>
          </div>
          <span class="tag tag-accent"><Palette :size="12" /> {{ t('settings.styleDialog.tag') }}</span>
          <button type="button" class="btn btn-ghost btn-icon dialog-close" :aria-label="t('common.close')" @click="styleDialog = false">
            <X :size="14" />
          </button>
        </div>
        <div class="dialog-body config-dialog-body">
          <label class="field">
            <span class="field-label">{{ t('settings.styleDialog.name') }} <span class="required">*</span></span>
            <input v-model="styleForm.name" class="input" :placeholder="t('settings.styleDialog.namePlaceholder')" />
          </label>
          <label class="field">
            <span class="field-label">{{ t('settings.styleDialog.key') }} <span class="required">*</span></span>
            <input v-model="styleForm.value" class="input mono" :placeholder="t('settings.styleDialog.keyPlaceholder')" :disabled="!!styleEditId" />
            <span class="field-hint">{{ t('settings.styleDialog.keyHint') }}</span>
          </label>
          <label class="field">
            <span class="field-label">{{ t('settings.styleDialog.prompt') }} <span class="required">*</span></span>
            <textarea v-model="styleForm.prompt" class="textarea" rows="3" :placeholder="t('settings.styleDialog.promptPlaceholder')"></textarea>
          </label>
          <label class="field">
            <span class="field-label">{{ t('settings.styleDialog.description') }}</span>
            <input v-model="styleForm.description" class="input" :placeholder="t('settings.styleDialog.descPlaceholder')" />
          </label>
          <label class="field">
            <span class="field-label">{{ t('settings.styleDialog.sort') }}</span>
            <input v-model.number="styleForm.sort_order" class="input" type="number" min="0" max="999" />
          </label>
        </div>
        <div class="dialog-foot">
          <button type="button" class="btn" @click="styleDialog = false">{{ t('common.cancel') }}</button>
          <button type="submit" class="btn btn-primary">{{ t('common.save') }}</button>
        </div>
      </form>
    </div>
    <!-- 迁移确认（自建 dialog：ConfirmDialog 的删除语义/Enter 快捷键不合此处） -->
    <div v-if="migrateDialog" class="overlay">
      <form class="dialog" @submit.prevent="startMigrate">
        <div class="dialog-head">
          <span class="dialog-title">{{ t('settings.migrate.title') }}</span>
          <button type="button" class="btn btn-ghost btn-icon dialog-close" :aria-label="t('common.close')" :disabled="migrating" @click="migrateDialog = false">
            <X :size="14" />
          </button>
        </div>
        <div class="dialog-body">
          <div class="field">
            <span class="field-label">{{ t('settings.migrate.newDir') }}</span>
            <div class="input mono" style="word-break: break-all">{{ migrateTarget }}</div>
          </div>
          <div class="field">
            <span class="field-label">{{ t('settings.migrate.dataToMove') }}</span>
            <div class="field-hint">
              {{ t('settings.migrate.sizeNote', { size: formatBytes(storageInfo?.usage?.total || 0) }) }}<template v-if="migrateTargetFree != null">{{ t('settings.migrate.freeNote', { size: formatBytes(migrateTargetFree) }) }}</template>
            </div>
          </div>
          <label class="field" style="display:flex; align-items:center; gap:8px; cursor:pointer">
            <input v-model="migrateFiles" type="checkbox" :disabled="migrating" />
            <span class="field-label" style="margin:0">{{ t('settings.migrate.moveFiles') }}</span>
          </label>
          <p v-if="!migrateFiles" class="field-hint migrate-warn">{{ t('settings.migrate.emptyWarn') }}</p>
          <p class="field-hint">{{ t('settings.migrate.note') }}</p>
        </div>
        <div class="dialog-foot">
          <button type="button" class="btn" :disabled="migrating" @click="migrateDialog = false">{{ t('common.cancel') }}</button>
          <button type="submit" class="btn btn-primary" :disabled="migrating">
            <Loader2 v-if="migrating" :size="12" class="animate-spin" />
            {{ t('settings.migrate.start') }}
          </button>
        </div>
      </form>
    </div>
    <ConfirmDialog
      :open="!!styleToDelete"
      :title="t('settings.styleDelete.title')"
      :message="t('settings.styleDelete.message', { name: styleToDelete?.name })"
      :loading="deletingStyle"
      @confirm="confirmDelStyle"
      @cancel="styleToDelete = null"
    />
    <ConfirmDialog
      :open="!!skillToDelete"
      :title="t('settings.skillDelete.title')"
      :message="t('settings.skillDelete.message', { id: skillToDelete })"
      :loading="deletingSkill"
      @confirm="confirmDelSkill"
      @cancel="skillToDelete = null"
    />
  </div>
</template>

<script setup>
import { Plus, Pencil, Trash2, FileText, ChevronDown, Check, Loader2, Bot, Cpu, Sparkles, Palette, ExternalLink, Star, HardDrive, Database, Languages, SunMoon, X, Eye, EyeOff, Workflow, Upload, Image as ImageIcon, Clapperboard, Images, ShieldCheck } from 'lucide-vue-next'
import BaseSelect from '~/components/BaseSelect.vue'
import SettingsAboutLicense from '~/components/SettingsAboutLicense.vue'
import { toast } from 'vue-sonner'
import { toastError } from '~/composables/useToast'
import { useI18n } from 'vue-i18n'
import { aiConfigAPI, promptAPI, skillsAPI, storageAPI, stylePresetAPI, settingsAPI, comfyuiWorkflowAPI } from '~/composables/useApi'
import { useDesktopBridge } from '~/composables/useDesktopBridge'
import { useMigrateState } from '~/composables/useMigrateState'
import { useTheme } from '~/composables/useTheme'
import { providerIconUrl } from '~/composables/useProviderIcon'
import { startTour, autoTour } from '~/composables/useTour'
import { confirmUnifiedLanguage } from '~/composables/useUnifiedLanguage'
import {
  REAL_API_TEXT_MODELS,
  REAL_API_IMAGE_MODELS,
  REAL_API_VIDEO_MODELS,
} from '@lotus/real-api-models'

const { t } = useI18n()
const auth = useAuth()

const showBrandImage = ref(true)
const tab = ref('ai')
const baseTabs = computed(() => {
  const tabs = [
    { id: 'ai', label: t('settings.tabs.ai'), icon: Cpu },
    { id: 'general', label: t('settings.tabs.general'), icon: Languages },
    { id: 'styles', label: t('settings.tabs.styles'), icon: Palette },
    { id: 'agents', label: t('settings.tabs.agents'), icon: Bot },
    { id: 'comfyui', label: t('settings.tabs.comfyui'), icon: Workflow },
  ]
  // SaaS 多租户不开放本地存储位置切换与桌面端激活码授权页
  if (!auth.isSaas.value) {
    tabs.push({ id: 'storage', label: t('settings.tabs.storage'), icon: HardDrive })
    tabs.push({ id: 'about', label: '关于与授权', icon: ShieldCheck })
  }
  return tabs
})

watch(() => auth.isSaas.value, (saas) => {
  if (saas && (tab.value === 'storage' || tab.value === 'about')) tab.value = 'ai'
})

// ===== AI Service Configs =====
const cfgs = ref([])
const cfgDialog = ref(false)
const cfgEditId = ref(null)
const cfgTesting = ref(false)
const cfgTestResult = ref(null)
const lotusApiKey = ref('')
const lotusApiKeyVisible = ref(false)
const lotusSaving = ref(false)
const lotusSiteUrl = 'https://real-api.yunfm.cn'
const lotusKeyMode = ref('new') // new | existing
const lotusRegistering = ref(false)
const lotusRegisterUsername = ref('lotus')
const lotusProvisioned = ref(null)
const lotusConsoleOpening = ref(false)
const lotusBalanceLoading = ref(false)

const LEGACY_REAL_API_ACCOUNT_KEY = 'lotus:real-api-account'

function legacyRealApiAccountKeys() {
  const uid = auth.user.value?.id
  const keys = [LEGACY_REAL_API_ACCOUNT_KEY]
  if (uid) keys.unshift(`${LEGACY_REAL_API_ACCOUNT_KEY}:${uid}`)
  return keys
}

function readLegacyLocalRealApiAccount() {
  for (const key of legacyRealApiAccountKeys()) {
    try {
      const raw = localStorage.getItem(key)
      if (!raw) continue
      const saved = JSON.parse(raw)
      if (saved?.activation_code || saved?.username) return saved
    } catch { /* try next */ }
  }
  return null
}

function clearLegacyLocalRealApiAccount() {
  for (const key of legacyRealApiAccountKeys()) {
    try { localStorage.removeItem(key) } catch { /* ignore */ }
  }
}

function applyServerRealApiAccount(saved) {
  if (!saved?.activation_code && !saved?.username && !saved?.user_id) return false
  lotusProvisioned.value = saved
  lotusKeyMode.value = 'new'
  if (saved.api_key) lotusApiKey.value = saved.api_key
  return true
}

async function restoreRealApiAccount() {
  await auth.ensureReady()
  try {
    let saved = await aiConfigAPI.getRealApiAccount()
    // 旧版只存浏览器：若服务端为空则一次性迁入 SQLite，再清掉 localStorage
    if (!saved?.username && !saved?.activation_code) {
      const legacy = readLegacyLocalRealApiAccount()
      if (legacy) {
        try {
          saved = await aiConfigAPI.saveRealApiAccount(legacy)
          clearLegacyLocalRealApiAccount()
        } catch { saved = legacy }
      }
    } else {
      clearLegacyLocalRealApiAccount()
    }
    if (applyServerRealApiAccount(saved)) refreshRealApiBalance()
  } catch { /* 未开通或接口失败时保持空白 */ }
}

onMounted(() => {
  restoreRealApiAccount()
  const onOpenRecharge = () => { openRealApiConsole('/console/recharge') }
  window.addEventListener('lotus:open-recharge', onOpenRecharge)
  onUnmounted(() => window.removeEventListener('lotus:open-recharge', onOpenRecharge))
})
watch(() => auth.user.value?.id, () => { restoreRealApiAccount() })
const cfgForm = reactive({ name: '', provider: '', api_key: '', base_url: '', models: [], service_type: 'text', priority: 0, temperature: '' })
// 模型标签编辑器：首位即默认模型；输入框支持回车添加、逗号/换行批量粘贴
const modelInput = ref('')
function addModel() {
  const names = modelInput.value.split(/[,，\n]/).map(s => s.trim()).filter(Boolean)
  for (const n of names) if (!cfgForm.models.includes(n)) cfgForm.models.push(n)
  modelInput.value = ''
}
function onModelPaste(e) {
  const text = e.clipboardData?.getData('text') || ''
  if (!/[,，\n]/.test(text)) return // 单模型走默认粘贴
  e.preventDefault()
  for (const n of text.split(/[,，\n]/).map(s => s.trim()).filter(Boolean)) {
    if (!cfgForm.models.includes(n)) cfgForm.models.push(n)
  }
}
function removeModel(i) { cfgForm.models.splice(i, 1) }
function pinModelTop(i) {
  if (i <= 0) return
  const [m] = cfgForm.models.splice(i, 1)
  cfgForm.models.unshift(m)
}
// 服务类型 label/desc 渲染时求值（语言切换即时生效），type 为逻辑值
const serviceTypes = computed(() => [
  { type: 'text', label: t('common.serviceType.text') },
  { type: 'image', label: t('common.serviceType.image') },
  { type: 'video', label: t('common.serviceType.video') },
])
const providers = ['gemini', 'openai', 'volcengine', 'minimax', 'aliyun', 'comfyui', 'comfyui_cloud', 'ollama']
const providerSelectOptions = computed(() => providers.map(p => ({ label: p, value: p })))
const serviceMeta = computed(() => ({
  text: { label: t('common.serviceType.text'), desc: t('settings.ai.meta.text') },
  image: { label: t('common.serviceType.image'), desc: t('settings.ai.meta.image') },
  video: { label: t('common.serviceType.video'), desc: t('settings.ai.meta.video') },
}))
const REAL_API_BASE = 'https://real-api.yunfm.cn'
// Real-API 模型列表与 shared/real-api-models.mjs、启动存量合并共用；首位为默认
const providerPresets = {
  text: {
    'real-api': { label: 'Real-API', baseUrl: REAL_API_BASE, models: [...REAL_API_TEXT_MODELS] },
    gemini: { label: 'Gemini 官方', baseUrl: 'https://generativelanguage.googleapis.com', models: ['gemini-3.8-flash', 'gemini-3.1-pro-preview', 'gemini-3-flash-preview'] },
    openai: { label: 'OpenAI 官方', baseUrl: 'https://api.openai.com', models: ['deepseek-v4-pro', 'gpt-5.6-terra'] },
    ollama: { label: 'Ollama 本地', baseUrl: 'http://127.0.0.1:11434', models: ['qwen3.5:4b'] },
  },
  image: {
    'real-api': { label: 'Real-API', baseUrl: REAL_API_BASE, models: [...REAL_API_IMAGE_MODELS] },
    gemini: { label: 'Gemini 官方', baseUrl: 'https://generativelanguage.googleapis.com', models: ['gemini-3-pro-image', 'gemini-3.1-flash-image'] },
    openai: { label: 'OpenAI 官方', baseUrl: 'https://api.openai.com', models: ['gpt-image-2'] },
    comfyui: { label: 'ComfyUI 本地', baseUrl: 'http://127.0.0.1:8188', models: ['qwen-image-2512', 'qwen-image-2.1', 'qwen-image-edit-2509', 'minimax-h3-image'] },
  },
  video: {
    'real-api': { label: 'Real-API', baseUrl: REAL_API_BASE, models: [...REAL_API_VIDEO_MODELS] },
    aliyun: { label: '阿里云百炼 Wan 3.0', baseUrl: 'https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com', models: ['wan3.0-video', 'wan3.0-video-prime'] },
    volcengine: { label: 'Seedance 2.0 官方', baseUrl: 'https://ark.cn-beijing.volces.com', models: ['doubao-seedance-2-0-mini-260615', 'doubao-seedance-2-0-fast-260128', 'doubao-seedance-2-0-260128'] },
    minimax: { label: 'MiniMax H3 官方', baseUrl: 'https://api.minimaxi.com', models: ['MiniMax-H3'] },
    comfyui: { label: 'ComfyUI 本地', baseUrl: 'http://127.0.0.1:8188', models: ['minimax-h3-comfy'] },
    comfyui_cloud: {
      label: 'ComfyUI 云端',
      baseUrl: 'https://qx1n5twq9xpbv929-8188.hz01-webservice.gpuhome.cc:8443',
      models: ['minimax-h3-cloud'],
    },
  },
}
const lotusQuickConfigs = computed(() => {
  const base = lotusSiteUrl
  return [
    { service_type: 'text', provider: 'openai', name: '莲花文本服务 · Real-API', base_url: base, model: [...REAL_API_TEXT_MODELS], priority: 101 },
    { service_type: 'image', provider: 'openai', name: '莲花图片服务 · Real-API', base_url: base, model: [...REAL_API_IMAGE_MODELS], priority: 100 },
    { service_type: 'video', provider: 'openai', name: '莲花视频服务 · Real-API', base_url: base, model: [...REAL_API_VIDEO_MODELS], priority: 99 },
  ]
})

function byType(t) { return cfgs.value.filter(c => c.service_type === t) }
function countActive(t) { return byType(t).filter(c => c.is_active).length }
function fmtModel(m) { return Array.isArray(m) ? m.join(', ') : m || '—' }
function presetsByType(type) {
  const group = providerPresets[type] || {}
  return Object.entries(group).map(([provider, preset]) => ({ provider, ...preset }))
}
function applyProviderPreset(type, provider) {
  const preset = providerPresets[type]?.[provider]
  if (!preset) return
  // Real-API 走 OpenAI 兼容协议，入库 provider 固定为 openai
  cfgForm.provider = provider === 'real-api' ? 'openai' : provider
  cfgForm.base_url = preset.baseUrl
  cfgForm.models = [...preset.models]
  // Ollama / ComfyUI 一般无需 Key；SDK 仍要求非空时用占位
  if (provider === 'ollama' && !String(cfgForm.api_key || '').trim()) {
    cfgForm.api_key = 'ollama'
  }
  if ((provider === 'comfyui' || provider === 'comfyui_cloud') && !String(cfgForm.api_key || '').trim()) {
    cfgForm.api_key = 'comfyui'
  }
  // 配置名持久化进 DB：用 provider 英文 + 服务类型英文标识拼，不随界面语言漂移
  cfgForm.name = `${preset.label}-${type}`
}

async function loadCfgs() { try { cfgs.value = await aiConfigAPI.list() } catch (e) { toastError(e) } }

const { notifyAiConfigsChanged } = useAiConfigBanner()

// ===== 默认模型选择 =====
// 默认解析规则与工作台/后端一致：启用配置中优先级最高者的模型列表首位
function defaultModelOf(type) {
  const active = cfgs.value.filter(c => c.service_type === type && c.is_active)
  if (!active.length) return null
  const top = [...active].sort((a, b) => (b.priority || 0) - (a.priority || 0))[0]
  const first = Array.isArray(top.model) ? top.model[0] : null
  return first ? { configId: top.id, model: first } : null
}
function isDefaultModel(type, c, m) {
  const d = defaultModelOf(type)
  return !!d && d.configId === c.id && d.model === m
}
const defaultSaving = ref(false)
async function setDefaultModel(type, c, m) {
  if (defaultSaving.value || isDefaultModel(type, c, m)) return
  defaultSaving.value = true
  try {
    const models = [m, ...(Array.isArray(c.model) ? c.model : []).filter(x => x !== m)]
    const maxPriority = Math.max(0, ...cfgs.value.filter(x => x.service_type === type).map(x => x.priority || 0))
    const payload = { model: models }
    if ((c.priority || 0) < maxPriority) payload.priority = maxPriority + 1
    if (!c.is_active) payload.is_active = true // 停用配置无法成为默认,选择即启用
    await aiConfigAPI.update(c.id, payload)
    toast.success(t('settings.ai.defaultModelSwitched', { type: serviceMeta.value[type].label, model: m }))
    await loadCfgs()
    notifyAiConfigsChanged()
  } catch (e) {
    toastError(e)
  } finally {
    defaultSaving.value = false
  }
}
async function toggleCfg(c) {
  await aiConfigAPI.update(c.id, { is_active: !c.is_active })
  await loadCfgs()
  notifyAiConfigsChanged()
}
async function delCfg(id) {
  await aiConfigAPI.del(id)
  toast.success(t('index.deleted'))
  await loadCfgs()
  notifyAiConfigsChanged()
}

async function applyLotusQuickConfig() {
  const apiKey = lotusApiKey.value.trim()
  if (!apiKey) { toast.warning(t('settings.ai.apiKeyRequired')); return }
  lotusSaving.value = true
  try {
    for (const preset of lotusQuickConfigs.value) {
      // 写入时强制启用，避免旧停用同名配置更新后仍被横幅判定为未配置
      const payload = { ...preset, api_key: apiKey, is_active: true }
      // Real-API 多条视频共用同一 base_url/provider，必须以 name 区分，避免互相覆盖
      const existing = cfgs.value.find(c => c.name === preset.name)
      if (existing) await aiConfigAPI.update(existing.id, payload)
      else await aiConfigAPI.create(payload)
    }
    // 不论一键开户还是只填 Key：只要 Key 有效就反查账号/余额并展示
    try {
      const account = await aiConfigAPI.resolveRealApiByKey(apiKey)
      applyServerRealApiAccount(account)
      if (account.balance_usd == null) refreshRealApiBalance()
    } catch (e) {
      toastError(e, { fallback: 'settings.ai.resolveAccountFailed' })
    }
    toast.success(t('settings.ai.quickApplied'))
    lotusApiKey.value = ''
    await loadCfgs()
    notifyAiConfigsChanged()
  } catch (e) {
    toastError(e)
  } finally {
    lotusSaving.value = false
  }
}

async function autoRegisterRealApi() {
  lotusRegistering.value = true
  try {
    const username = auth.isSaas.value
      ? (auth.user.value?.username || undefined)
      : (lotusRegisterUsername.value.trim() || 'lotus')
    const account = await aiConfigAPI.autoRegisterRealApi(username ? { username } : {})
    lotusProvisioned.value = account
    lotusApiKey.value = account.api_key || ''
    toast.success(t('settings.ai.accountCreatedTitle'))
    if (account.balance_usd == null) refreshRealApiBalance()
  } catch (e) {
    toastError(e)
  } finally {
    lotusRegistering.value = false
  }
}

async function refreshRealApiBalance() {
  const a = lotusProvisioned.value
  if (!a?.username && !a?.user_id) return
  lotusBalanceLoading.value = true
  try {
    const res = await aiConfigAPI.realApiBalance({
      user_id: a.user_id,
      username: a.username,
      ...(a.password ? { password: a.password } : {}),
    })
    lotusProvisioned.value = { ...a, balance_usd: res.balance_usd }
  } catch (e) {
    toastError(e, { fallback: 'settings.ai.balanceFailed' })
  } finally {
    lotusBalanceLoading.value = false
  }
}

async function openRealApiConsole(redirect) {
  let account = lotusProvisioned.value
  if (!account?.activation_code) {
    try { account = await aiConfigAPI.getRealApiAccount() } catch { /* ignore */ }
    if (account) applyServerRealApiAccount(account)
  }
  const code = account?.activation_code
  const site = (account?.site_url || lotusSiteUrl).replace(/\/+$/, '')
  const fallback = redirect ? `${site}${redirect.startsWith('/') ? redirect : `/${redirect}`}` : site
  if (!code) {
    window.open(fallback, '_blank', 'noopener,noreferrer')
    return
  }
  lotusConsoleOpening.value = true
  try {
    const ticket = await aiConfigAPI.realApiLoginTicket(code, redirect || undefined)
    window.open(ticket.login_url || fallback, '_blank', 'noopener,noreferrer')
  } catch (e) {
    toastError(e, { fallback: 'settings.ai.openConsoleFailed' })
    window.open(fallback, '_blank', 'noopener,noreferrer')
  } finally {
    lotusConsoleOpening.value = false
  }
}

async function copyProvisionedAccount() {
  const a = lotusProvisioned.value
  if (!a) return
  const text = [
    `平台：${a.site_url || lotusSiteUrl}`,
    `账号：${a.username}`,
    `密码：${a.password || '（未保存，请用 Real-API 控制台登录）'}`,
    `API Key：${a.api_key || ''}`,
  ].join('\n')
  try {
    await navigator.clipboard.writeText(text)
    toast.success(t('settings.ai.copiedAccount'))
  } catch {
    toastError(new Error('复制失败'))
  }
}
function startAddCfg(t) {
  cfgEditId.value = null
  cfgTestResult.value = null
  Object.assign(cfgForm, { name: '', provider: '', api_key: '', base_url: '', models: [], service_type: t, priority: 0, temperature: '' })
  const firstPreset = presetsByType(t)[0]
  if (firstPreset) applyProviderPreset(t, firstPreset.provider)
  cfgDialog.value = true
}
function startEditCfg(c) {
  cfgEditId.value = c.id
  cfgTestResult.value = null
  Object.assign(cfgForm, {
    name: c.name || '',
    provider: c.provider,
    api_key: c.api_key || '',
    base_url: c.base_url || '',
    models: Array.isArray(c.model) ? [...c.model] : String(c.model || '').split(',').map(s => s.trim()).filter(Boolean),
    service_type: c.service_type,
    priority: c.priority ?? 0,
    temperature: c.temperature ?? '',
  })
  cfgDialog.value = true
}
async function testCfgPayload(payload) {
  cfgTesting.value = true
  try {
    cfgTestResult.value = await aiConfigAPI.test(payload)
    if (cfgTestResult.value.reachable) toast.success(t('settings.cfg.reachable'))
    else toast.warning(t('settings.cfg.unreachable'))
  } catch (e) {
    toastError(e)
  } finally {
    cfgTesting.value = false
  }
}
async function testDraftCfg() {
  await testCfgPayload({
    service_type: cfgForm.service_type,
    provider: cfgForm.provider,
    api_key: cfgForm.api_key,
    base_url: cfgForm.base_url,
    model: [...cfgForm.models],
  })
}
async function testExistingCfg(c) {
  startEditCfg(c)
  await testCfgPayload({
    service_type: c.service_type,
    provider: c.provider,
    api_key: c.api_key || '',
    base_url: c.base_url || '',
    model: Array.isArray(c.model) ? c.model : [],
  })
}
async function saveCfg() {
  if (!cfgForm.provider) { toast.warning(t('settings.cfg.providerRequired')); return }
  const models = [...cfgForm.models]
  const temperature = cfgForm.temperature === '' || cfgForm.temperature === null ? null : Number(cfgForm.temperature)
  if (temperature !== null && (!Number.isFinite(temperature) || temperature < 0 || temperature > 2)) {
    toast.warning(t('settings.cfg.tempInvalid')); return
  }
  try {
    if (cfgEditId.value) await aiConfigAPI.update(cfgEditId.value, { name: cfgForm.name, provider: cfgForm.provider, api_key: cfgForm.api_key, base_url: cfgForm.base_url, model: models, priority: cfgForm.priority, temperature })
    else await aiConfigAPI.create({ service_type: cfgForm.service_type, provider: cfgForm.provider, name: cfgForm.name || `${cfgForm.provider}-${cfgForm.service_type}`, api_key: cfgForm.api_key, base_url: cfgForm.base_url, model: models, priority: cfgForm.priority, temperature })
    cfgDialog.value = false
    toast.success(t('common.saved'))
    await loadCfgs()
    notifyAiConfigsChanged()
  } catch (e) { toastError(e) }
}

// ===== Agent Configs =====
const agentCfgs = ref([])
const agentPane = ref('prompt')   // 右侧子 tab：prompt | skills
const agentSaving = ref(false)
const agentSaved = ref(null)
const agentForm = reactive({ system_prompt: '' })

const agentDefs = computed(() => [
  { type: 'script_rewriter', label: t('settings.agents.scriptRewriter'), icon: '📝' },
  { type: 'extractor', label: t('settings.agents.extractor'), icon: '🔍' },
  { type: 'storyboard_breaker', label: t('settings.agents.storyboardBreaker'), icon: '🎬' },
  { type: 'prompt_generator', label: t('settings.agents.promptGenerator'), icon: '🖼' },
])

function getAgentCfg(type) {
  return agentCfgs.value.find(a => a.agent_type === type)
}


async function loadAgents() {
  try { agentCfgs.value = await promptAPI.list() }
  catch (e) { toastError(e) }
}

async function loadAgentPrompt(type) {
  try {
    const cfg = await promptAPI.get(type, editLang.value)
    if (selectedAgent.value === type) {
      agentForm.system_prompt = cfg.system_prompt || ''
      agentPromptFallback.value = editLang.value !== 'zh' && !!cfg.is_default
    }
    agentSaved.value = null
  } catch (e) { toastError(e) }
}

async function resetAgentPrompt(type) {
  try {
    await promptAPI.reset(type, editLang.value)
    await loadAgents()
    const cfg = await promptAPI.get(type, editLang.value)
    agentForm.system_prompt = cfg.system_prompt || ''
    agentPromptFallback.value = editLang.value !== 'zh' && !!cfg.is_default
    toast.success(t('settings.agents.promptReset'))
  } catch (e) { toastError(e) }
}

async function saveAgentCfg(type) {
  agentSaving.value = true
  agentSaved.value = null
  try {
    await promptAPI.update(type, {
      name: agentDefs.value.find(a => a.type === type)?.label || type,
      system_prompt: agentForm.system_prompt,
    }, editLang.value)
    await loadAgents()
    agentPromptFallback.value = false
    agentSaved.value = type
    toast.success(t('settings.agents.saved', { agent: agentDefs.value.find(a => a.type === type)?.label }))
    setTimeout(() => { if (agentSaved.value === type) agentSaved.value = null }, 3000)
  } catch (e) {
    toastError(e)
  } finally {
    agentSaving.value = false
  }
}

// ===== Skills =====
const selectedAgent = ref('script_rewriter')
const allSkills = ref([])   // { id, name, description }[]
const editingSkill = ref(null)
const skillContent = ref('')
const skillSaving = ref(false)
const skillSaved = ref(null)
const addSkillDialog = ref(false)
const newSkillForm = reactive({ id: '', name: '', description: '' })

const selectedAgentType = computed(() => selectedAgent.value)
const selectedAgentLabel = computed(() => agentDefs.value.find(a => a.type === selectedAgent.value)?.label || '')
const selectedAgentIcon = computed(() => agentDefs.value.find(a => a.type === selectedAgent.value)?.icon || '')

// ===== 通用：AI 内容语言（全局设置，与界面语言相互独立） =====
const contentLanguage = ref('zh')
const contentLangOptions = [
  { value: 'zh', label: '中文', shortLabel: '中文' },
  { value: 'en', label: 'English', shortLabel: 'EN' },
  { value: 'ja', label: '日本語', shortLabel: '日本語' },
  { value: 'ko', label: '한국어', shortLabel: '한국어' },
]
// ===== Agent 配置：prompt/skill 编辑的语言版本（只读跟随内容语言） =====
const agentPromptFallback = ref(false)   // 当前语言无独立 prompt 文件，展示的是回退内容
const skillContentFallback = ref(false)  // 同上，skill 编辑器
const promptFileName = computed(() => `workspace/prompts/${selectedAgent.value}${editLang.value !== 'zh' ? `.${editLang.value}` : ''}.md`)
const skillFileName = computed(() => `SKILL${editLang.value !== 'zh' ? `.${editLang.value}` : ''}.md`)

// Agent 编辑语言 = 全局内容语言的只读镜像（改语言请到「通用」页）
const editLang = computed(() => contentLanguage.value)
const contentLangLabel = computed(() =>
  contentLangOptions.find(l => l.value === contentLanguage.value)?.label || contentLanguage.value)

// 内容语言变化时同步刷新 Agent 面板（提示词、Skill 列表与展开内容）
// 内容语言切换后整页刷新（setUnifiedLanguage），无需局部 watch 同步
// ===== 通用：外观主题（localStorage 持久化，即时生效） =====
const { themeMode, setThemeMode } = useTheme()
const themeOptions = computed(() => [
  { value: 'light', label: t('settings.general.appearanceLight') },
  { value: 'dark', label: t('settings.general.appearanceDark') },
  { value: 'system', label: t('settings.general.appearanceSystem') },
])

async function loadContentLanguage() {
  try {
    const lang = (await settingsAPI.contentLanguage())?.language || 'zh'
    contentLanguage.value = lang
    editLang.value = lang  // Agent 编辑器默认跟随内容语言
  } catch { /* 保持默认 */ }
}
async function setContentLanguage(lang) {
  if (contentLanguage.value === lang) return
  // UI 语言 = AI 内容语言：确认弹窗 → 统一切换 → 刷新（顶栏 LocaleSwitcher 同一入口）
  await confirmUnifiedLanguage(lang)
}
onMounted(loadContentLanguage)

// ===== 通用：AI 改写屏蔽词（每行「词 => 替换词」，只写词表示让 AI 换说法） =====
const bannedText = ref('')
const bannedSavedText = ref('')
const bannedSaving = ref(false)
const bannedDirty = computed(() => bannedText.value.trim() !== bannedSavedText.value.trim())

function formatBannedWords(words) {
  return (words || []).map(w => (w.replace ? `${w.word} => ${w.replace}` : w.word)).join('\n')
}
const parsedBannedWords = computed(() => bannedText.value
  .split(/\r?\n/)
  .map(line => line.trim())
  .filter(Boolean)
  .map((line) => {
    const [word, ...rest] = line.split(/\s*(?:=>|→)\s*/)
    return { word: (word || '').trim(), replace: rest.join('').trim() }
  })
  .filter(w => w.word))

async function loadBannedWords() {
  try {
    const res = await settingsAPI.bannedWords()
    bannedText.value = formatBannedWords(res?.words)
    bannedSavedText.value = bannedText.value
  } catch { /* 保持空 */ }
}
async function saveBannedWords() {
  bannedSaving.value = true
  try {
    const res = await settingsAPI.setBannedWords(parsedBannedWords.value)
    bannedText.value = formatBannedWords(res?.words)
    bannedSavedText.value = bannedText.value
    toast.success(t('settings.general.bannedSaved', { n: res?.words?.length || 0 }))
  } catch (err) {
    toastError(err)
  } finally {
    bannedSaving.value = false
  }
}
onMounted(loadBannedWords)

// agent type 用下划线（script_rewriter），skill 目录按 Mastra 规范用连字符（script-rewriter）
const skillDirOf = (type) => type.replace(/_/g, '-')
const skillBelongsTo = (skillId, type) => {
  const dir = skillDirOf(type)
  return skillId === dir || skillId.startsWith(dir + '/')
}

function agentSkillCount(type) {
  return allSkills.value.filter(s => skillBelongsTo(s.id, type)).length
}

const currentSkills = computed(() =>
  allSkills.value.filter(s => skillBelongsTo(s.id, selectedAgent.value))
)

async function loadAllSkills() {
  try { allSkills.value = await skillsAPI.list(editLang.value) }
  catch (e) { toastError(e) }
}

async function selectAgent(type) {
  if (selectedAgent.value !== type) {
    selectedAgent.value = type
    editingSkill.value = null
  }
  await loadAgentPrompt(type)
}

function startAddSkill() {
  newSkillForm.id = ''
  newSkillForm.name = ''
  newSkillForm.description = ''
  addSkillDialog.value = true
}

async function confirmAddSkill() {
  if (!newSkillForm.id) return
  const skillId = `${skillDirOf(selectedAgent.value)}/${newSkillForm.id}`
  try {
    await skillsAPI.create({ id: skillId, name: newSkillForm.name, description: newSkillForm.description })
    addSkillDialog.value = false
    await loadAllSkills()
    toast.success(t('settings.skills.created'))
  } catch (e) {
    toastError(e)
  }
}

const skillToDelete = ref(null)
const deletingSkill = ref(false)

async function confirmDelSkill() {
  const id = skillToDelete.value
  if (!id) return
  try {
    deletingSkill.value = true
    await skillsAPI.del(id)
    if (editingSkill.value === id) editingSkill.value = null
    await loadAllSkills()
    skillToDelete.value = null
    toast.success(t('index.deleted'))
  } catch (e) {
    toastError(e)
  } finally {
    deletingSkill.value = false
  }
}

async function toggleSkillEdit(id) {
  if (editingSkill.value === id) { editingSkill.value = null; return }
  try {
    const res = await skillsAPI.get(id, editLang.value)
    skillContent.value = res.content
    skillContentFallback.value = editLang.value !== 'zh' && !!res.is_default
    skillSaved.value = null
    editingSkill.value = id
  } catch (e) { toastError(e) }
}

async function saveSkill(id) {
  skillSaving.value = true
  skillSaved.value = null
  try {
    await skillsAPI.update(id, skillContent.value, editLang.value)
    await loadAllSkills()
    skillContentFallback.value = false
    skillSaved.value = id
    toast.success(t('common.saved'))
    setTimeout(() => { if (skillSaved.value === id) skillSaved.value = null }, 3000)
  } catch (e) {
    toastError(e)
  } finally {
    skillSaving.value = false
  }
}

// ===== Style Presets =====
const stylePresets = ref([])
const styleDialog = ref(false)
const styleEditId = ref(null)
const styleForm = reactive({ name: '', value: '', prompt: '', description: '', sort_order: 0 })

async function loadStylePresets() {
  try { stylePresets.value = await stylePresetAPI.list(true) } catch (e) { toastError(e) }
}

async function toggleStyle(p) {
  try {
    await stylePresetAPI.update(p.id, { is_active: !p.is_active })
    loadStylePresets()
  } catch (e) { toastError(e) }
}

const styleToDelete = ref(null)
const deletingStyle = ref(false)

async function confirmDelStyle() {
  const p = styleToDelete.value
  if (!p) return
  try {
    deletingStyle.value = true
    await stylePresetAPI.del(p.id)
    styleToDelete.value = null
    toast.success(t('index.deleted'))
    loadStylePresets()
  } catch (e) {
    toastError(e)
  } finally {
    deletingStyle.value = false
  }
}

function startAddStyle() {
  styleEditId.value = null
  Object.assign(styleForm, {
    name: '', value: '', prompt: '', description: '',
    sort_order: (stylePresets.value.at(-1)?.sort_order ?? 0) + 1,
  })
  styleDialog.value = true
}

function startEditStyle(p) {
  styleEditId.value = p.id
  Object.assign(styleForm, {
    name: p.name,
    value: p.value,
    prompt: p.prompt,
    description: p.description || '',
    sort_order: p.sort_order ?? 0,
  })
  styleDialog.value = true
}

async function saveStyle() {
  if (!styleForm.name?.trim() || !styleForm.prompt?.trim() || (!styleEditId.value && !styleForm.value?.trim())) {
    toast.warning(t('settings.styleDialog.required'))
    return
  }
  try {
    if (styleEditId.value) {
      await stylePresetAPI.update(styleEditId.value, {
        name: styleForm.name,
        prompt: styleForm.prompt,
        description: styleForm.description,
        sort_order: styleForm.sort_order,
      })
    } else {
      await stylePresetAPI.create({ ...styleForm })
    }
    styleDialog.value = false
    toast.success(t('common.saved'))
    loadStylePresets()
  } catch (e) { toastError(e) }
}

// ===== 本地 ComfyUI 工作流 =====
const comfyuiKind = ref('t2i')
const comfyuiKinds = ref([
  { kind: 't2i', runtime_ready: true },
  { kind: 't2i_qwen21', runtime_ready: true },
  { kind: 't2i_minimax', runtime_ready: true },
  { kind: 'i2i', runtime_ready: true },
  { kind: 'i2v', runtime_ready: true },
  { kind: 'i2v_cloud', runtime_ready: true },
])
const comfyuiContent = ref('')
const comfyuiRelPath = ref('comfyui/t2i.json')
const comfyuiAbsolutePath = ref('')
const comfyuiIsDefault = ref(true)
const comfyuiRuntimeReady = ref(true)
const comfyuiNodes = ref(null)
const comfyuiParseError = ref('')
const comfyuiBusy = ref(false)
const comfyuiSavedFlash = ref(false)
const comfyuiLoadedKinds = new Set()

async function loadComfyuiKinds() {
  try {
    const list = await comfyuiWorkflowAPI.kinds()
    if (Array.isArray(list) && list.length) {
      comfyuiKinds.value = list.map((k) => ({
        kind: k.kind,
        runtime_ready: !!k.runtime_ready,
      }))
    }
  } catch {
    /* 前端已有兜底列表 */
  }
}

async function loadComfyuiWorkflow(kind = comfyuiKind.value) {
  try {
    const data = await comfyuiWorkflowAPI.get(kind)
    comfyuiKind.value = data.kind || kind
    comfyuiContent.value = data.content || ''
    comfyuiRelPath.value = data.path || `comfyui/${kind}.json`
    comfyuiAbsolutePath.value = data.absolute_path || ''
    comfyuiIsDefault.value = !!data.is_default
    comfyuiRuntimeReady.value = !!data.runtime_ready
    comfyuiNodes.value = data.nodes || null
    comfyuiParseError.value = data.parse_error || ''
    comfyuiLoadedKinds.add(kind)
  } catch (e) {
    toastError(e)
  }
}

function selectComfyuiKind(kind) {
  if (comfyuiKind.value === kind) return
  comfyuiKind.value = kind
  loadComfyuiWorkflow(kind)
}

watch(tab, async (id) => {
  if (id !== 'comfyui') return
  await loadComfyuiKinds()
  if (!comfyuiLoadedKinds.has(comfyuiKind.value)) await loadComfyuiWorkflow(comfyuiKind.value)
})

async function saveComfyuiWorkflow() {
  comfyuiBusy.value = true
  try {
    const data = await comfyuiWorkflowAPI.update(comfyuiKind.value, comfyuiContent.value)
    comfyuiIsDefault.value = false
    comfyuiNodes.value = data.nodes || null
    comfyuiParseError.value = ''
    comfyuiAbsolutePath.value = data.absolute_path || comfyuiAbsolutePath.value
    comfyuiSavedFlash.value = true
    setTimeout(() => { comfyuiSavedFlash.value = false }, 2000)
    toast.success(t('settings.comfyui.saved'))
  } catch (e) {
    toastError(e)
  } finally {
    comfyuiBusy.value = false
  }
}

async function resetComfyuiWorkflow() {
  comfyuiBusy.value = true
  try {
    const data = await comfyuiWorkflowAPI.reset(comfyuiKind.value)
    comfyuiContent.value = data.content || ''
    comfyuiIsDefault.value = true
    comfyuiNodes.value = data.nodes || null
    comfyuiParseError.value = data.parse_error || ''
    comfyuiAbsolutePath.value = data.absolute_path || comfyuiAbsolutePath.value
    toast.success(t('settings.comfyui.resetDone'))
  } catch (e) {
    toastError(e)
  } finally {
    comfyuiBusy.value = false
  }
}

async function validateComfyuiWorkflow() {
  comfyuiBusy.value = true
  try {
    const data = await comfyuiWorkflowAPI.validate(comfyuiKind.value, comfyuiContent.value)
    if (data.ok) {
      comfyuiNodes.value = data.nodes || null
      comfyuiParseError.value = ''
      toast.success(t('settings.comfyui.validateOk'))
    } else {
      comfyuiNodes.value = null
      comfyuiParseError.value = data.error || t('settings.comfyui.validateFail')
      toast.error(comfyuiParseError.value)
    }
  } catch (e) {
    toastError(e)
  } finally {
    comfyuiBusy.value = false
  }
}

function onComfyuiFilePick(ev) {
  const file = ev.target?.files?.[0]
  ev.target.value = ''
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    comfyuiContent.value = String(reader.result || '')
    toast.info(t('settings.comfyui.importedHint'))
  }
  reader.onerror = () => toast.error(t('settings.comfyui.importFail'))
  reader.readAsText(file)
}

onMounted(() => { loadCfgs(); loadAgents(); loadAllSkills(); loadAgentPrompt(selectedAgent.value); loadStylePresets() })

// ===== 应用内引导（设置页）：快捷配置 + 手动模板两步 =====
const SETTINGS_TOUR = [
  { element: '.quick-card', titleKey: 'tour.settings.quick.title', descKey: 'tour.settings.quick.desc', popoverSide: 'bottom' },
  { element: '.nav-item:has(.lucide-cpu), .nav-item:nth-of-type(1)', titleKey: 'tour.settings.nav.title', descKey: 'tour.settings.nav.desc', popoverSide: 'right' },
]
onMounted(() => setTimeout(() => autoTour('settings', SETTINGS_TOUR, t), 800))
function replaySettingsTour() { startTour('settings', SETTINGS_TOUR, t) }

// ===== 存储位置 =====
const desktopBridge = useDesktopBridge()
const { begin: beginMigrate, update: updateMigrate, end: endMigrate } = useMigrateState()

const storageInfo = ref(null)
const migrateDialog = ref(false)
const migrateTarget = ref('')
const migrateTargetFree = ref(null)
const migrateFiles = ref(true)
const migrating = ref(false)

const isDesktopMode = computed(() => storageInfo.value?.mode === 'desktop' && !!desktopBridge)

let usagePollTimer = null

function stopUsagePoll() {
  if (usagePollTimer) { clearInterval(usagePollTimer); usagePollTimer = null }
}

async function loadStorage() {
  try {
    storageInfo.value = await storageAPI.info()
    // 占用为空或统计已过期时 2s 轮询至新鲜（后端 stale-while-revalidate）
    stopUsagePoll()
    if (storageInfo.value?.usageStale || !storageInfo.value?.usage) {
      usagePollTimer = setInterval(async () => {
        try {
          storageInfo.value = await storageAPI.info()
          if (storageInfo.value?.usage && !storageInfo.value?.usageStale) stopUsagePoll()
        } catch { /* 轮询错误静默 */ }
      }, 2000)
    }
  } catch (e) { toastError(e, { fallback: 'settings.storage.loadFailed' }) }
}

watch(tab, (active) => {
  if (active === 'storage') loadStorage()
  else stopUsagePoll()
})

async function pickTarget() {
  if (!desktopBridge) return
  const res = await desktopBridge.pickDirectory()
  if (res.canceled) return
  if (!res.ok || !res.path) { toastError(res.error, { fallback: 'settings.migrate.pickFailed' }); return }
  migrateTarget.value = res.path
  migrateTargetFree.value = res.freeBytes ?? null
  migrateFiles.value = true
  migrateDialog.value = true
}

async function startMigrate() {
  if (!desktopBridge || !migrateTarget.value) return
  migrating.value = true
  beginMigrate()
  try {
    await desktopBridge.startMigration({ targetDir: migrateTarget.value, migrateFiles: migrateFiles.value })
    // 成功的完成提示与页面刷新由全局进度订阅（app.vue）处理
  } catch (e) {
    endMigrate()
    toastError(e, { fallback: 'settings.migrate.failed' })
  } finally {
    migrating.value = false
    migrateDialog.value = false
    stopUsagePoll()
  }
}

function formatBytes(n) {
  if (!Number.isFinite(n)) return '—'
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} GB`
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(0)} MB`
  if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${n} B`
}

watch(tab, (t) => {
  // 进入 Agent 页总是按当前内容语言重载（幂等）：兜住「先切语言、后进 Agent」的时序
  if (t === 'agents') {
    loadAgentPrompt(selectedAgent.value)
    loadAllSkills()
  }
})

onBeforeUnmount(stopUsagePoll)
</script>

<style scoped>
.settings-page { display: flex; flex-direction: column; height: 100%; background: var(--bg-base); }

.settings-layout { display: flex; flex: 1; min-height: 0; }

.settings-nav {
  width: 220px; flex-shrink: 0; padding: 16px 12px 16px; border-right: 1px solid var(--border);
  display: flex; flex-direction: column; gap: 14px;
}
.nav-group { display: flex; flex-direction: column; gap: 2px; }
.nav-group-label {
  font-size: 11px; font-weight: 650; color: var(--text-3);
  letter-spacing: 0.06em; padding: 8px 12px 4px;
}
.nav-item {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 12px; font-size: 13px; font-weight: 550;
  border: none; border-radius: var(--radius); background: transparent; color: var(--text-1);
  cursor: pointer; transition: all 0.16s var(--ease-out); text-align: left; width: 100%;
}
.nav-item:hover { background: var(--bg-hover); color: var(--text-0); }
.nav-item.active { background: var(--accent-bg); color: var(--accent-text); font-weight: 650; }
.nav-item:focus-visible { outline: none; box-shadow: 0 0 0 3.5px var(--button-focus); }

.settings-content { flex: 1; min-width: 0; min-height: 0; overflow: hidden; }
.settings-scroll { height: 100%; overflow-y: auto; padding: 20px 28px 48px; animation: fadeUp 0.3s var(--ease-out); }
/* 各分组卡片之间的间距（通用页内容语言/外观等） */
.settings-scroll > .card + .card { margin-top: 14px; }
/* 宽屏下内容列限宽居中，两侧留出呼吸空间 */
.settings-scroll > * { max-width: 1080px; margin-left: auto; margin-right: auto; }
.settings-head { margin-bottom: 20px; }
.settings-title { font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
.settings-desc { font-size: 13px; color: var(--text-2); margin-top: 6px; }

/* 莲花快捷配置 */
.quick-card {
  padding: 20px;
  margin-bottom: 16px;
  border: 1.5px solid var(--accent);
}
.quick-card:hover { border-color: var(--accent); }
.quick-card-head { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
.setup-title { font-size: 15px; font-weight: 700; color: var(--text-0); }
.setup-desc { font-size: 12.5px; color: var(--text-2); margin-bottom: 14px; }
.lotus-site-link {
  display: inline-flex; align-items: center; gap: 3px;
  margin-left: 6px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent); text-decoration: none;
  font: inherit;
  font-weight: 600; white-space: nowrap;
  cursor: pointer;
}
.lotus-site-link:hover { text-decoration: underline; }
.lotus-site-link:disabled { opacity: 0.6; cursor: wait; text-decoration: none; }
.lotus-mode-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  margin: 0 0 12px;
  padding: 4px;
  border-radius: 999px;
  background: var(--surface-muted, var(--bg-2));
}
.lotus-mode-tab {
  border: 0;
  background: transparent;
  border-radius: 999px;
  padding: 8px 10px;
  font: 600 12.5px var(--font-body, system-ui, sans-serif);
  color: var(--text-2);
  cursor: pointer;
}
.lotus-mode-tab.on {
  background: var(--surface-raised, var(--bg-1));
  color: var(--text-0);
  box-shadow: var(--shadow-xs);
}
.lotus-mode-hint { margin-bottom: 12px; }
.lotus-username-field {
  display: grid;
  gap: 6px;
  margin-bottom: 12px;
}
.lotus-username-field span {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2);
}
.lotus-quick-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
}
.lotus-quick-row-new { grid-template-columns: auto; justify-content: start; }
.lotus-key-wrap {
  position: relative;
  min-width: 0;
}
.lotus-key-wrap .input {
  width: 100%;
  padding-right: 40px;
}
.lotus-key-toggle {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}
.lotus-key-toggle:hover { color: var(--text-1); background: var(--bg-hover); }
.lotus-account-card {
  margin-top: 12px;
  padding: 14px 14px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg, 12px);
  background: var(--surface-soft, var(--bg-0));
}
.lotus-account-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-0);
  margin-bottom: 10px;
}
.lotus-account-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 6px;
  font-size: 13px;
}
.lotus-account-label {
  min-width: 72px;
  color: var(--text-3);
  font-size: 12px;
}
.lotus-account-warn {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--warning, #b08a45);
}
.lotus-account-filled {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--text-2);
}
.lotus-account-filled :deep(strong) {
  font-weight: 700;
  color: var(--text-0);
}
.lotus-account-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 10px;
  flex-wrap: wrap;
}
.lotus-quick-models {
  margin-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.hqm-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
  font-size: 11px;
  line-height: 1.6;
}
.hqm-label {
  flex-shrink: 0;
  width: 28px;
  font-weight: 600;
  color: var(--text-2);
}
.hqm-provider {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--accent-bg);
  color: var(--accent);
  font-size: 9px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.02em;
}
.hqm-provider-icon { width: 11px; height: 11px; object-fit: contain; border-radius: 2px; }
.hqm-models {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  color: var(--text-3);
}
.hqm-model.is-default { color: var(--text-1); font-weight: 600; }
.hqm-model em {
  font-style: normal;
  margin-left: 4px;
  padding: 0 5px;
  border-radius: 5px;
  font-size: 10px;
  font-weight: 600;
  color: var(--accent-text);
  background: var(--accent-bg);
}

/* 模型标签编辑器（配置弹窗） */
.model-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}
.model-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border: 1px solid var(--border);
  border-radius: 7px;
  font-size: 12px;
  color: var(--text-2);
  background: var(--bg-2);
  cursor: pointer;
  user-select: none;
  transition: border-color .15s, color .15s;
}
.model-chip:hover { border-color: var(--accent); color: var(--text-1); }
.model-chip.is-default { color: var(--text-1); font-weight: 600; border-color: var(--accent); }
.model-chip em {
  font-style: normal;
  padding: 0 5px;
  border-radius: 5px;
  font-size: 10px;
  font-weight: 600;
  color: var(--accent-text);
  background: var(--accent-bg);
}
.model-chip-x {
  display: inline-flex;
  align-items: center;
  padding: 1px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}
.model-chip-x:hover { color: var(--error); background: var(--bg-3); }
.model-add-row { display: flex; gap: 8px; }
.model-add-row .input { flex: 1; }

/* 手动模板 */
.setup-panel { padding: 18px 20px; margin-bottom: 16px; }
.setup-panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 14px;
}
.setup-panel-head.compact { margin-bottom: 12px; }
.template-row { display: flex; flex-wrap: wrap; gap: 8px; }
.template-type-chip {
  min-height: var(--button-height-sm);
  padding: 0 14px;
  border: none;
  border-radius: var(--radius-pill);
  background: var(--button-bg);
  color: var(--text-1);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  transition: all 0.16s var(--ease-out);
}
.template-type-chip:hover { background: var(--button-bg-hover); color: var(--text-0); }
.template-type-chip:focus-visible { outline: none; box-shadow: 0 0 0 3.5px var(--button-focus); }

/* ===== 内容语言选择器（通用 tab） ===== */
.lang-picker { display: flex; gap: 2px; padding: 3px; border-radius: var(--radius-pill); background: var(--overlay-track); }
.lang-option {
  min-height: 30px;
  padding: 0 14px;
  border: none;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  transition: all 0.16s var(--ease-out);
  white-space: nowrap;
}
.lang-option:hover { color: var(--text-0); }
.lang-option.on { background: var(--seg-active-bg); color: var(--text-0); box-shadow: 0 1px 4px rgba(0,0,0,0.1); }
.lang-option:focus-visible { outline: none; box-shadow: 0 0 0 3.5px var(--button-focus); }

/* 按服务类型分组的配置卡 */
.sections { display: flex; flex-direction: column; gap: 16px; }
.svc-group { overflow: hidden; }
.svc-group-head {
  display: flex; align-items: center; gap: 10px;
  padding: 14px 20px;
  border-bottom: 1px solid var(--border);
}
.svc-group-heading { min-width: 0; }
.svc-group-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.svc-group-title { font-size: 14px; font-weight: 700; color: var(--text-0); }
.svc-group-sub { font-size: 11.5px; color: var(--text-3); margin-top: 2px; }
.config-row { display: flex; align-items: center; gap: 12px; padding: 12px 20px; }
.config-row + .config-row { border-top: 1px solid var(--border); }
.provider-badge {
  width: 36px; height: 36px; border-radius: 10px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  font-weight: 700; font-size: 14px; color: var(--on-accent);
  background: var(--accent);
  box-shadow: 0 1px 4px rgba(0,0,0,0.12);
}
.provider-badge[data-provider="openai"] { background: #10a37f; }
.provider-badge[data-provider="gemini"] { background: #4285f4; }
.provider-badge[data-provider="volcengine"] { background: #ff5c39; }
.provider-badge[data-provider="comfyui"] { background: #7c5cff; }
.provider-badge[data-provider="ollama"] { background: #1a1a1a; }
/* 有厂商图标时用中性底，彩色图标直接展示 */
.provider-badge.has-icon { background: var(--bg-2); }
.provider-badge-icon { width: 20px; height: 20px; object-fit: contain; }
.config-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.config-line { display: flex; align-items: center; gap: 8px; min-width: 0; }
.config-name { font-size: 13.5px; font-weight: 650; color: var(--text-0); }
.config-sub { font-size: 11.5px; color: var(--text-3); }
.config-models { display: flex; flex-wrap: wrap; gap: 4px; margin: 3px 0; }
.cfg-model-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 7px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: transparent;
  color: var(--text-2);
  font-size: 10.5px;
  cursor: pointer;
  transition: border-color 0.12s, color 0.12s, background 0.12s;
}
.cfg-model-chip:hover { border-color: var(--accent); color: var(--accent); }
.cfg-model-chip.is-default {
  border-color: var(--accent);
  background: var(--accent-bg);
  color: var(--accent);
  font-weight: 600;
  cursor: default;
}
.cfg-model-star { fill: currentColor; }
.config-empty { font-size: 12px; color: var(--text-3); padding: 14px 20px; }
.banned-body { padding: 12px 20px 16px; display: flex; flex-direction: column; gap: 10px; }
.banned-input { width: 100%; min-height: 150px; resize: vertical; font-size: 13px; line-height: 1.6; }
.banned-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.banned-hint { font-size: 12px; color: var(--text-3); }
.config-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  margin-left: auto;
}
.config-switch { display: inline-flex; flex-shrink: 0; cursor: pointer; align-items: center; }
.config-switch input:focus-visible + .switch { box-shadow: 0 0 0 3.5px var(--button-focus); }
.config-switch .switch {
  width: 34px;
  height: 20px;
}
.config-switch .switch::after {
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
}
.config-switch .switch.on::after { transform: translateX(14px); }
.btn-icon.btn-sm { width: 30px; min-width: 30px; height: 30px; min-height: 30px; }

/* Agent */
.agent-card { overflow: hidden; }
.agent-type-badge {
  width: 36px; height: 36px; border-radius: 10px;
  background: var(--accent-bg); color: var(--accent-text);
  display: flex; align-items: center; justify-content: center;
  font-size: 16px; flex-shrink: 0;
}
.agent-card-body { padding: 16px 18px 18px; display: flex; flex-direction: column; gap: 12px; }
/* tab 头在上，body 不再需要顶边框（头自带 border-bottom） */
.agent-card-foot { display: flex; align-items: center; gap: 8px; padding-top: 4px; }

/* Agent 右侧子 tab（System Prompt / Skills）：作为卡片头，与卡片同宽，不再单独悬浮 */
.agent-pane-tabs {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--border);
}
.agent-pane-tabs-wrap .agent-pane-tabs { border-bottom: 1px solid var(--border); }
.agent-pane-tabs-wrap { padding: 0; margin-bottom: 14px; overflow: hidden; }
.agent-pane-tabs-nav {
  display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; padding: 3px;
  background: var(--bg-1); border: 1px solid var(--border); border-radius: 10px;
}
.agent-pane-tab {
  padding: 5px 18px; border: none; border-radius: 7px;
  background: transparent; color: var(--text-2);
  font: 600 12px var(--font-body); cursor: pointer;
  white-space: nowrap; text-align: center;
  transition: background 0.15s, color 0.15s;
}
.agent-pane-tab:hover { color: var(--text-0); }
.agent-pane-tab.active { background: var(--accent-bg); color: var(--accent-text); }

/* Agent 编辑语言跟随提示（卡片头右侧只读说明，切换请到「通用」页） */
.agent-lang-follow { font-size: 11px; }

/* 「跟随中文」回退提示 */
.agent-fallback-tag {
  margin-left: 6px;
  background: var(--bg-2); color: var(--text-3);
  font-size: 10px; font-weight: 500;
}

/* 编辑器尽量占满剩余视口高度，仍可手动拖拽 */
.agent-prompt-input { min-height: max(320px, calc(100vh - 340px)); resize: vertical; }
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.comfyui-layout .skills-head-copy { min-width: 0; }
.comfyui-head-desc {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--text-3);
  line-height: 1.5;
}
.comfyui-kind-badge {
  background: color-mix(in srgb, #7c5cff 18%, var(--bg-2));
  color: #7c5cff;
}
.comfyui-soon {
  font-size: 9px !important;
  letter-spacing: 0.02em;
}
.comfyui-reserve {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 18px 20px;
  margin-bottom: 14px;
  border: 1px dashed color-mix(in srgb, #7c5cff 40%, var(--border));
  background: color-mix(in srgb, #7c5cff 6%, var(--bg-1));
}
.comfyui-reserve-icon {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, #7c5cff 16%, var(--bg-2));
  color: #7c5cff;
}
.comfyui-reserve-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-0);
}
.comfyui-reserve-desc,
.comfyui-reserve-note {
  margin: 0;
  font-size: 12px;
  color: var(--text-2);
  line-height: 1.55;
}
.comfyui-reserve-note { color: var(--text-3); }
.comfyui-panel {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.comfyui-meta {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 20px;
  border-bottom: 1px solid var(--border);
}
.comfyui-meta-main { flex: 1; min-width: 0; }
.comfyui-meta-line {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.comfyui-meta-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-0);
}
.comfyui-meta-path {
  margin-top: 4px;
  font-size: 11.5px;
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.comfyui-import {
  flex-shrink: 0;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.comfyui-section {
  padding: 14px 20px 0;
}
.comfyui-section-label {
  font-size: 11.5px;
  font-weight: 650;
  color: var(--text-2);
  margin-bottom: 8px;
  letter-spacing: 0.02em;
}
.comfyui-node-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.comfyui-node-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg-2);
  min-width: 0;
}
.comfyui-node-key {
  font-size: 10.5px;
  font-weight: 650;
  color: var(--text-3);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.comfyui-node-val {
  font-size: 13px;
  font-weight: 650;
  color: var(--text-0);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.comfyui-alert {
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--error) 35%, var(--border));
  background: var(--error-bg, color-mix(in srgb, var(--error) 10%, transparent));
  color: var(--error);
  font-size: 12px;
  line-height: 1.5;
}
.comfyui-alert.is-muted {
  border-color: var(--border);
  background: var(--bg-2);
  color: var(--text-3);
}
.comfyui-editor { padding-bottom: 0; }
.comfyui-json {
  width: 100%;
  min-height: max(280px, calc(100vh - 460px));
  resize: vertical;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
  border-radius: 10px;
}
.comfyui-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 20px;
  border-top: 1px solid var(--border);
  margin-top: 14px;
  background: var(--bg-1);
}
.comfyui-foot-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}
.comfyui-hint {
  margin: 0;
  padding: 0 20px 16px;
  font-size: 11.5px;
  color: var(--text-3);
  line-height: 1.55;
}
@media (max-width: 900px) {
  .comfyui-node-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .comfyui-meta { flex-wrap: wrap; }
  .comfyui-import { margin-left: auto; }
}
.skill-content-input { min-height: max(300px, calc(100vh - 420px)); resize: vertical; }

/* Skills 布局 */
.skills-layout { display: flex; height: 100%; overflow: hidden; }
.skills-agent-list {
  width: 210px; flex-shrink: 0; border-right: 1px solid var(--border);
  display: flex; flex-direction: column; gap: 4px;
  overflow-y: auto; padding: 20px 10px 16px;  /* 顶 padding 与右侧标题行起点对齐 */
}
.skills-agent-title {
  font-size: 11px; font-weight: 650; letter-spacing: 0.06em;
  color: var(--text-3); padding: 8px 10px 4px;
}
.skills-agent-item {
  display: flex; align-items: center; gap: 8px;
  padding: 7px 10px; font-size: 13px; font-weight: 550; cursor: pointer;
  border: none; border-radius: var(--radius); background: transparent; color: var(--text-1);
  transition: all 0.16s var(--ease-out); width: 100%; text-align: left;
}
.skills-agent-item:hover { background: var(--bg-hover); color: var(--text-0); }
.skills-agent-item.active { background: var(--accent-bg); color: var(--accent-text); font-weight: 650; }
.skills-agent-item:focus-visible { outline: none; box-shadow: 0 0 0 3.5px var(--button-focus); }
.skills-agent-item .agent-type-badge { width: 26px; height: 26px; border-radius: 8px; font-size: 13px; }
.skills-agent-label { flex: 1; min-width: 0; }
.skill-count-badge {
  font-size: 10px; font-weight: 700; font-family: var(--font-mono);
  background: var(--bg-active); color: var(--text-2);
  padding: 1px 6px; border-radius: 99px;
}
.skills-agent-item.active .skill-count-badge { background: var(--accent-bg); color: var(--accent-text); }
.skills-main { flex: 1; min-width: 0; }
.skills-head {
  display: flex;
  align-items: flex-start;   /* 以标题块顶部为基线，徽章/按钮对齐标题第一行 */
  gap: 12px;
}
.skills-head .settings-title { line-height: 26px; }
.skills-head .btn { margin-top: -2px; }  /* 视觉上与标题第一行居中（按钮比标题行高） */
.skills-head-badge { width: 32px; height: 32px; font-size: 16px; }
.skills-head-copy { min-width: 0; }
.skills-empty { padding: 48px 24px; text-align: center; }
.skills-empty-icon {
  width: 56px; height: 56px; border-radius: 16px; margin: 0 auto 12px;
  background: var(--accent-bg); color: var(--accent-text);
  display: flex; align-items: center; justify-content: center;
}
.skills-empty-title { font-size: 14px; font-weight: 650; color: var(--text-0); }
.skills-empty-desc { font-size: 12px; color: var(--text-3); margin-top: 4px; }

/* Skill */
.skill-list { display: flex; flex-direction: column; gap: 10px; }
.skill-card { overflow: hidden; }
.skill-card-head { display: flex; align-items: center; gap: 10px; padding: 12px 16px; cursor: pointer; transition: background 0.15s; }
.skill-card-head:hover { background: var(--bg-hover); }
.skill-card-body { padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 10px; border-top: 1px solid var(--border); }
.skill-card-foot { display: flex; align-items: center; gap: 8px; }

/* Shared */
.field { display: flex; flex-direction: column; gap: 5px; }
.field-label { font-size: 12px; font-weight: 550; color: var(--text-1); }
.field-hint { font-size: 11px; color: var(--text-3); margin-top: 2px; }
.required { color: var(--error); }
.field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }

/* Dialogs */
.config-dialog { width: min(720px, calc(100vw - 40px)); }
.config-dialog-body { display: flex; flex-direction: column; gap: 14px; }
.skill-dialog { width: min(440px, calc(100vw - 32px)); }
.skill-dialog-body { display: flex; flex-direction: column; gap: 12px; }
.dialog-sub { margin-top: 4px; font-size: 12px; color: var(--text-2); }
.test-draft-btn { margin-right: auto; }
.preset-picker { display: flex; flex-wrap: wrap; gap: 8px; }
.preset-pill {
  min-height: var(--button-height-sm);
  padding: 0 14px;
  border: none;
  border-radius: var(--radius-pill);
  background: var(--button-bg);
  color: var(--text-1);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  transition: all 0.16s var(--ease-out);
}
.preset-pill:hover { background: var(--button-bg-hover); color: var(--text-0); }
.preset-pill:focus-visible { outline: none; box-shadow: 0 0 0 3.5px var(--button-focus); }
.test-result {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-radius: var(--radius-lg);
  padding: 12px 14px;
  border: 1px solid var(--border);
  background: var(--bg-0);
}
.test-result.ok { border-color: var(--success); background: var(--success-bg); }
.test-result.bad { border-color: var(--error); background: var(--error-bg); }
.test-result-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-1);
}
.test-result-url,
.test-result-preview {
  font-size: 11px;
  color: var(--text-2);
  word-break: break-all;
}

/* 存储位置 */
.storage-breakdown {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 2px;
}
.migrate-warn {
  color: var(--error);
}

@media (max-width: 768px) {
  .settings-page {
    background:
      radial-gradient(120% 60% at 50% -10%, color-mix(in srgb, var(--accent-bg) 55%, transparent), transparent 58%),
      var(--bg-base);
  }
  .settings-layout { flex-direction: column; }
  .settings-nav {
    position: sticky;
    top: 0;
    z-index: 8;
    width: 100%;
    flex-direction: row;
    gap: 0;
    margin: 0;
    padding: 10px 12px;
    border-right: 0;
    border-bottom: 1px solid color-mix(in srgb, var(--border) 80%, transparent);
    background: color-mix(in srgb, var(--panel-bg, var(--bg-1)) 88%, transparent);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
  }
  .settings-nav::-webkit-scrollbar { display: none; }
  .nav-group {
    flex-direction: row;
    gap: 6px;
    padding: 3px;
    border-radius: 999px;
    background: var(--surface-muted, var(--overlay-track));
  }
  .nav-group-label { display: none; }
  .nav-item {
    width: auto;
    white-space: nowrap;
    flex-shrink: 0;
    gap: 6px;
    min-height: 34px;
    padding: 0 12px;
    border-radius: 999px;
    font-size: 12.5px;
    font-weight: 650;
  }
  .nav-item.active {
    background: var(--surface-raised, var(--bg-1));
    color: var(--text-0);
    box-shadow: var(--shadow-xs, 0 1px 3px rgba(20, 17, 12, 0.08));
  }
  .settings-content {
    overflow: auto;
    -webkit-overflow-scrolling: touch;
  }
  .settings-scroll {
    height: auto;
    overflow: visible;
    padding: 14px 12px max(88px, calc(64px + env(safe-area-inset-bottom)));
  }
  .settings-scroll > .card + .card { margin-top: 12px; }
  .settings-head { margin-bottom: 14px; }
  .settings-title {
    font-size: 20px;
    letter-spacing: -0.03em;
  }
  .settings-desc {
    margin-top: 4px;
    font-size: 12.5px;
    line-height: 1.55;
  }

  .quick-card,
  .setup-panel,
  .svc-group,
  .lotus-account-card,
  .skill-card {
    border-radius: 16px;
    box-shadow: 0 1px 0 rgba(20, 17, 12, 0.03);
  }
  .quick-card {
    padding: 16px;
    margin-bottom: 12px;
  }
  .setup-panel { padding: 14px 16px; }
  .setup-panel-head {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }
  .lotus-mode-tabs {
    gap: 4px;
    padding: 3px;
    border-radius: 14px;
  }
  .lotus-mode-tab {
    padding: 10px 8px;
    border-radius: 12px;
    white-space: normal;
    line-height: 1.25;
  }
  .lotus-quick-row,
  .lotus-quick-row-new {
    grid-template-columns: 1fr;
  }
  .lotus-quick-row .btn-primary,
  .lotus-quick-row-new .btn-primary {
    width: 100%;
    justify-content: center;
    min-height: 40px;
  }
  .lotus-account-card { padding: 14px; }
  .lotus-account-row {
    flex-wrap: wrap;
    gap: 4px 10px;
  }
  .lotus-account-label { min-width: 64px; }
  .lotus-account-actions {
    gap: 8px;
  }
  .lotus-account-actions .btn,
  .lotus-account-actions .lotus-site-link {
    min-height: 34px;
  }
  .hqm-row {
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    padding: 8px 0;
    border-top: 1px dashed var(--border);
  }
  .hqm-row:first-child { border-top: 0; padding-top: 0; }

  .svc-group-head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      "heading badge"
      "add add";
    align-items: start;
    gap: 8px 10px;
    padding: 12px 14px;
  }
  .svc-group-heading { grid-area: heading; }
  .svc-group-head > .tag { grid-area: badge; justify-self: end; align-self: start; }
  .svc-group-head > .btn {
    grid-area: add;
    width: 100%;
    margin-left: 0 !important;
    justify-content: center;
  }
  .svc-group-actions {
    width: 100%;
    justify-content: stretch;
  }
  .svc-group-actions .btn {
    flex: 1;
    justify-content: center;
  }
  .svc-group-head,
  .config-row,
  .config-empty {
    padding-left: 14px;
    padding-right: 14px;
  }
  .config-row {
    display: grid;
    grid-template-columns: 36px minmax(0, 1fr);
    grid-template-areas:
      "badge main"
      "actions actions";
    align-items: start;
    gap: 10px 12px;
    padding-top: 12px;
    padding-bottom: 12px;
  }
  .config-row > .provider-badge { grid-area: badge; }
  .config-row > .config-main { grid-area: main; flex: none; min-width: 0; }
  .config-row > .config-actions,
  .config-row > .lang-picker {
    grid-area: actions;
    width: 100%;
    margin-left: 0;
  }
  .config-row > .config-actions {
    padding-top: 8px;
    border-top: 1px dashed var(--border);
    justify-content: flex-end;
    gap: 8px;
  }
  .config-line {
    flex-wrap: wrap;
    row-gap: 4px;
  }
  .config-name {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .lang-picker {
    width: 100%;
    max-width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
  }
  .lang-picker::-webkit-scrollbar { display: none; }
  .lang-option {
    flex: 1 0 auto;
    min-height: 32px;
    padding: 0 12px;
  }
  .field-row { grid-template-columns: 1fr; }
  .template-row { gap: 6px; }
  .template-type-chip { flex: 1 1 calc(50% - 6px); justify-content: center; }

  .skills-layout {
    flex-direction: column;
    height: auto;
    min-height: 0;
    overflow: visible;
    gap: 0;
  }
  .skills-agent-list {
    position: sticky;
    top: 54px;
    z-index: 6;
    width: 100%;
    flex-direction: row;
    gap: 6px;
    border-right: 0;
    border-bottom: 1px solid var(--border);
    overflow-x: auto;
    padding: 8px 12px;
    background: color-mix(in srgb, var(--panel-bg, var(--bg-1)) 92%, transparent);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
  }
  .skills-agent-list::-webkit-scrollbar { display: none; }
  .skills-agent-title { display: none; }
  .skills-agent-item {
    width: auto;
    white-space: nowrap;
    flex-shrink: 0;
    min-height: 34px;
    padding: 0 12px;
    border-radius: 999px;
    background: var(--surface-muted, var(--bg-2));
  }
  .skills-agent-item.active {
    box-shadow: var(--shadow-xs, 0 1px 3px rgba(20, 17, 12, 0.08));
  }
  .skills-main.settings-scroll { padding-top: 12px; }
  .skills-head {
    flex-wrap: wrap;
    gap: 10px;
  }
  .skills-head .btn {
    margin-left: 0;
    margin-top: 0;
    width: 100%;
    justify-content: center;
  }
  .skill-card-head {
    padding: 12px 14px;
    gap: 8px;
  }
  .skill-card-body { padding: 12px 14px 14px; }
  .skill-card-foot {
    flex-wrap: wrap;
  }
  .skill-card-foot .btn {
    flex: 1 1 auto;
    justify-content: center;
  }
  .agent-pane-tabs {
    flex-wrap: nowrap;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    gap: 4px;
    padding-bottom: 2px;
  }
  .agent-pane-tab {
    flex-shrink: 0;
    padding: 8px 12px;
    border-radius: 999px;
  }
  .agent-prompt-input,
  .skill-content-input { min-height: 220px; font-size: 16px; }

  .comfyui-node-grid { grid-template-columns: 1fr 1fr; }
  .comfyui-meta,
  .comfyui-section,
  .comfyui-foot,
  .comfyui-hint {
    padding-left: 14px;
    padding-right: 14px;
  }
  .comfyui-foot {
    flex-direction: column;
    align-items: stretch;
  }
  .comfyui-foot-left { width: 100%; }
  .comfyui-foot .btn { width: 100%; justify-content: center; }

  .config-dialog,
  .skill-dialog {
    width: calc(100vw - 16px);
    max-height: calc(100dvh - 16px);
    border-radius: 16px;
  }
  .dialog-foot {
    flex-wrap: wrap;
    gap: 8px;
  }
  .dialog-foot .btn {
    flex: 1 1 calc(50% - 8px);
    justify-content: center;
  }
}
</style>
