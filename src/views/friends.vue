<script setup>
import { computed, ref, watch } from 'vue'
import { authSession } from '@/api/signin.js'
import request from '@/utils/axios/axios'
import { resolveApiMedia } from '@/utils/axios/media.js'

const friends = ref([])
const matches = ref(null)
const keyword = ref('')
const error = ref('')
const busy = ref(false)
const sections = computed(() => [
  { label: '我的好友', kind: 'friend', items: friends.value.filter(row => !row.blocked && row.status === 'ACCEPTED') },
  { label: '收到的申请', kind: 'incoming', items: friends.value.filter(row => !row.blocked && row.status === 'PENDING' && row.requestedBy !== authSession.value?.user?.id) },
  { label: '发出的申请', kind: 'outgoing', items: friends.value.filter(row => !row.blocked && row.status === 'PENDING' && row.requestedBy === authSession.value?.user?.id) },
  { label: '已拉黑', kind: 'blocked', items: friends.value.filter(row => row.blocked) }
])
const message = error => error.response?.data?.msg || error.message

async function load() {
  const token = authSession.value?.token
  if (!token) return
  const { data } = await request.get('/social/friends')
  if (token !== authSession.value?.token) return
  resolveApiMedia(data, request.defaults.baseURL)
  friends.value = data
}

async function run(task) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await task() }
  catch (err) { error.value = message(err) }
  finally { busy.value = false }
}

async function search() {
  const term = keyword.value.trim()
  if (!term) { matches.value = null; return }
  const token = authSession.value?.token
  await run(async () => {
    const { data } = await request.get('/social/friends/search', { params: { keyword: term } })
    if (token !== authSession.value?.token) return
    resolveApiMedia(data, request.defaults.baseURL)
    matches.value = data
  })
}

async function change(person, action) {
  await run(async () => {
    const path = `/social/friends/${person.id}`
    if (action === 'request') {
      await request.put(path + '/request')
      matches.value = matches.value?.filter(row => row.id !== person.id) ?? null
    } else if (action === 'accept' || action === 'reject') {
      await request.patch(path + '/request', { accept: action === 'accept' })
    } else if (action === 'block') {
      await request.put(path + '/block')
    } else {
      await request.delete(path + '/block')
    }
    await load()
  })
}

watch(() => authSession.value?.token, async () => {
  friends.value = []
  matches.value = null
  error.value = ''
  try { await load() }
  catch (err) { error.value = message(err) }
}, { immediate: true })
</script>

<template>
  <section class="friends-page">
    <h1>好友</h1>
    <router-link v-if="!authSession" :to="{ path: '/login', query: { redirect: '/friends' } }">登录后查看好友</router-link>
    <template v-else>
      <form class="search" @submit.prevent="search">
        <el-input v-model="keyword" aria-label="用户名或昵称" placeholder="搜索用户名或昵称" maxlength="32" clearable @clear="matches = null" />
        <el-button type="primary" native-type="submit" :loading="busy">找好友</el-button>
      </form>
      <el-alert v-if="error" type="error" :title="error" :closable="false" show-icon />
      <section v-if="matches">
        <h2>搜索结果</h2>
        <p v-if="!matches.length" class="empty">没有可添加的用户。</p>
        <ul v-else>
          <li v-for="person in matches" :key="person.id">
            <el-avatar :size="42" :src="person.avatarUrl">{{ person.nickname.slice(0, 1) }}</el-avatar>
            <div class="person"><strong>{{ person.nickname }}</strong><small>@{{ person.username }}</small><p v-if="person.bio">{{ person.bio }}</p></div>
            <el-button :disabled="busy" @click="change(person, 'request')">发送申请</el-button>
          </li>
        </ul>
      </section>
      <section v-for="group in sections.filter(group => group.items.length || group.kind === 'friend')" :key="group.kind">
        <h2>{{ group.label }}</h2>
        <p v-if="!group.items.length" class="empty">还没有好友，可以用上方搜索发送申请。</p>
        <ul v-else>
          <li v-for="person in group.items" :key="person.id">
            <el-avatar :size="42" :src="person.avatarUrl">{{ person.nickname.slice(0, 1) }}</el-avatar>
            <div class="person"><strong>{{ person.nickname }}</strong><small>@{{ person.username }}</small><p v-if="person.bio">{{ person.bio }}</p></div>
            <div class="actions" v-if="group.kind === 'friend'">
              <router-link class="el-button" :to="{ name: 'messages', params: { peer: person.id } }">聊天</router-link>
              <el-popconfirm :title="`拉黑 ${person.nickname}？解除后需要重新申请好友。`" @confirm="change(person, 'block')">
                <template #reference><el-button text :disabled="busy">拉黑</el-button></template>
              </el-popconfirm>
            </div>
            <div class="actions" v-else-if="group.kind === 'incoming'">
              <el-button type="primary" :disabled="busy" @click="change(person, 'accept')">接受</el-button>
              <el-button :disabled="busy" @click="change(person, 'reject')">拒绝</el-button>
            </div>
            <span v-else-if="group.kind === 'outgoing'" class="empty">等待处理</span>
            <el-button v-else :disabled="busy" @click="change(person, 'unblock')">解除拉黑</el-button>
          </li>
        </ul>
      </section>
    </template>
  </section>
</template>

<style scoped>
.friends-page { max-width: 760px; margin: 0 auto; color: var(--el-text-color-primary); }
h1 { margin: 0 0 20px; font-size: 26px; }
h2 { margin: 28px 0 8px; font-size: 17px; }
.search, .actions { display: flex; gap: 8px; align-items: center; }
.actions :deep(.el-button + .el-button) { margin-left: 0; }
.search { max-width: 460px; margin-bottom: 14px; }
ul { margin: 0; padding: 0; list-style: none; }
li { display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 12px 0; border-bottom: 1px solid var(--el-border-color-lighter); flex-wrap: wrap; }
li .el-avatar { flex-shrink: 0; }
.person { flex: 1 1 130px; min-width: 0; overflow-wrap: anywhere; }
small, .empty { color: #526278; }
small { display: block; margin: 3px 0 0; }
p { margin: 6px 0 0; font-size: 14px; }
</style>
