<template>
  <Teleport to="body">
    <div v-if="showGate" class="dlg-overlay" role="dialog" aria-modal="true" aria-label="莲花短剧客户端激活">
      <div class="dlg-card" :class="{ 'is-expired': isExpiredOrDisabled }">
        <!-- 头部品牌 -->
        <div class="dlg-head">
          <img :src="brandLogo" alt="莲花短剧" class="dlg-logo" />
          <div>
            <h2 class="dlg-title">
              {{ isExpiredOrDisabled ? (license?.disabled ? '授权已被禁用' : '试用 / 授权已到期') : '欢迎使用莲花短剧' }}
            </h2>
            <p class="dlg-sub">
              {{ isExpiredOrDisabled
                ? '当前设备授权已失效，软件主体功能已暂停。请联系客服升级永久正式版，或输入新的正式版激活码立即恢复使用。'
                : '首次使用请输入邀请码免费领取 3 天试用（自动赠送 $1 算力并配好全部 AI 模型），或直接输入已有激活码。' }}
            </p>
          </div>
        </div>

        <!-- 场景 A：已到期 / 已禁用 -->
        <div v-if="isExpiredOrDisabled" class="dlg-expired-grid">
          <div class="dlg-qr-box">
            <div class="dlg-qr-badge">升级永久正式版</div>
            <img :src="qrUrl" alt="客服微信二维码" class="dlg-qr-img" />
            <p class="dlg-qr-tip">微信扫码联系客服，升级为<strong>永久正式版</strong></p>
            <div v-if="license?.code" class="dlg-meta-row">
              <span>当前激活码：</span>
              <code class="mono">{{ license.code }}</code>
              <button type="button" class="dlg-copy" @click="copyText(license.code, '已复制激活码')">复制</button>
            </div>
            <div v-if="license?.expires_at" class="dlg-meta-row">
              <span>到期时间：</span>
              <span class="mono">{{ license.expires_at }}</span>
            </div>
            <div v-if="license?.machine_id" class="dlg-meta-row">
              <span>设备码：</span>
              <code class="mono">{{ license.machine_id }}</code>
              <button type="button" class="dlg-copy" @click="copyText(license.machine_id, '已复制设备码')">复制</button>
            </div>
          </div>

          <div class="dlg-unlock-box">
            <h3 class="dlg-section-title">输入正式版激活码立即解锁</h3>
            <p class="dlg-section-desc">获取正式版激活码后粘贴到下方，点击即可绑定本机并恢复全部功能。</p>
            <input
              v-model.trim="codeInput"
              type="text"
              class="input dlg-input mono"
              placeholder="请输入激活码，例如 LOTUS-2026-XXXXXXXXXXXX"
              :disabled="submitting"
              @keydown.enter="onActivateCode"
            />
            <button
              type="button"
              class="btn btn-primary dlg-submit"
              :disabled="submitting || !codeInput"
              @click="onActivateCode"
            >
              <Loader2 v-if="submitting" :size="14" class="animate-spin" />
              <span>{{ submitting ? '验证激活中...' : '立即激活并解锁软件' }}</span>
            </button>

            <div class="dlg-divider"><span>或者</span></div>

            <button
              type="button"
              class="btn dlg-refresh-btn"
              :disabled="refreshing"
              @click="onRefreshHeartbeat"
            >
              <RefreshCw :size="13" :class="{ 'animate-spin': refreshing }" />
              <span>{{ refreshing ? '正在检查授权状态...' : '客服已为原激活码续期 / 升级？点此刷新' }}</span>
            </button>
          </div>
        </div>

        <!-- 场景 B：首次未激活 -->
        <div v-else class="dlg-init-body">
          <div class="dlg-tabs">
            <button
              type="button"
              :class="['dlg-tab', { active: mode === 'invite' }]"
              @click="mode = 'invite'"
            >
              输入邀请码 · 3 天免费试用
            </button>
            <button
              type="button"
              :class="['dlg-tab', { active: mode === 'code' }]"
              @click="mode = 'code'"
            >
              已有激活码 · 直接激活
            </button>
          </div>

          <div v-if="mode === 'invite'" class="dlg-pane">
            <label class="dlg-label">6 位邀请码</label>
            <input
              v-model.trim="inviteInput"
              type="text"
              class="input dlg-input mono"
              placeholder="请输入邀请码（如 KU54EQ）"
              maxlength="16"
              :disabled="submitting"
              @keydown.enter="onSubmitInvite"
            />
            <ul class="dlg-perks">
              <li>自动生成 <strong>3 天试用激活码</strong> 并绑定当前电脑</li>
              <li>自动开通 Real-API 算力账号（赠送 <strong>$1</strong> 试用额度）</li>
              <li>自动写入文本 / 图片 / 视频全套模型配置，立即可用</li>
            </ul>
            <button
              type="button"
              class="btn btn-primary dlg-submit"
              :disabled="submitting || !inviteInput"
              @click="onSubmitInvite"
            >
              <Loader2 v-if="submitting" :size="14" class="animate-spin" />
              <span>{{ submitting ? '正在生成试用激活码并配置模型...' : '立即领取 3 天试用并进入' }}</span>
            </button>
          </div>

          <div v-else class="dlg-pane">
            <label class="dlg-label">莲花短剧激活码</label>
            <input
              v-model.trim="codeInput"
              type="text"
              class="input dlg-input mono"
              placeholder="请输入激活码（如 LOTUS-2026-XXXXXXXXXXXX）"
              :disabled="submitting"
              @keydown.enter="onActivateCode"
            />
            <p class="dlg-section-desc">支持试用版、个人正式版及企业永久版激活码，激活后自动绑定本机设备。</p>
            <button
              type="button"
              class="btn btn-primary dlg-submit"
              :disabled="submitting || !codeInput"
              @click="onActivateCode"
            >
              <Loader2 v-if="submitting" :size="14" class="animate-spin" />
              <span>{{ submitting ? '验证激活中...' : '验证并激活本机' }}</span>
            </button>
          </div>

          <div class="dlg-support-bar">
            <img :src="qrUrl" alt="客服微信" class="dlg-mini-qr" />
            <div class="dlg-support-copy">
              <strong>没有邀请码 / 想直接购买永久正式版？</strong>
              <span>微信扫码添加客服人员，获取专属邀请码或永久正式版激活码</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Loader2, RefreshCw } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import brandLogo from '~/assets/brand-logo.png'
