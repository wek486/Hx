<script setup>
import { computed, ref, watch } from 'vue'
import { authSession } from '@/api/signin.js'
import { isAdmin, loadPermissions, permissionsError, permissionsLoading } from '@/stores/permissions.js'
import request from '@/utils/axios/axios'

const props = defineProps({ batch: Boolean })
const accepted = '.jpg,.jpeg,.png,.gif,.webp,.mp4,.webm'
const queue = ref([])
const title = ref('')
const category = ref('')
const uploading = ref(false)
const error = ref('')
const fileInput = ref(null)
const permitted = computed(() => !!authSession.value && (!props.batch || isAdmin.value))
const remaining = computed(() => queue.value.filter(row => row.state === 'ready' || row.state === 'failed'))
let sequence = 0
let generation = 0

watch([() => props.batch, () => authSession.value?.token], () => {
  generation++
  queue.value = []
  title.value = ''
  category.value = ''
  error.value = ''
  uploading.value = false
})

function select(event) {
  const files = Array.from(event.target.files)
  event.target.value = ''
  if (!files.length || uploading.value) return
  error.value = ''
  if (props.batch && files.length + queue.value.length > 20) {
    error.value = '队列最多 20 个文件，请移除部分文件后再添加。'
    return
  }
  const entries = files.map(file => {
    const extension = '.' + file.name.split('.').at(-1).toLowerCase()
    const limit = ['.mp4', '.webm'].includes(extension) ? 200 : 10
    let issue = ''
    if (!accepted.split(',').includes(extension)) issue = '暂不支持此格式'
    else if (!file.size) issue = '文件为空'
    else if (file.size > limit * 1024 * 1024) issue = `超过 ${limit} MB`
    return { id: ++sequence, file, state: issue ? 'invalid' : 'ready', issue, progress: 0, work: null }
  })
  if (props.batch) queue.value.push(...entries)
  else queue.value = entries.slice(0, 1)
}

function remove(row) {
  queue.value = queue.value.filter(item => item.id !== row.id)
}

async function upload() {
  if (uploading.value || !permitted.value || !remaining.value.length || !props.batch && !title.value.trim()) return
  const current = generation
  const batch = props.batch
  const rows = remaining.value
  uploading.value = true
  try {
    for (const row of rows) {
      if (current !== generation || !permitted.value) break
      row.state = 'uploading'
      row.progress = 0
      row.issue = ''
      const body = new FormData()
      body.append(batch ? 'files' : 'file', row.file)
      body.append('category', category.value)
      if (!batch) body.append('title', title.value.trim())
      try {
        const { data } = await request.post(batch ? '/social/admin/works/batch' : '/social/works', body, {
          timeout: 0,
          onUploadProgress: event => {
            if (event.total) row.progress = Math.min(99, Math.round(event.loaded / event.total * 100))
          }
        })
        if (batch && !data[0]?.ok) throw new Error(data[0]?.error || '文件上传失败')
        row.work = batch ? data[0].work : data
        row.state = 'done'
        row.progress = 100
      } catch (err) {
        row.issue = err.response?.data?.msg || err.message
        row.state = 'failed'
      }
    }
  } finally {
    if (current === generation) uploading.value = false
  }
}

function size(bytes) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
</script>

