<template>
    <div v-if="message.type === 'system'" class="sys">
        <AppIcon name="info" />
        {{ message.text }}
        <time>{{ time }}</time>
    </div>

    <div v-else class="msg" :class="{ me: mine }">
        <div v-if="!mine" class="av">{{ initials(message.fromName) }}</div>
        <div class="msg-body">
            <div v-if="!mine" class="msg-name">{{ message.fromName || t('对端') }}</div>

            <template v-if="message.revoked">
                <div class="bubble">
                    <span class="revoked-text">{{ t('消息已撤回') }}</span>
                </div>
            </template>

            <template v-else-if="message.type === 'text'">
                <div class="bubble text-bubble">
                    <p class="text-content">{{ message.text }}</p>
                    <div v-if="mine" class="msg-actions">
                        <button type="button" :title="t('复制')" @click="copy"><AppIcon name="copy" /></button>
                        <button type="button" :title="t('撤回')" @click="$emit('recall', message.id)"><AppIcon name="trash" /></button>
                    </div>
                </div>
            </template>

            <template v-else-if="message.type === 'image'">
                <div class="bubble image-bubble">
                    <button type="button" @click="$emit('open-image', message)">
                        <div class="shot">
                            <img :src="message.image" :alt="t('图片')" loading="lazy">
                        </div>
                    </button>
                    <div v-if="mine" class="msg-actions">
                        <button type="button" :title="t('撤回')" @click="$emit('recall', message.id)"><AppIcon name="trash" /></button>
                    </div>
                </div>
            </template>

            <template v-else-if="message.type === 'file'">
                <div class="bubble">
                    <div class="file-card">
                        <div class="file-ico"><AppIcon name="file" /></div>
                        <div class="file-body">
                            <div class="file-name">{{ message.file.name }}</div>
                            <div class="file-meta">
                                <span>{{ formatBytes(message.file.size) }}</span>
                                <span :class="{ canceled: message.file.canceled }">{{ statusText }}</span>
                            </div>
                            <div class="progress">
                                <i :style="{ width: `${filePercent}%` }"></i>
                            </div>
                            <div class="file-status">
                                <span>{{ formatBytes(message.file.received) }} / {{ formatBytes(message.file.size) }}</span>
                                <span v-if="message.file.error" class="canceled">{{ message.file.error }}</span>
                                <span v-else-if="message.file.complete && mine">{{ t('已完成') }}</span>
                                <span v-else-if="message.file.complete && message.file.verified">{{ t('已校验') }}</span>
                                <span v-else-if="message.file.complete">{{ t('已保存') }}</span>
                                <span v-else-if="message.file.received >= message.file.size">{{ t('校验中') }}</span>
                                <span v-else>{{ t('接收中') }}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </template>

            <div class="msg-meta">
                {{ time }}
                <AppIcon v-if="mine && !message.revoked" name="check" />
            </div>
        </div>
    </div>
</template>

<script setup>
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import { formatBytes, formatTime, initials, percent } from '../lib/format'
import { copyText } from '../lib/clipboard'
import { toast } from '../lib/feedback'
import { t } from '../lib/i18n'
import { state } from '../store'

const props = defineProps({
    message: {
        type: Object,
        required: true
    }
})

defineEmits(['open-image', 'recall'])

const mine = computed(() => Boolean(props.message.mine || props.message.from === state.self.id))
const time = computed(() => formatTime(props.message.ts))

const filePercent = computed(() => {
    const file = props.message.file
    if (!file) return 0
    if (file.complete) return 100
    return percent(file.received || 0, file.size || 1)
})

const statusText = computed(() => {
    const file = props.message.file
    if (!file) return ''
    if (file.canceled) return t('已取消')
    if (file.complete) return '100%'
    return `${filePercent.value}%`
})

async function copy() {
    const ok = await copyText(props.message.text || '')
    if (ok) toast.success(t('已复制'))
}
</script>
