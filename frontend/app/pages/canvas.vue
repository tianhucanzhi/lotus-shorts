<script setup>
/**
 * Nuxt 占位页：画布为独立 SPA（base=/canvas/），整页跳转到后端托管的同源产物。
 */
onMounted(() => {
  window.location.replace('/canvas/')
})
</script>

<template>
  <div class="canvas-redirect">
    <p>正在打开画布…</p>
  </div>
</template>

<style scoped>
.canvas-redirect {
  min-height: 40vh;
  display: grid;
  place-items: center;
  color: var(--text-muted, #888);
  font-size: 14px;
}
</style>
