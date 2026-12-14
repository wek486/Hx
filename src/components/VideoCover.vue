<script setup>
defineProps({ src: { type: String, required: true } })
</script>

<template>
  <span class="video-cover">
    <video :src="src + '#t=0.1'" preload="metadata" muted playsinline tabindex="-1" aria-hidden="true" />
    <span><el-icon><VideoPlay /></el-icon>视频</span>
  </span>
</template>

<style scoped>
.video-cover { position: relative; display: block; aspect-ratio: 16 / 9; background: #26354a; }
video { display: block; width: 100%; height: 100%; object-fit: cover; }
.video-cover > span { position: absolute; display: flex; align-items: center; gap: 4px; left: 8px; bottom: 8px; padding: 4px 8px; border-radius: 5px; background: #26354a; color: white; font-size: 12px; }
</style>

