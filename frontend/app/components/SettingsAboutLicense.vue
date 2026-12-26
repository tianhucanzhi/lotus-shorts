<template>
  <div class="about-wrap">
    <div class="settings-head">
      <div>
        <h2 class="settings-title">关于与授权</h2>
        <p class="settings-desc">查看软件版本、当前激活码、剩余试用时间与正式版升级入口</p>
      </div>
    </div>

    <!-- 品牌与版本 -->
    <section class="card about-brand-card">
      <img :src="brandLogo" alt="莲花短剧" class="about-logo" />
      <div class="about-brand-info">
        <div class="about-brand-title">
          <strong>莲花短剧 · Lotus Shorts</strong>
          <span class="tag mono">v{{ license?.app_version || '4.2.0' }}</span>
          <span v-if="license?.enabled" :class="['about-status-pill', statusPillClass]">{{ statusPillText }}</span>
        </div>
        <p class="about-brand-sub">一句话灵感，AI 全流程协同出片 · 剧本创作 / 资产定妆 / 关键帧控镜 / 字幕剪映导出</p>
      </div>
      <button
        v-if="license?.enabled"
        type="button"
        class="btn btn-sm about-refresh-btn"
        :disabled="refreshing"
        @click="onRefresh"
      >
        <RefreshCw :size="12" :class="{ 'animate-spin': refreshing }" />
        <span>{{ refreshing ? '刷新中...' : '刷新授权状态' }}</span>
      </button>
    </section>

    <!-- 桌面端授权详情 -->
    <section v-if="license?.enabled" class="card about-license-card">
      <div class="about-card-head">
        <h3>激活码与有效期</h3>
        <span class="about-remain-big" :class="{ 'is-expired': !license.valid, 'is-perm': license.is_permanent }">
          {{ license.remaining_text }}
        </span>
      </div>

      <div class="about-kv-grid">
        <div class="about-kv">
          <span class="about-k">当前激活码</span>
          <div class="about-v">
            <code class="mono">{{ license.code || '尚未激活' }}</code>
            <button v-if="license.code" type="button" class="about-copy" @click="copyText(license.code, '已复制激活码')">复制</button>
          </div>
        </div>
        <div class="about-kv">
          <span class="about-k">到期时间</span>
          <div class="about-v mono">{{ license.is_permanent ? '永久有效' : (license.expires_at || '—') }}</div>
        </div>
        <div class="about-kv">
          <span class="about-k">授权类型</span>
          <div class="about-v">
            <span>{{ license.type_label || '—' }}</span>
            <span v-if="license.note" class="tag">{{ license.note }}</span>
          </div>
        </div>
        <div class="about-kv">
          <span class="about-k">本机设备码</span>
          <div class="about-v">
            <code class="mono">{{ license.machine_id }}</code>
            <button type="button" class="about-copy" @click="copyText(license.machine_id, '已复制设备码')">复制</button>
          </div>
        </div>
        <div v-if="license.user_invite_code" class="about-kv">
          <span class="about-k">我的分享邀请码</span>
          <div class="about-v">
            <code class="mono">{{ license.user_invite_code }}</code>
            <button type="button" class="about-copy" @click="copyText(license.user_invite_code, '已复制分享码')">复制</button>
          </div>
        </div>
        <div v-if="license.real_api_username" class="about-kv">
          <span class="about-k">绑定 Real-API 账号</span>
          <div class="about-v mono">{{ license.real_api_username }}</div>
        </div>
      </div>

      <!-- 更换 / 升级正式版激活码 -->
      <div class="about-upgrade-bar">
        <div class="about-upgrade-label">更换 / 升级正式版激活码</div>
        <div class="about-upgrade-row">
          <input
            v-model.trim="newCode"
            type="text"
            class="input mono"
            placeholder="输入新的正式版或永久版激活码（如 LOTUS-2026-XXXXXXXXXXXX）"
            :disabled="activating"
            @keydown.enter="onActivateNewCode"
          />
          <button
            type="button"
            class="btn btn-primary btn-sm"
            :disabled="activating || !newCode"
            @click="onActivateNewCode"
          >
            <Loader2 v-if="activating" :size="12" class="animate-spin" />
            <span>{{ activating ? '激活中...' : '立即激活升级' }}</span>
          </button>
        </div>
      </div>
    </section>

    <!-- 联系客服微信卡片 -->
    <section class="card about-support-card">
      <img :src="qrUrl" alt="客服人员微信二维码" class="about-qr" />
      <div class="about-support-info">
        <h3>联系客服升级永久正式版</h3>
        <p>试用期为 <strong>3 天</strong>，到期后软件主体功能将暂停使用。微信扫码添加专属客服人员，发送您的<strong>激活码</strong>或<strong>本机设备码</strong>，即可一键升级为<strong>永久正式版</strong>（不限时长、持续更新）。</p>
        <p class="about-support-tip">如客服已在后台为当前激活码延期或改为永久版，点击上方「刷新授权状态」即可立即生效。</p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Loader2, RefreshCw } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import brandLogo from '~/assets/brand-logo.png'
