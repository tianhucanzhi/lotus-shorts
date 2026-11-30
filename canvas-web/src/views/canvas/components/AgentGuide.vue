<template>
  <n-modal
    :show="show"
    preset="card"
    class="agent-guide-modal"
    :style="{ width: '560px', maxWidth: 'calc(100vw - 32px)' }"
    :z-index="3200"
    to="body"
    @update:show="$emit('update:show', $event)"
  >
    <template #header>
      <div class="agent-modal-head">
        <span class="agent-modal-icon" aria-hidden="true">
          <svg-icon icon="tabler:robot" />
        </span>
        <div class="agent-modal-titles">
          <strong>{{ $t('canvas.agent.title') }}</strong>
          <span>{{ $t('canvas.agent.entryTitle') }}</span>
        </div>
      </div>
    </template>

    <div class="agent-guide">
      <div class="agent-status-card" :class="{ on: connected }">
        <span class="status-dot" aria-hidden="true"></span>
        <div class="status-copy">
          <strong>{{ connected ? $t('canvas.agent.statusOn') : $t('canvas.agent.statusOff') }}</strong>
          <p>{{ $t('canvas.agent.desc') }}</p>
        </div>
      </div>

      <section class="agent-section">
        <div class="section-head">
          <svg-icon icon="tabler:sparkles" />
          <h3>{{ $t('canvas.agent.tipsTitle') }}</h3>
        </div>
        <p class="agent-tips">{{ $t('canvas.agent.tips') }}</p>
      </section>

      <section class="agent-section">
        <div class="section-head">
          <svg-icon icon="tabler:terminal-2" />
          <h3>{{ $t('canvas.agent.connectTitle') }}</h3>
        </div>
        <div class="agent-step">
          <div class="step-label">Claude Code</div>
          <div class="step-cmd">
            <code>{{ claudeCmd }}</code>
            <button type="button" class="copy-btn" :title="$t('canvas.agent.copy')" @click="copy(claudeCmd)">
              <svg-icon icon="tabler:copy" />
            </button>
          </div>
        </div>
        <div class="agent-step">
          <div class="step-label">Codex</div>
          <div class="step-cmd">
            <code>{{ codexCmd }}</code>
            <button type="button" class="copy-btn" :title="$t('canvas.agent.copy')" @click="copy(codexCmd)">
              <svg-icon icon="tabler:copy" />
            </button>
          </div>
        </div>
        <p class="step-hint">{{ $t('canvas.agent.connectHint') }}</p>
      </section>

      <section class="agent-section">
        <div class="section-head">
          <svg-icon icon="tabler:tool" />
          <h3>{{ $t('canvas.agent.toolsTitle') }}</h3>
          <span v-if="tools.length" class="tools-count">{{ tools.length }}</span>
        </div>
        <div class="tool-list">
          <div v-for="tool in tools" :key="tool.name" class="tool-item">
            <code class="tool-name">{{ tool.name }}</code>
            <span class="tool-desc">{{ tool.description }}</span>
          </div>
          <div v-if="!tools.length" class="tool-empty">{{ $t('canvas.agent.toolsEmpty') }}</div>
        </div>
      </section>

      <section class="agent-approve">
        <div class="approve-info">
          <div class="section-head">
            <svg-icon icon="tabler:shield-check" />
            <h3>{{ $t('canvas.agent.approveTitle') }}</h3>
          </div>
          <p>{{ $t('canvas.agent.approveDesc') }}</p>
        </div>
        <n-switch :value="manualApprove" size="medium" @update:value="setApproveMode" />
      </section>
    </div>
  </n-modal>
</template>

<script setup>
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps({
  show: { type: Boolean, default: false },
  connected: { type: Boolean, default: false },
})
defineEmits(['update:show'])

const { t } = useI18n()

const APPROVE_MODE_KEY = 'huobao.canvas.agentApprove'
const mcpPath = '/path/to/apps/agent-mcp/index.mjs'
const claudeCmd = `claude mcp add lotus-canvas -- node ${mcpPath}`
const codexCmd = `codex mcp add lotus-canvas -- node ${mcpPath}`

const tools = ref([])
const manualApprove = ref(false)
try {
  manualApprove.value = localStorage.getItem(APPROVE_MODE_KEY) === 'manual'
} catch {}

const setApproveMode = (value) => {
  manualApprove.value = value
  try {
    localStorage.setItem(APPROVE_MODE_KEY, value ? 'manual' : 'auto')
  } catch {}
}

watch(() => props.show, async (visible) => {
  if (!visible) return
  try {
    const { appFetch } = await import('@/utils/desktopBridge.js')
    const resp = await appFetch('/canvas-api/agent/tools')
    const data = await resp.json()
    tools.value = Array.isArray(data?.tools) ? data.tools : []
  } catch {
    tools.value = []
  }
})

const copy = async (text) => {
  try {
    await navigator.clipboard.writeText(text)
    window.$message?.success(t('canvas.agent.copied'))
  } catch {
    window.$message?.error(t('canvas.agent.copyFailed'))
  }
}
</script>

