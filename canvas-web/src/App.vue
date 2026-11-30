<script setup>
import { onMounted } from "vue"
import { NConfigProvider } from "naive-ui"
import NaiveProvider from "@/components/common/NaiveProvider/index.vue"
import { useTheme } from "@/composables/useTheme"
import { useLocale } from "@/composables/useLocale"
import { syncSettingsMirror } from "@/api/canvasServer.js"
import { bridgeLotusAiConfigs } from "@/lotus/bridge.js"
import { ensureLotusSession } from "@/lotus/session.js"

const { theme, themeOverrides, isDark } = useTheme()
const { naiveLocale, naiveDateLocale } = useLocale()

// 延用莲花登录态 → 设置镜像 → Real-API / 渠道桥接
onMounted(async () => {
  const ok = await ensureLotusSession()
  if (!ok) return
  syncSettingsMirror()
    .catch(() => {})
    .finally(() => {
      bridgeLotusAiConfigs().catch(() => {})
    })
})
</script>

<template>
  <n-config-provider
    class="app-container"
    :class="{ 'dark-mode': isDark }"
    :theme="theme"
    :theme-overrides="themeOverrides"
    :locale="naiveLocale"
    :date-locale="naiveDateLocale"
  >
    <NaiveProvider>
      <router-view />
    </NaiveProvider>
  </n-config-provider>
</template>

<style scoped>
.app-container {
  height: 100vh;
  width: 100vw;
  background: var(--cf-bg-page);
  color: var(--cf-text-primary);
  font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'SF Pro Display', 'Helvetica Neue', Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  transition: all 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94);
  overflow: hidden;
  position: relative;
}

.app-container.dark-mode {
  background: var(--cf-bg-page);
  color: var(--cf-text-primary);
}

::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}

::-webkit-scrollbar-track {
  background: transparent;
}

::-webkit-scrollbar-thumb {
  background: var(--cf-border);
  border-radius: 4px;
}

::-webkit-scrollbar-thumb:hover {
  background: var(--cf-border-strong);
}
</style>

<style>
/* 画布上手引导（driver.js） */
.lotus-canvas-tour-popover {
  background: var(--cf-bg-elevated) !important;
  color: var(--cf-text-primary) !important;
  border: 1px solid var(--cf-border) !important;
  border-radius: 14px !important;
  box-shadow: var(--cf-shadow-lg) !important;
  max-width: 360px;
}
.lotus-canvas-tour-popover .driver-popover-title {
  color: var(--cf-text-primary) !important;
  font: 700 14px/1.35 inherit !important;
}
.lotus-canvas-tour-popover .driver-popover-description {
  color: var(--cf-text-secondary) !important;
  font: 400 12.5px/1.65 inherit !important;
}
.lotus-canvas-tour-popover .driver-popover-progress-text {
  color: var(--cf-text-tertiary) !important;
  font-size: 10.5px !important;
}
.lotus-canvas-tour-popover .driver-popover-navigation-btns button {
  background: var(--cf-bg-subtle) !important;
  color: var(--cf-text-primary) !important;
  border: none !important;
  border-radius: 999px !important;
  padding: 5px 14px !important;
  font: 600 12px inherit !important;
  text-shadow: none !important;
  cursor: pointer;
}
.lotus-canvas-tour-popover .driver-popover-navigation-btns button.driver-popover-next-btn,
.lotus-canvas-tour-popover .driver-popover-navigation-btns button.driver-popover-done-btn {
  background: var(--cf-brand) !important;
  color: #fff !important;
}
.lotus-canvas-tour-popover .driver-popover-footer {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.lotus-canvas-tour-popover .lotus-tour-skip,
.lotus-canvas-tour-popover .driver-popover-close-btn.lotus-tour-skip {
  position: static !important;
  margin-right: auto;
  background: transparent !important;
  color: var(--cf-text-tertiary) !important;
  border: none !important;
  border-radius: 999px !important;
  padding: 5px 10px !important;
  font: 600 12px inherit !important;
  text-shadow: none !important;
  cursor: pointer;
}
.lotus-canvas-tour-popover .lotus-tour-skip:hover {
  color: var(--cf-text-secondary) !important;
  background: var(--cf-bg-subtle) !important;
}

@keyframes lotus-tour-node-pulse {
  0%, 100% {
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--cf-brand) 45%, transparent);
  }
  50% {
    box-shadow: 0 0 0 10px color-mix(in srgb, var(--cf-brand) 0%, transparent);
  }
}

.tour-node-pulse {
  border-radius: 14px;
  outline: 2px solid var(--cf-brand);
  outline-offset: 4px;
  animation: lotus-tour-node-pulse 1.2s ease-in-out infinite;
}
</style>