import { toastError } from '~/composables/useToast'
import { useDesktopLicense } from '~/composables/useDesktopLicense'

const DEFAULT_WX_QR = 'https://loutu.yunfm.cn/static/images/wx.png'

const { license, loadLicense, activateLicenseByCode, heartbeatLicense } = useDesktopLicense()
const refreshing = ref(false)
const activating = ref(false)
const newCode = ref('')

const qrUrl = computed(() => license.value?.support_wechat_qr || DEFAULT_WX_QR)

const statusPillText = computed(() => {
  const l = license.value
  if (!l) return ''
  if (l.disabled) return '已禁用'
  if (l.expired) return '已到期'
  if (!l.activated) return '未激活'
  return l.is_permanent ? '永久正式版' : '试用授权中'
})
const statusPillClass = computed(() => {
  const l = license.value
  if (!l || !l.valid) return 'is-danger'
  return l.is_permanent ? 'is-ok' : 'is-trial'
})

onMounted(() => {
  void loadLicense(false)
})

async function onRefresh() {
  if (refreshing.value) return
  refreshing.value = true
  try {
    const res = await heartbeatLicense()
    if (res.valid) {
      toast.success(res.is_permanent ? '授权有效：永久正式版' : `授权状态已更新（${res.remaining_text}）`)
    } else {
      toast.warning(res.reason || '授权已失效')
    }
  } catch (e) {
    toastError(e)
  } finally {
    refreshing.value = false
  }
}

async function onActivateNewCode() {
  if (!newCode.value || activating.value) return
  activating.value = true
  try {
    const res = await activateLicenseByCode(newCode.value)
    newCode.value = ''
    toast.success(res.is_permanent ? '已升级为永久正式版！' : `激活成功（${res.remaining_text}）`)
  } catch (e) {
    toastError(e)
  } finally {
    activating.value = false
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
.about-wrap {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-width: 820px;
}
.about-brand-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 18px;
  flex-wrap: wrap;
}
.about-logo {
  width: 54px;
  height: 54px;
  object-fit: contain;
  flex-shrink: 0;
}
.about-brand-info {
  flex: 1;
  min-width: 200px;
}
.about-brand-title {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 16px;
  color: var(--text-0);
}
.about-brand-sub {
  margin: 5px 0 0;
  font-size: 12px;
  color: var(--text-2);
}
.about-status-pill {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 9px;
  border-radius: 999px;
}
.about-status-pill.is-ok {
  background: color-mix(in srgb, #16a34a 14%, var(--surface-raised));
  color: #15803d;
  border: 1px solid color-mix(in srgb, #16a34a 35%, var(--border));
}
.about-status-pill.is-trial {
  background: var(--accent-bg);
  color: var(--accent-text);
  border: 1px solid color-mix(in srgb, var(--accent) 35%, var(--border));
}
.about-status-pill.is-danger {
  background: color-mix(in srgb, #dc2626 12%, var(--surface-raised));
  color: #b91c1c;
  border: 1px solid color-mix(in srgb, #dc2626 35%, var(--border));
}
.about-refresh-btn {
  gap: 5px;
}
.about-license-card {
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.about-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.about-card-head h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 800;
  color: var(--text-0);
}
.about-remain-big {
  font-size: 14px;
  font-weight: 800;
  color: var(--accent-text);
}
.about-remain-big.is-perm {
  color: #15803d;
}
.about-remain-big.is-expired {
  color: #dc2626;
}
.about-kv-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 14px;
}
.about-kv {
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--bg-1);
  border: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.about-k {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-3);
}
.about-v {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 13px;
  font-weight: 700;
  color: var(--text-0);
  word-break: break-all;
}
.about-copy {
  border: 1px solid var(--border);
  background: var(--surface-raised);
  color: var(--text-2);
  border-radius: 5px;
  padding: 1px 7px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.about-copy:hover {
  border-color: var(--accent);
  color: var(--accent-text);
}
.about-upgrade-bar {
  padding-top: 12px;
  border-top: 1px dashed var(--border);
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.about-upgrade-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--text-1);
}
.about-upgrade-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.about-upgrade-row .input {
  flex: 1;
  min-width: 0;
}
.about-support-card {
  padding: 16px 18px;
  display: flex;
  align-items: center;
  gap: 18px;
  border: 1px solid color-mix(in srgb, var(--accent) 26%, var(--border));
  background: color-mix(in srgb, var(--accent-bg) 30%, var(--surface-raised));
}
.about-qr {
  width: 148px;
  height: 148px;
  border-radius: 10px;
  background: #fff;
  padding: 5px;
  object-fit: contain;
  border: 1px solid var(--border);
  flex-shrink: 0;
}
.about-support-info {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.about-support-info h3 {
  margin: 0;
  font-size: 14.5px;
  font-weight: 800;
  color: var(--text-0);
}
.about-support-info p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--text-1);
}
.about-support-tip {
  font-size: 11.5px !important;
  color: var(--text-2) !important;
}
@media (max-width: 680px) {
  .about-kv-grid { grid-template-columns: 1fr; }
  .about-support-card { flex-direction: column; text-align: center; }
}
</style>
