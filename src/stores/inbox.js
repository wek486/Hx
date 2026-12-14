import { computed, ref, watch } from 'vue'
import { authSession } from '@/api/signin.js'
import request from '@/utils/axios/axios'
import { resolveApiMedia } from '@/utils/axios/media.js'

export const reminders = ref([])
export const unreadCount = computed(() => reminders.value.reduce((sum, row) => sum + Number(row.unread), 0))
let generation = 0

watch(() => authSession.value?.token, () => {
  generation++
  reminders.value = []
})

export async function refreshInbox() {
  const token = authSession.value?.token
  if (!token) return
  const current = ++generation
  const { data } = await request.get('/social/chats/inbox')
  if (token !== authSession.value?.token || current !== generation) return
  resolveApiMedia(data, request.defaults.baseURL)
  reminders.value = data
}

export async function dismissReminder(row) {
  const token = authSession.value?.token
  await request.delete(`/social/chats/${row.id}/reminder/${row.lastId}`)
  if (token !== authSession.value?.token) return
  generation++
  reminders.value = reminders.value.filter(item => item.id !== row.id || item.lastId !== row.lastId)
  await refreshInbox()
}

