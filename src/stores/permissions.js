import { ref, watch } from 'vue'
import { authSession } from '@/api/signin.js'
import request from '@/utils/axios/axios'

export const isAdmin = ref(false)
export const permissionsLoading = ref(false)
export const permissionsError = ref('')

export async function loadPermissions() {
  const token = authSession.value?.token
  isAdmin.value = false
  permissionsError.value = ''
  permissionsLoading.value = !!token
  if (!token) return
  try {
    const { data } = await request.get('/social/me/permissions')
    if (token === authSession.value?.token) isAdmin.value = data.admin === true
  } catch {
    if (token === authSession.value?.token) permissionsError.value = '权限校验失败，请重试'
  } finally {
    if (token === authSession.value?.token) permissionsLoading.value = false
  }
}

watch(() => authSession.value?.token, loadPermissions, { immediate: true })