<style scoped lang="scss">
.agent-modal-head {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.agent-modal-icon {
  width: 40px;
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border-radius: 12px;
  background: linear-gradient(135deg, #c45a48 0%, #b08a45 100%);
  color: #fff;
  box-shadow: 0 8px 18px color-mix(in srgb, #c45a48 28%, transparent);

  svg {
    width: 22px;
    height: 22px;
  }
}

.agent-modal-titles {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;

  strong {
    color: var(--cf-text-primary);
    font-size: 16px;
    font-weight: 800;
    letter-spacing: -0.02em;
    line-height: 1.2;
  }

  span {
    color: var(--cf-text-tertiary);
    font-size: 12px;
    font-weight: 600;
    line-height: 1.35;
  }
}

.agent-guide {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.agent-status-card {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: 14px 14px 14px 12px;
  border: 1px solid var(--cf-border);
  border-radius: 14px;
  background:
    linear-gradient(135deg, color-mix(in srgb, var(--cf-bg-subtle) 88%, transparent), transparent),
    var(--cf-bg-elevated);

  .status-dot {
    width: 10px;
    height: 10px;
    margin-top: 4px;
    flex-shrink: 0;
    border-radius: 50%;
    background: var(--cf-text-tertiary);
  }

  .status-copy {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;

    strong {
      color: var(--cf-text-secondary);
      font-size: 13px;
      font-weight: 800;
      line-height: 1.35;
    }

    p {
      margin: 0;
      color: var(--cf-text-tertiary);
      font-size: 12px;
      line-height: 1.65;
    }
  }

  &.on {
    border-color: color-mix(in srgb, var(--cf-success, #34d399) 35%, var(--cf-border));
    background:
      linear-gradient(135deg, color-mix(in srgb, var(--cf-success, #34d399) 12%, transparent), transparent),
      var(--cf-bg-elevated);

    .status-dot {
      background: var(--cf-success, #34d399);
      box-shadow: 0 0 0 4px color-mix(in srgb, var(--cf-success, #34d399) 18%, transparent);
    }

    .status-copy strong {
      color: var(--cf-success, #34d399);
    }
  }
}

.agent-section {
  padding: 12px;
  border: 1px solid var(--cf-border);
  border-radius: 14px;
  background: color-mix(in srgb, var(--cf-bg-subtle) 55%, transparent);
}

.section-head {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 8px;

  svg {
    width: 15px;
    height: 15px;
    color: var(--cf-brand);
    flex-shrink: 0;
  }

  h3 {
    margin: 0;
    color: var(--cf-text-primary);
    font-size: 13px;
    font-weight: 800;
  }
}

.tools-count {
  margin-left: auto;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--cf-brand-soft);
  color: var(--cf-brand);
  font-size: 11px;
  font-weight: 800;
}

.agent-tips,
.step-hint {
  margin: 0;
  color: var(--cf-text-secondary);
  font-size: 12px;
  line-height: 1.65;
}

.step-hint {
  margin-top: 8px;
  color: var(--cf-text-tertiary);
  font-size: 11.5px;
}

.agent-step + .agent-step {
  margin-top: 8px;
}

.step-label {
  margin-bottom: 5px;
  color: var(--cf-text-tertiary);
  font-size: 11px;
  font-weight: 750;
  letter-spacing: 0.02em;
}

.step-cmd {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 10px 10px 12px;
  border: 1px solid var(--cf-border);
  border-radius: 11px;
  background: var(--cf-bg-elevated);

  code {
    min-width: 0;
    flex: 1;
    color: var(--cf-text-primary);
    font-size: 11px;
    line-height: 1.45;
    word-break: break-all;
    user-select: all;
  }
}

.copy-btn {
  width: 30px;
  height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border: 1px solid var(--cf-border);
  border-radius: 8px;
  background: var(--cf-bg-subtle);
  color: var(--cf-text-tertiary);
  cursor: pointer;
  transition: border-color 0.13s ease, color 0.13s ease, background 0.13s ease;

  svg {
    width: 14px;
    height: 14px;
  }

  &:hover {
    border-color: var(--cf-brand);
    background: var(--cf-brand-soft);
    color: var(--cf-brand);
  }
}

.tool-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 210px;
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
}

.tool-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 9px 11px;
  border: 1px solid transparent;
  border-radius: 11px;
  background: var(--cf-bg-elevated);
  transition: border-color 0.13s ease;

  &:hover {
    border-color: color-mix(in srgb, var(--cf-brand) 28%, var(--cf-border));
  }
}

.tool-name {
  width: fit-content;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--cf-brand-soft);
  color: var(--cf-brand);
  font-size: 11px;
  font-weight: 800;
}

.tool-desc {
  color: var(--cf-text-secondary);
  font-size: 11.5px;
  line-height: 1.55;
}

.tool-empty {
  padding: 16px 8px;
  color: var(--cf-text-tertiary);
  font-size: 12px;
  text-align: center;
}

.agent-approve {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--cf-brand) 22%, var(--cf-border));
  border-radius: 14px;
  background: color-mix(in srgb, var(--cf-brand) 7%, var(--cf-bg-elevated));

  .approve-info {
    min-width: 0;
    flex: 1;

    .section-head {
      margin-bottom: 4px;
    }

    p {
      margin: 0;
      color: var(--cf-text-secondary);
      font-size: 11.5px;
      line-height: 1.6;
    }
  }
}
</style>

<style lang="scss">
/* n-modal teleport 到 body，需非 scoped */
.agent-guide-modal {
  border-radius: 18px !important;
  border: 1px solid var(--cf-border);
  background: color-mix(in srgb, var(--cf-bg-elevated) 96%, transparent);
  box-shadow: var(--cf-shadow-lg);

  .n-card-header {
    padding: 18px 20px 10px;
  }

  .n-card__content {
    padding: 4px 20px 18px;
  }

  .n-card-header__close {
    margin-top: 4px;
  }
}
</style>