import { toastError } from '~/composables/useToast'
import { useDesktopLicense } from '~/composables/useDesktopLicense'

const DEFAULT_WX_QR = 'https://loutu.yunfm.cn/static/images/wx.png'

const {
  license,
  loaded,
  isLocked,
  loadLicense,
  registerTrialByInvite,
  activateLicenseByCode,
  heartbeatLicense,
} = useDesktopLicense()

const mode = ref<'invite' | 'code'>('invite')
const inviteInput = ref('KU54EQ')
const codeInput = ref('')
const submitting = ref(false)
const refreshing = ref(false)

const showGate = computed(() => loaded.value && isLocked.value)
const isExpiredOrDisabled = computed(() => Boolean(license.value?.activated && (license.value?.expired || license.value?.disabled)))
const qrUrl = computed(() => license.value?.support_wechat_qr || DEFAULT_WX_QR)

onMounted(() => {
  void loadLicense(false)
})

async function onSubmitInvite() {
  if (!inviteInput.value || submitting.value) return
  submitting.value = true
  try {
    const res = await registerTrialByInvite(inviteInput.value)
    toast.success(`已开通 3 天试用！激活码：${res.code || ''}`)
    // 刷新页面数据以便立即加载新写入的 AI 配置与示例项目
    setTimeout(() => window.location.reload(), 500)
  } catch (e) {
    toastError(e)
  } finally {
    submitting.value = false
  }
}

async function onActivateCode() {
  if (!codeInput.value || submitting.value) return
  submitting.value = true
  try {
    const res = await activateLicenseByCode(codeInput.value)
    toast.success(res.is_permanent ? '永久正式版激活成功！' : `激活成功（${res.remaining_text}）`)
    codeInput.value = ''
    setTimeout(() => window.location.reload(), 500)
  } catch (e) {
    toastError(e)
  } finally {
    submitting.value = false
  }
}

async function onRefreshHeartbeat() {
  if (refreshing.value) return
  refreshing.value = true
  try {
    const res = await heartbeatLicense()
    if (res.valid) {
      toast.success(res.is_permanent ? '已升级为永久正式版！' : `授权已恢复（${res.remaining_text}）`)
      setTimeout(() => window.location.reload(), 400)
    } else {
      toast.warning(res.reason || '当前授权仍处于到期状态，请联系客服续期或输入新激活码')
    }
  } catch (e) {
    toastError(e)
  } finally {
    refreshing.value = false
  }
}

