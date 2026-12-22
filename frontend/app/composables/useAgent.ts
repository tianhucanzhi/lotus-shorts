import { toast } from 'vue-sonner'
import { api } from './useApi'
import { toastError } from './useToast'
import { i18n } from './i18n'

export function useAgent() {
  const running = ref(false)
  const runningType = ref<string | null>(null)

  async function run(type: string, msg: string, dramaId: number, episodeId: number, onDone?: () => void, model?: string, configId?: number) {
    if (running.value) { toast.warning(i18n.global.t('composables.agent.busy')); return }
    running.value = true
    runningType.value = type
    try {
      const data = await api.post<any>(`/agent/${type}/chat`, {
        message: msg,
        drama_id: dramaId,
        episode_id: episodeId,
        model: model || undefined,
        config_id: configId || undefined,
      })
      toast.success(i18n.global.t('composables.agent.done'))
      const replaced = (data?.toolResults || [])
        .flatMap((r: any) => r?.result?.banned_words_replaced || [])
        .map((r: any) => `${r.word}→${r.replace}`)
      if (replaced.length) {
        toast.info(i18n.global.t('composables.agent.bannedReplaced', { words: [...new Set(replaced)].join('、') }))
      }
      if (data?.banned_words_remaining?.length) {
        toast.warning(i18n.global.t('composables.agent.bannedRemaining', { words: data.banned_words_remaining.join('、') }), { duration: 10000 })
      }
      onDone?.()
    } catch (err: any) {
      toastError(err)
    } finally {
      running.value = false
      runningType.value = null
    }
  }

  return { running, runningType, run }
}
