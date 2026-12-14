<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { authSession } from '@/api/signin.js'
import request from '@/utils/axios/axios'
import { resolveApiMedia } from '@/utils/axios/media.js'
import { dismissReminder, refreshInbox, reminders } from '@/stores/inbox.js'

const route = useRoute()
const peerId = computed(() => route.params.peer || '')
const self = computed(() => authSession.value?.user?.id)
const peer = ref(null)
const rows = ref([])
const draft = ref('')
const error = ref('')
const inboxError = ref('')
const hasOlder = ref(false)
const canSend = ref(false)
const loading = ref(false)
const sending = ref(false)
const log = ref(null)
let generation = 0
let markedThrough = 0
let timer

const errorText = error => error.response?.data?.msg || error.message
const shareId = computed(() => /^\d+$/.test(String(route.query.work || '')) ? Number(route.query.work) : null)
const selectedWork = ref(null)
watch(shareId, async id => {
  selectedWork.value = null
  if (!id) return
  try {
    const { data } = await request.get(`/social/images/${id}`)
    if (shareId.value === id) selectedWork.value = data
  } catch {
    if (shareId.value === id) selectedWork.value = null
  }
}, { immediate: true })

async function markRead() {
  if (document.hidden || !peer.value) return
  const lastIncoming = rows.value.findLast(row => row.senderId !== self.value)?.id
  if (!lastIncoming || lastIncoming <= markedThrough) return
  const current = generation
  await request.put(`/social/chats/${peerId.value}/read`, { through: lastIncoming })
  if (current !== generation) return
  markedThrough = Math.max(markedThrough, lastIncoming)
  refreshInbox().catch(() => {})
}

async function load(mode = 'initial') {
  if (!peerId.value || !authSession.value || loading.value) return
  const current = generation
  loading.value = true
  const oldHeight = log.value?.scrollHeight || 0
  const nearBottom = !log.value || log.value.scrollHeight - log.value.scrollTop - log.value.clientHeight < 90
  const params = mode === 'older' ? { before: rows.value[0]?.id } :
    mode === 'newer' ? { after: rows.value.at(-1)?.id || 0 } : {}
  try {
    const { data } = await request.get(`/social/chats/${peerId.value}`, { params })
    if (current !== generation) return
    resolveApiMedia(data.peer, request.defaults.baseURL)
    peer.value = data.peer
    canSend.value = data.canSend
    if (mode !== 'newer') hasOlder.value = data.messages.length === 50
    if (mode === 'older') rows.value = [...data.messages, ...rows.value]
    else if (mode === 'newer') rows.value = [...rows.value, ...data.messages]
    else rows.value = data.messages
    error.value = ''
    await nextTick()
    if (current !== generation) return
    if (log.value && mode === 'older') log.value.scrollTop += log.value.scrollHeight - oldHeight
    if (log.value && (mode === 'initial' || nearBottom && mode === 'newer')) log.value.scrollTop = log.value.scrollHeight
    if (mode === 'initial' || mode === 'newer' && nearBottom) await markRead()
  } catch (err) {
    if (current === generation) error.value = errorText(err)
  } finally {
    if (current === generation) loading.value = false
  }
}

function onScroll() {
  const area = log.value
  if (area && area.scrollHeight - area.scrollTop - area.clientHeight < 30) markRead().catch(() => {})
}

async function send() {
  const text = draft.value.trim()
  const work = selectedWork.value
  if ((!text && !work) || sending.value || !canSend.value) return
  const current = generation
  sending.value = true
  try {
    await request.post(`/social/chats/${peerId.value}`, { content: text, workId: work?.id })
    if (current !== generation) return
    draft.value = ''
    selectedWork.value = null
    await load('newer')
    if (current === generation && log.value) log.value.scrollTop = log.value.scrollHeight
  } catch (err) {
    if (current === generation) error.value = errorText(err)
  } finally {
    if (current === generation) sending.value = false
  }
}

async function loadInbox() {
  try { await refreshInbox(); inboxError.value = '' }
  catch (err) { inboxError.value = errorText(err) }
}

async function dismiss(row) {
  try { await dismissReminder(row); inboxError.value = '' }
  catch (err) { inboxError.value = errorText(err) }
}

function update() {
  if (document.hidden) return
  if (peerId.value) load(peer.value ? 'newer' : 'initial')
  else loadInbox()
}

watch([peerId, () => authSession.value?.token], () => {
  generation++
  peer.value = null
  rows.value = []
  draft.value = ''
  error.value = ''
  hasOlder.value = false
  loading.value = false
  canSend.value = false
  sending.value = false
  markedThrough = 0
  if (authSession.value) update()
}, { immediate: true })

onMounted(() => {
  timer = window.setInterval(() => { if (peerId.value) update() }, 3500)
  document.addEventListener('visibilitychange', update)
})
onUnmounted(() => {
  generation++
  window.clearInterval(timer)
  document.removeEventListener('visibilitychange', update)
})

function time(value) {
  return new Date(value).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}
