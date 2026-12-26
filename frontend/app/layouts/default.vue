<template>
  <div class="shell">
    <!-- Header -->
    <header class="header">
      <div class="header-left">
        <button class="brand" @click="navigateTo('/')">
          <div class="brand-mark">
            <img v-if="showBrandImage" :src="brandLogo" alt="莲花短剧" class="brand-logo" @error="showBrandImage = false" />
            <span v-else class="brand-fallback">莲</span>
          </div>
          <div class="brand-text">
            <span class="brand-name">莲花短剧</span>
            <span class="brand-sub">Lotus Shorts</span>
          </div>
        </button>
      </div>

      <nav class="header-nav">
        <NuxtLink to="/app" class="nav-link" :class="{ active: isProjectsNavActive }">
          <LayoutGrid :size="15" :stroke-width="1.8" />
          <span>{{ t('layout.nav.projects') }}</span>
        </NuxtLink>
        <a href="/canvas/" class="nav-link" :class="{ active: isCanvasNavActive }">
          <Workflow :size="15" :stroke-width="1.8" />
          <span>{{ t('layout.nav.canvas') }}</span>
        </a>
        <NuxtLink to="/settings" class="nav-link" :class="{ active: route.path === '/settings' }">
          <Settings :size="15" :stroke-width="1.8" />
          <span>{{ t('layout.nav.settings') }}</span>
        </NuxtLink>
        <NuxtLink
          v-if="showAdminNav"
          to="/admin"
          class="nav-link"
          :class="{ active: route.path === '/admin' || route.path.startsWith('/admin/') }"
        >
          <Shield :size="15" :stroke-width="1.8" />
          <span>{{ t('layout.nav.admin') }}</span>
        </NuxtLink>
      </nav>

      <div class="header-right">
        <button
          type="button"
          class="help-toggle"
          :aria-label="t('layout.help')"
          :title="t('layout.help')"
          @click="openGuideVideo"
        >
          <CircleHelp :size="15" :stroke-width="1.8" />
        </button>
        <ThemeToggle />
        <LocaleSwitcher />
        <div v-if="auth.isSaas.value && auth.user.value" class="user-chip user-chip-desktop">
          <span class="user-name">{{ auth.user.value.display_name || auth.user.value.username }}</span>
          <button
            v-if="balance.hasAccount.value && balance.balanceUsd.value != null"
            type="button"
            class="user-balance"
            :class="{ 'is-low': balance.balanceUsd.value < 0.5 }"
            :title="`账户余额 $${Number(balance.balanceUsd.value).toFixed(4)}（点击去充值）`"
            @click="onGoRecharge"
          >
            <RefreshCw v-if="balance.loading.value" :size="11" class="animate-spin" />
            <Wallet v-else :size="11" :stroke-width="2" />
            <span class="mono">${{ Number(balance.balanceUsd.value).toFixed(2) }}</span>
          </button>
          <span v-if="auth.user.value.role === 'admin'" class="user-role">{{ t('layout.user.admin') }}</span>
          <button type="button" class="btn btn-ghost user-logout" @click="onLogout">{{ t('layout.user.logout') }}</button>
        </div>
        <span v-if="auth.isSaas.value && auth.user.value" class="user-menu-mobile">
          <AppMenu
            v-model:open="userMenuOpen"
            placement="bottom-end"
            :min-width="148"
          >
            <template #trigger>
              <button
                type="button"
                class="user-chip user-chip-trigger"
                :aria-label="auth.user.value.display_name || auth.user.value.username"
                :aria-expanded="userMenuOpen"
              >
                <span class="user-name">{{ auth.user.value.display_name || auth.user.value.username }}</span>
                <ChevronDown :size="13" :stroke-width="2" class="user-chip-caret" />
              </button>
            </template>
            <AppMenuItem
              v-if="balance.hasAccount.value && balance.balanceUsd.value != null"
              @click="onGoRechargeFromMenu"
            >
              余额 ${{ Number(balance.balanceUsd.value).toFixed(2) }} · 去充值
            </AppMenuItem>
            <AppMenuItem danger @click="onLogoutFromMenu">{{ t('layout.user.logout') }}</AppMenuItem>
          </AppMenu>
        </span>
      </div>
    </header>

    <GuideVideoDialog ref="guideDialogRef" />

    <!-- AI 服务未配置引导横幅(缺任一类型即提示) -->
    <div v-if="missingConfigLabels.length" class="config-banner">
      <TriangleAlert :size="14" :stroke-width="1.8" />
      <span>{{ t('layout.banner.missing', { types: missingConfigLabels.join(t('common.listJoin')) }) }}</span>
      <NuxtLink to="/settings" class="config-banner-link">{{ t('layout.banner.goSettings') }}</NuxtLink>
    </div>

    <main class="content">
      <slot />
    </main>

    <footer class="app-footer">
      <span>{{ t('layout.footer.copyright', { year: copyrightYear }) }}</span>
      <span class="footer-sep" aria-hidden="true">·</span>
      <nav class="footer-links" :aria-label="t('layout.footer.linksLabel')">
        <a
          v-for="link in footerLinks"
          :key="link.href"
          class="footer-link"
          :href="link.href"
          target="_blank"
          rel="noopener noreferrer"
        >{{ link.label }}</a>
      </nav>
    </footer>
  </div>
