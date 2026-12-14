<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { authSession } from '@/api/signin.js'
import { isAdmin } from '@/stores/permissions.js'
import { dismissReminder, refreshInbox, reminders, unreadCount } from '@/stores/inbox.js'
import LogoutDialog from '@/components/LogoutDialog.vue'

const router = useRouter()
const logoutVisible = ref(false)
const deleting = ref(new Set())
const poll = () => { if (!document.hidden) refreshInbox().catch(() => {}) }
let timer
watch(() => authSession.value?.token, poll, { immediate: true })
onMounted(() => {
  timer = window.setInterval(poll, 8000)
  document.addEventListener('visibilitychange', poll)
})
onUnmounted(() => {
  window.clearInterval(timer)
  document.removeEventListener('visibilitychange', poll)
})

function handleSelect(index) {
  if (index === '/logout') logoutVisible.value = true
  else router.push(index)
}

async function dismiss(row) {
  deleting.value.add(row.id)
  try {
    await dismissReminder(row)
  } catch (error) {
    ElMessage.error(error.response?.data?.msg || error.message)
  } finally {
    deleting.value.delete(row.id)
  }
}
</script>

<template>
  <el-menu :default-active="$route.path" :default-openeds="['chat-menu']" @select="handleSelect">
    <el-menu-item index="/find"><el-icon><Promotion /></el-icon>发现,探索</el-menu-item>
    <el-menu-item index="/stars"><el-icon><Star /></el-icon>关注</el-menu-item>
    <el-menu-item index="/likes"><el-icon><Pointer /></el-icon>点赞的作品</el-menu-item>
    <el-menu-item v-if="authSession" index="/friends"><el-icon><UserFilled /></el-icon>好友</el-menu-item>
    <el-sub-menu v-if="authSession" index="chat-menu">
      <template #title>
        <el-icon><Message /></el-icon><span>聊天</span>
        <span v-if="unreadCount" class="unread-count" :aria-label="`${unreadCount} 条未读消息`">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
      </template>
      <el-menu-item index="/messages">全部聊天提醒</el-menu-item>
      <li v-for="row in reminders" :key="row.id" class="reminder">
        <router-link :to="{ name: 'messages', params: { peer: row.id } }" :title="row.nickname">
          <el-avatar :size="23" :src="row.avatarUrl">{{ row.nickname.slice(0, 1) }}</el-avatar>
          <span>{{ row.nickname }}</span>
          <b v-if="Number(row.unread)" :aria-label="`${row.unread} 条未读`">{{ row.unread }}</b>
        </router-link>
        <button v-if="!Number(row.unread)" type="button" class="dismiss"
          :aria-label="`删除与 ${row.nickname} 的已读提醒`" title="删除已读提醒"
          :disabled="deleting.has(row.id)" @click.stop="dismiss(row)">
          <el-icon><Close /></el-icon>
        </button>
      </li>
    </el-sub-menu>
    <el-menu-item v-if="authSession" index="/publish"><el-icon><Upload /></el-icon>发布作品</el-menu-item>
    <el-menu-item v-if="isAdmin" index="/batch-upload"><el-icon><FolderOpened /></el-icon>批量上传</el-menu-item>
    <el-menu-item v-if="isAdmin" index="/review"><el-icon><ChatDotRound /></el-icon>评论审核</el-menu-item>
    <el-sub-menu index="account-menu">
      <template #title><el-icon><User /></el-icon>我的账号</template>
      <el-menu-item index="/account"><el-icon><Stamp /></el-icon>我的主页</el-menu-item>
      <el-menu-item index="/setting"><el-icon><ElementPlus /></el-icon>账号设置</el-menu-item>
      <el-menu-item index="/logout"><el-icon><Ship /></el-icon>退出登录</el-menu-item>
    </el-sub-menu>
  </el-menu>
  <LogoutDialog v-model="logoutVisible" @confirmed="router.push('/find')" />
</template>

<style scoped>
.unread-count, .reminder b { background: #e7f2ff; color: #205a93; border-radius: 10px; padding: 0 6px; font-size: 11px; line-height: 18px; }
.unread-count { margin-left: 8px; }
.reminder { display: flex; min-height: 40px; align-items: center; margin: 1px 8px 1px 26px; border-radius: 6px; }
.reminder:hover, .reminder:focus-within, .reminder:has(.router-link-active) { background: var(--el-color-primary-light-9); }
.reminder a { flex: 1; min-width: 0; min-height: 40px; padding: 0 7px; display: flex; align-items: center; gap: 7px; color: var(--el-text-color-primary); text-decoration: none; font-size: 13px; }
.reminder a span:not(.el-avatar) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.reminder b { margin-left: auto; }
.dismiss { flex: 0 0 40px; min-height: 40px; display: grid; place-items: center; border: 0; border-radius: 6px; background: transparent; cursor: pointer; color: #526278; }
.dismiss:hover { background: var(--el-color-danger-light-9); color: var(--el-color-danger); }
</style>