</script>

<template>
  <section class="messages">
    <router-link v-if="!authSession" :to="{ path: '/login', query: { redirect: $route.fullPath } }">登录后查看聊天</router-link>
    <template v-else-if="!peerId">
      <header><h1>聊天提醒</h1><router-link to="/friends">从好友发起聊天</router-link></header>
      <el-alert v-if="inboxError" :title="inboxError" type="error" :closable="false" />
      <p v-else-if="!reminders.length" class="muted">暂无聊天提醒。</p>
      <ul class="inbox">
        <li v-for="row in reminders" :key="row.id">
          <router-link :to="{ name: 'messages', params: { peer: row.id } }">
            <el-avatar :size="38" :src="row.avatarUrl">{{ row.nickname.slice(0, 1) }}</el-avatar>
            <span><strong>{{ row.nickname }}</strong><small>{{ row.content || '分享了一件作品' }}</small></span>
            <el-tag v-if="Number(row.unread)" size="small">{{ row.unread }} 条未读</el-tag>
          </router-link>
          <el-button v-if="!Number(row.unread)" text @click="dismiss(row)">删除提醒</el-button>
        </li>
      </ul>
    </template>
    <template v-else>
      <header>
        <div class="recipient">
          <el-avatar v-if="peer" :size="42" :src="peer.avatarUrl">{{ peer.nickname.slice(0, 1) }}</el-avatar>
          <h1>{{ peer?.nickname || '聊天' }}</h1>
        </div>
        <router-link to="/messages">聊天提醒</router-link>
      </header>
      <el-alert v-if="error" type="error" :title="error" :closable="false" />
      <p v-if="loading && !peer && !error" class="muted">正在加载聊天…</p>
      <template v-if="peer">
        <div ref="log" class="history" aria-label="聊天记录" tabindex="0" @scroll.passive="onScroll">
          <el-button v-if="hasOlder" class="older" text :loading="loading" @click="load('older')">加载更早的消息</el-button>
          <p v-if="!rows.length" class="muted">还没有聊天记录。</p>
          <div v-for="row in rows" :key="row.id" class="line" :class="{ mine: row.senderId === self }">
            <small>{{ row.senderId === self ? '我' : peer.nickname }} · {{ time(row.createdAt) }}</small>
            <div class="bubble">
              <p v-if="row.content">{{ row.content }}</p>
              <router-link v-if="row.workId" :to="{ name: 'find', query: { work: row.workId } }">
                <el-icon><Link /></el-icon> {{ row.workTitle || '查看站内作品' }}
              </router-link>
            </div>
          </div>
        </div>
        <form v-if="canSend" class="composer" @submit.prevent="send">
          <div v-if="selectedWork" class="attachment">
            <el-icon><Link /></el-icon> {{ selectedWork.title || '站内作品' }}
            <el-button text @click="selectedWork = null">移除作品</el-button>
          </div>
          <el-input v-model="draft" type="textarea" :rows="2" maxlength="1000" show-word-limit aria-label="消息内容" placeholder="输入消息" />
          <el-button native-type="submit" type="primary" :loading="sending" :disabled="!draft.trim() && !selectedWork">发送</el-button>
        </form>
        <p v-else class="muted">当前关系仅可查看历史记录。</p>
      </template>
    </template>
  </section>
</template>

<style scoped>
.messages { max-width: 820px; margin: 0 auto; color: var(--el-text-color-primary); }
header, .recipient { display: flex; align-items: center; gap: 12px; }
header { justify-content: space-between; margin-bottom: 16px; }
h1 { margin: 0; font-size: 26px; overflow-wrap: anywhere; }
a { color: var(--el-color-primary-dark-2); text-underline-offset: 3px; }
.history { min-height: 200px; height: min(53dvh, 520px); overflow-y: auto; padding: 14px; border: 1px solid var(--el-border-color-light); border-radius: 12px; background: var(--el-fill-color-light); }
.line { display: flex; flex-direction: column; align-items: flex-start; margin: 9px 0 14px; }
.line.mine { align-items: flex-end; }
small, .muted { color: #526278; }
.bubble { max-width: 85%; padding: 8px 12px; background: white; border-radius: 10px; overflow-wrap: anywhere; }
.mine .bubble { background: var(--el-color-primary-light-8); }
.bubble p { margin: 0; white-space: pre-wrap; }
.bubble a { display: block; }
.composer { display: grid; gap: 8px; margin-top: 12px; }
.composer > .el-button { justify-self: end; }
.attachment { display: flex; gap: 6px; align-items: center; overflow-wrap: anywhere; }
.inbox { list-style: none; padding: 0; }
.inbox li { display: flex; align-items: center; border-bottom: 1px solid var(--el-border-color-lighter); }
.inbox a { display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0; padding: 12px 0; text-decoration: none; }
.inbox a span { min-width: 0; }
.inbox small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.inbox .el-tag { margin-left: auto; }
.older { display: flex; margin: 0 auto; }
</style>