</template>

<script setup>
import { ChevronDown, CircleHelp, LayoutGrid, RefreshCw, Settings, Shield, TriangleAlert, Wallet, Workflow } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import { aiConfigAPI } from '~/composables/useApi'
import { useRealApiBalance } from '~/composables/useRealApiBalance'
import { openRealApiRecharge } from '~/composables/useErrorNotice'
import brandLogo from '~/assets/brand-logo.png'
import AppMenu from '~/components/AppMenu.vue'
import AppMenuItem from '~/components/AppMenuItem.vue'
import GuideVideoDialog from '~/components/GuideVideoDialog.vue'

const { t, locale } = useI18n()
const route = useRoute()
const auth = useAuth()
const balance = useRealApiBalance()
/** 仅已登录且 role=admin 时露出；桌面独立版普通使用不显示 */
const showAdminNav = computed(() => auth.isLoggedIn.value && auth.user.value?.role === 'admin')
/** 项目列表、剧详情 /drama/:id 都算「项目」导航 */
const isProjectsNavActive = computed(() => {
  const p = route.path
  return p === '/app' || p.startsWith('/app/') || p === '/drama' || p.startsWith('/drama/')
})
const isCanvasNavActive = computed(() => {
  const p = route.path
  return p === '/canvas' || p.startsWith('/canvas/')
})
const showBrandImage = ref(true)
const copyrightYear = new Date().getFullYear()
const guideDialogRef = ref(null)
const userMenuOpen = ref(false)
const footerLinks = computed(() => [
  { label: t('layout.footer.realApi'), href: 'https://real-api.yunfm.cn' },
  { label: t('layout.footer.lotusGrowth'), href: 'https://lotus.yunfm.cn' },
])

function openGuideVideo() {
  guideDialogRef.value?.open({ tryAutoplay: true })
}

function onLogout() {
  balance.resetBalanceCache()
  auth.logout()
  navigateTo('/')
}

const onWindowFocusRefreshBalance = () => {
  if (auth.user.value) void balance.refreshBalance(false)
}
watch(() => auth.user.value?.id, (uid) => {
  if (uid) void balance.refreshBalance(true)
  else balance.resetBalanceCache()
}, { immediate: true })
onMounted(() => {
  window.addEventListener('focus', onWindowFocusRefreshBalance)
})
onUnmounted(() => {
  window.removeEventListener('focus', onWindowFocusRefreshBalance)
})

function onLogoutFromMenu() {
  userMenuOpen.value = false
  onLogout()
}

function onGoRecharge() {
  void openRealApiRecharge()
}

function onGoRechargeFromMenu() {
  userMenuOpen.value = false
  void openRealApiRecharge()
}

// 渲染时求值，语言切换即时生效（不能模块级常量固化）
const SERVICE_TYPE_LABELS = computed(() => ({
  text: t('common.serviceType.text'),
  image: t('common.serviceType.image'),
  video: t('common.serviceType.video'),
}))
const missingConfigLabels = ref([])
const { tick: aiConfigBannerTick } = useAiConfigBanner()

function isConfigActive(c) {
  return c?.is_active === true || c?.is_active === 1 || c?.is_active === '1'
}

