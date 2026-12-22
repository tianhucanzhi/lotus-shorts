<script setup>
/**
 * Nuxt 占位页：画布为独立 SPA（base=/canvas/），整页跳转到后端/开发插件托管的同源产物。
 * 防死循环：若服务端未挂载 canvas-web（如未 npm install / 未 build），/canvas/ 会落回本页，
 * 此时直接展示友好提示而不再反复 window.location.replace 造成闪屏死循环。
 */
const unavailable = ref(false)

onMounted(() => {
  const path = window.location.pathname
  const guardKey = 'lotus:canvas_redirect_at'
  const lastAt = Number(sessionStorage.getItem(guardKey) || 0)
  const justTried = Date.now() - lastAt < 3000

  if (path === '/canvas/' || justTried) {
    unavailable.value = true
    return
  }

  try { sessionStorage.setItem(guardKey, String(Date.now())) } catch { /* ignore */ }
  window.location.replace('/canvas/')
})

function retryOpen() {
  try { sessionStorage.removeItem('lotus:canvas_redirect_at') } catch { /* ignore */ }
  window.location.replace('/canvas/')
}
</script>

<template>
  <div class="canvas-redirect">
    <div v-if="unavailable" class="canvas-fallback card">
      <h3>无限画布尚未就绪</h3>
      <p>当前环境未检测到 <code>canvas-web</code> 依赖或构建产物，已自动停止跳转以避免反复刷新。</p>
      <p class="canvas-cmd">请在终端执行 <code>cd canvas-web &amp;&amp; npm install</code>（生产环境需再执行 <code>npm run build</code>）并重启服务后重试。</p>
      <div class="canvas-actions">
        <button type="button" class="btn btn-sm" @click="navigateTo('/app')">返回项目列表</button>
        <button type="button" class="btn btn-primary btn-sm" @click="retryOpen">重试打开画布</button>
      </div>
    </div>
    <p v-else>正在打开画布…</p>
  </div>
</template>

<style scoped>
.canvas-redirect {
  min-height: 55vh;
  display: grid;
  place-items: center;
  padding: 24px;
  color: var(--text-muted, var(--text-3, #888));
  font-size: 14px;
}
.canvas-fallback {
  max-width: 480px;
  width: 100%;
  padding: 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.canvas-fallback h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
  color: var(--text-0);
}
.canvas-fallback p {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-2);
}
.canvas-cmd code {
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--bg-2, var(--bg-hover));
  color: var(--text-0);
  font-size: 12px;
}
.canvas-actions {
  display: flex;
  justify-content: center;
  gap: 10px;
  margin-top: 8px;
}
</style>