async function copyText(val: string, msg: string) {
  try {
    await navigator.clipboard.writeText(val)
    toast.success(msg)
  } catch {
    toast.info(val)
  }
}
</script>

<style scoped>
.dlg-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(24, 20, 16, 0.58);
  backdrop-filter: blur(10px);
}
.dlg-card {
  width: min(560px, 100%);
  max-height: calc(100vh - 40px);
  overflow-y: auto;
  padding: 24px 26px;
  border-radius: 18px;
  background: var(--surface-raised, #fffdf8);
  border: 1px solid var(--border, #e7dfd2);
  box-shadow: 0 24px 64px rgba(18, 14, 10, 0.24);
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.dlg-card.is-expired {
  width: min(760px, 100%);
}
.dlg-head {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}
.dlg-logo {
  width: 50px;
  height: 50px;
  object-fit: contain;
  flex-shrink: 0;
}
.dlg-title {
  margin: 0 0 5px;
  font-size: 19px;
  font-weight: 800;
  color: var(--text-0, #1f1b16);
}
.dlg-card.is-expired .dlg-title {
  color: #b45309;
}
.dlg-sub {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--text-2, #6b6257);
}
.dlg-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  padding: 4px;
  border-radius: 11px;
  background: var(--bg-2, #f3ede2);
}
.dlg-tab {
  border: none;
  background: transparent;
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 700;
  height: 34px;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s ease;
}
.dlg-tab.active {
  background: var(--surface-raised, #fff);
  color: var(--accent-text, #a33b2b);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
}
.dlg-pane {
  display: flex;
  flex-direction: column;
  gap: 11px;
  margin-top: 12px;
}
.dlg-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--text-1);
}
.dlg-input {
  height: 42px;
  font-size: 14px;
  padding: 0 12px;
}
.dlg-perks {
  margin: 0;
  padding: 10px 14px 10px 28px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--accent-bg, #f7e6e1) 45%, var(--bg-1, #faf6ee));
  color: var(--text-1);
  font-size: 12px;
  line-height: 1.75;
}
.dlg-submit {
  height: 42px;
  font-size: 13.5px;
  font-weight: 700;
  justify-content: center;
  gap: 6px;
}
.dlg-support-bar {
  margin-top: 14px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px dashed var(--border);
  background: var(--bg-1, #faf6ee);
  display: flex;
  align-items: center;
  gap: 12px;
}
.dlg-mini-qr {
  width: 68px;
  height: 68px;
  border-radius: 8px;
  background: #fff;
  padding: 3px;
  object-fit: contain;
  border: 1px solid var(--border);
  flex-shrink: 0;
}
.dlg-support-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 12px;
  color: var(--text-2);
}
.dlg-support-copy strong {
  color: var(--text-0);
  font-size: 12.5px;
}
.dlg-expired-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}
.dlg-qr-box {
  padding: 16px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--accent) 26%, var(--border));
  background: color-mix(in srgb, var(--accent-bg) 35%, var(--bg-1));
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 8px;
}
.dlg-qr-badge {
  padding: 2px 10px;
  border-radius: 999px;
  background: var(--accent, #c45a48);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
}
.dlg-qr-img {
  width: 176px;
  height: 176px;
  border-radius: 10px;
  background: #fff;
  padding: 6px;
  object-fit: contain;
  border: 1px solid var(--border);
}
.dlg-qr-tip {
  margin: 0;
  font-size: 12.5px;
  color: var(--text-1);
}
.dlg-meta-row {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  font-size: 11px;
  color: var(--text-2);
  flex-wrap: wrap;
}
.dlg-copy {
  border: 1px solid var(--border);
  background: var(--surface-raised);
  color: var(--text-1);
  border-radius: 5px;
  padding: 1px 6px;
  font-size: 10.5px;
  cursor: pointer;
}
.dlg-copy:hover {
  border-color: var(--accent);
  color: var(--accent-text);
}
.dlg-unlock-box {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 10px;
  padding: 6px 2px;
}
.dlg-section-title {
  margin: 0;
  font-size: 14.5px;
  font-weight: 800;
  color: var(--text-0);
}
.dlg-section-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-2);
}
.dlg-divider {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text-3);
  font-size: 11px;
  margin: 4px 0;
}
.dlg-divider::before,
.dlg-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--border);
}
.dlg-refresh-btn {
  height: 36px;
  font-size: 12px;
  justify-content: center;
  gap: 6px;
}
@media (max-width: 680px) {
  .dlg-expired-grid { grid-template-columns: 1fr; }
}
</style>