<template>
  <section class="publish">
    <h1>{{ batch ? '批量上传' : '发布作品' }}</h1>
    <router-link v-if="!authSession" :to="{ path: '/login', query: { redirect: $route.fullPath } }">登录后继续</router-link>
    <p v-else-if="batch && permissionsLoading">正在检查管理员权限…</p>
    <div v-else-if="batch && permissionsError">
      <el-alert :title="permissionsError" type="error" :closable="false" />
      <el-button text @click="loadPermissions">重试</el-button>
    </div>
    <el-alert v-else-if="!permitted" title="此功能仅向管理员开放" type="warning" :closable="false" />
    <template v-else>
      <details v-if="batch" class="help" open>
        <summary>批量上传使用帮助</summary>
        <ol>
          <li>点击「选择文件」。在 Windows 文件选择器里按住 Ctrl 点选，或按住 Shift 选中一段连续文件。图片和视频可以混选，最多添加 20 个文件。</li>
          <li>确认文件列表和统一分类，然后点击「上传并发布」。每个文件独立发布，作品标题取文件名去掉扩展名后的部分，最长 120 字。</li>
          <li>上传结束后可逐项查看作品。失败项会保留在队列里，可以重试。清除已发布项后可继续添加文件。若连接中断，请先在发现页的「最新」确认作品是否已经发布。</li>
        </ol>
      </details>
      <p class="formats">图片 JPG / PNG / GIF / WebP，单个最多 10 MB。视频 MP4 / WebM，单个最多 200 MB。MP4 建议使用 H.264 + AAC。</p>
      <form class="form" @submit.prevent="upload">
        <div v-if="!batch" class="field">
          <label for="work-title">作品标题</label>
          <el-input id="work-title" v-model="title" :maxlength="120" show-word-limit :disabled="uploading" />
        </div>
        <div class="field">
          <label for="work-category">作品分类</label>
          <el-select id="work-category" v-model="category" :disabled="uploading" placeholder="不分类">
            <el-option label="不分类" value="" />
            <el-option label="二次元" value="二次元" />
            <el-option label="cosplay" value="cosplay" />
          </el-select>
        </div>
        <input ref="fileInput" type="file" hidden :accept="accepted" :multiple="batch" @change="select" />
        <el-button class="choose" :disabled="uploading" @click="fileInput.click()">{{ !batch && queue.length ? '更换文件' : '选择文件' }}</el-button>
        <el-alert v-if="error" :title="error" type="error" :closable="false" />
        <ul v-if="queue.length" class="files">
          <li v-for="row in queue" :key="row.id">
            <div class="file-info">
              <strong>{{ row.file.name }}</strong> <small>{{ size(row.file.size) }}</small>
              <el-progress v-if="row.state === 'uploading'" :percentage="row.progress" :stroke-width="5" />
              <p v-if="row.issue" class="issue" role="status">{{ row.issue }}</p>
            </div>
            <router-link v-if="row.work" :to="{ name: 'find', query: { work: row.work.id } }">查看作品</router-link>
            <el-button v-else text :disabled="uploading" :aria-label="`移除 ${row.file.name}`" @click="remove(row)">移除</el-button>
          </li>
        </ul>
        <el-button v-if="batch && queue.some(row => row.state === 'done')" class="choose" text
          :disabled="uploading" @click="queue = queue.filter(row => row.state !== 'done')">清除已发布项</el-button>
        <div class="submit">
          <p v-if="queue.some(row => row.state === 'done')" role="status">已发布 {{ queue.filter(row => row.state === 'done').length }} 件作品</p>
          <el-button type="primary" native-type="submit" :loading="uploading" :disabled="!remaining.length || !batch && !title.trim()">
            {{ batch ? remaining.length && remaining.every(row => row.state === 'failed') ? '重试失败项' : '上传并发布' : '发布作品' }}
          </el-button>
        </div>
      </form>
    </template>
  </section>
</template>

<style scoped>
.publish { max-width: 720px; margin: 0 auto; color: var(--el-text-color-primary); }
h1 { font-size: 26px; margin: 0 0 18px; }
.help { border: 1px solid var(--el-border-color-light); border-radius: 12px; padding: 14px 16px; background: var(--el-fill-color-light); }
summary { font-weight: 600; cursor: pointer; }
ol { margin: 10px 0 0; padding-left: 22px; font-size: 14px; line-height: 1.65; }
.formats, small { color: #526278; }
.formats { font-size: 14px; line-height: 1.6; }
.form { display: grid; gap: 14px; margin-top: 16px; }
.field { display: grid; gap: 6px; max-width: 420px; }
label { font-weight: 600; font-size: 14px; }
.choose { justify-self: start; }
.files { padding: 0; list-style: none; margin: 0; }
.files li { display: flex; align-items: center; justify-content: space-between; gap: 12px; border-bottom: 1px solid var(--el-border-color-lighter); padding: 10px 0; }
.file-info { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.file-info strong { font-size: 14px; }
.issue { color: #a52626; margin: 4px 0 0; font-size: 13px; }
a { color: var(--el-color-primary-dark-2); }
.submit { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; }
.submit p { margin: 0; }
</style>