async function checkAiConfigs() {
  try {
    const configs = await aiConfigAPI.list()
    const labels = SERVICE_TYPE_LABELS.value
    missingConfigLabels.value = Object.entries(labels)
      .filter(([type]) => !configs.some(c => c.service_type === type && isConfigActive(c)))
      .map(([, label]) => label)
  } catch { /* 配置检查失败不阻塞页面 */ }
}

onMounted(checkAiConfigs)
// 设置页保存配置后返回时重新检查(布局跨页面复用,onMounted 只触发一次)
watch(() => route.path, checkAiConfigs)
// 设置页写入配置后即时刷新横幅（同页不换路由）
watch(aiConfigBannerTick, checkAiConfigs)
// 切换界面语言时横幅中已拼接的类型文案需要重算
watch(locale, checkAiConfigs)
</script>

<style scoped>
.shell {
  display: flex; flex-direction: column;
  height: 100vh; height: 100dvh; overflow: hidden;
  background: transparent;
}

/* === Header === */
.header {
  display: flex; align-items: center;
  height: 60px; flex-shrink: 0;
  padding: 0 24px;
  gap: 32px;
  background: var(--header-bg);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  border-bottom: 1px solid var(--border);
  position: relative; z-index: 10;
}

.header-left { display: flex; align-items: center; flex-shrink: 0; }

.brand {
  display: flex; align-items: center; gap: 11px;
  background: transparent; border: none; cursor: pointer; padding: 4px 8px 4px 4px;
  text-decoration: none; border-radius: var(--radius);
  transition: background 0.18s var(--ease-out);
  flex-shrink: 0;
}
.brand:hover { background: var(--bg-hover); }
.brand:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3.5px var(--button-focus);
}
.brand-mark {
  width: 40px; height: 40px;
  display: flex; align-items: center; justify-content: center;
  border-radius: 10px;
  overflow: hidden;
  flex-shrink: 0;
}
.brand-logo {
  width: 40px;
  height: 40px;
  object-fit: contain;
  display: block;
}
.brand-fallback {
  font-size: 15px;
  font-weight: 700;
  color: var(--text-0);
  line-height: 1;
}
.brand-text { display: flex; flex-direction: column; align-items: flex-start; line-height: 1.15; }
.brand-name {
  font-size: 15px; font-weight: 700;
  /* 品牌字标：陶土金渐变 */
  background: var(--accent-gradient);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  letter-spacing: -0.01em;
  white-space: nowrap;
}
.brand-sub {
  font-size: 10px; font-weight: 400;
  color: var(--text-3); margin-top: 1px;
  letter-spacing: 0.04em;
}

/* Nav — pill segmented group */
.header-nav {
  display: flex; gap: 2px;
  padding: 3px;
  border-radius: var(--radius-pill);
  background: var(--overlay-track);
}

/* Header 右侧 — 语言切换器 / 用户 */
.header-right {
  margin-left: auto;
  display: flex; align-items: center; gap: 8px;
  flex-shrink: 0;
}
.help-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--text-2);
  cursor: pointer;
  transition: all 0.18s var(--ease-out);
  line-height: 1;
}
.help-toggle:hover { color: var(--text-0); background: var(--bg-hover); }
.help-toggle:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3.5px var(--button-focus);
}
.user-chip {
  display: flex; align-items: center; gap: 8px;
  margin-left: 4px;
  padding: 4px 4px 4px 12px;
  border-radius: var(--radius-pill);
  background: var(--overlay-track);
}
.user-menu-mobile { display: none; margin-left: 4px; }
.user-chip-trigger {
  border: none;
  cursor: pointer;
  padding: 6px 10px;
  margin-left: 0;
  gap: 4px;
  color: inherit;
  font: inherit;
}
.user-chip-trigger:hover { background: var(--bg-hover); }
.user-chip-caret { color: var(--text-3); flex-shrink: 0; }
.user-name {
  font-size: 12.5px; font-weight: 600; color: var(--text-1);
  max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.user-role {
  font-size: 10.5px; font-weight: 600; color: var(--accent-text);
  padding: 2px 7px; border-radius: var(--radius-pill);
  background: var(--accent-bg);
}
.user-logout {
  height: 28px !important;
  padding: 0 10px !important;
  font-size: 12px !important;
}
.user-balance {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--accent) 32%, var(--border));
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease;
}
.user-balance:hover {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent-bg) 80%, var(--surface-raised));
}
.user-balance.is-low {
  border-color: color-mix(in srgb, #d97706 45%, var(--border));
  background: color-mix(in srgb, #f59e0b 14%, var(--surface-raised));
  color: #b45309;
}
.animate-spin { animation: balance-spin 1s linear infinite; }
@keyframes balance-spin { to { transform: rotate(360deg); } }
.nav-link {
  display: flex; align-items: center; gap: 6px;
  min-height: 32px;
  padding: 0 16px; border-radius: var(--radius-pill);
  font-size: 13px; font-weight: 600;
  color: var(--text-2); text-decoration: none;
  transition: all 0.18s var(--ease-out);
  border: none;
  line-height: 1;
}
.nav-link:hover { color: var(--text-0); }
.nav-link.active {
  background: var(--seg-active-bg);
  color: var(--text-0);
  box-shadow: 0 1px 4px rgba(0,0,0,0.1);
}
.nav-link:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3.5px var(--button-focus);
}

/* Config banner — AI 服务未配置引导 */
.config-banner {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 24px; flex-shrink: 0;
  font-size: 12.5px; color: var(--warn-text);
  background: var(--warn-bg);
  border-bottom: 1px solid var(--warn-border);
  position: relative; z-index: 9;
}
.config-banner-link {
  margin-left: auto;
  font-size: 12.5px; font-weight: 600;
  color: var(--warn-link); text-decoration: none;
  padding: 2px 10px; border-radius: var(--radius-pill);
  border: 1px solid var(--warn-border);
  transition: all 0.18s var(--ease-out);
  line-height: 1.6;
}
.config-banner-link:hover { background: var(--warn-link-hover-bg); color: var(--warn-text); }

/* Content */
.content { flex: 1; overflow: hidden; display: flex; flex-direction: column; }

.app-footer {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  height: 36px;
  padding: 0 24px;
  border-top: 1px solid var(--border);
  background: var(--header-bg);
  font-size: 11.5px;
  color: var(--text-3);
  letter-spacing: 0.02em;
  user-select: none;
}
.footer-sep { opacity: 0.55; }
.footer-links {
  display: flex;
  align-items: center;
  gap: 12px;
}
.footer-link {
  color: var(--text-3);
  text-decoration: none;
  transition: color 0.18s var(--ease-out);
}
.footer-link:hover { color: var(--text-1); }
.footer-link:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3.5px var(--button-focus);
  border-radius: 4px;
}

@media (max-width: 768px) {
  .header {
    height: auto;
    min-height: 52px;
    flex-wrap: wrap;
    align-items: center;
    padding: max(8px, env(safe-area-inset-top)) 10px 8px;
    gap: 8px 6px;
  }
  .brand { gap: 8px; padding: 2px 4px; }
  .brand-sub { display: none; }
  /* 导航独占第二行；品牌与右侧操作保持同一行 */
  .header-nav {
    order: 3;
    flex: 1 0 100%;
    width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }
  .nav-link { flex-shrink: 0; padding: 0 12px; }
  .header-right { gap: 2px; }
  .header-right :deep(.locale-current) { display: none; }
  .header-right :deep(.locale-trigger) {
    width: 32px;
    min-width: 32px;
    padding: 0;
    justify-content: center;
  }
  .user-chip-desktop { display: none; }
  .user-menu-mobile { display: inline-flex; }
  .user-chip-trigger {
    margin-left: 2px;
    padding: 6px 8px;
    gap: 2px;
    min-width: 0;
  }
  .user-name { max-width: 72px; }
  .user-role { display: none; }
  .config-banner {
    flex-wrap: wrap;
    padding: 8px 12px;
    line-height: 1.45;
  }
  .config-banner-link { margin-left: 0; }
  .app-footer {
    height: auto;
    flex-wrap: wrap;
    justify-content: center;
    row-gap: 2px;
    padding: 8px 12px max(8px, env(safe-area-inset-bottom));
    text-align: center;
  }
}

@media (max-width: 420px) {
  .user-name { max-width: 56px; }
}
</style>
