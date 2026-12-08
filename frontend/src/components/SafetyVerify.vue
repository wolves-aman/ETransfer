<template>
    <Teleport to="body">
        <Transition name="modal" appear>
            <div v-if="open" class="dialog-veil">
                <div ref="cardRef" class="dialog-card safety-card" role="dialog" aria-modal="true" aria-labelledby="safety-title" tabindex="-1">
                    <div class="dialog-head">
                        <span class="dialog-ic"><AppIcon name="shield" /></span>
                        <span class="mono-label">VERIFY</span>
                    </div>
                    <h3 id="safety-title">{{ t('验证安全码') }}</h3>
                    <p>{{ t('请通过语音、当面或其他可信渠道，与对方核对下面这组安全码。') }}</p>
                    <div class="safety-code" aria-label="safety code">
                        <span v-for="(group, index) in groups" :key="index">{{ group }}</span>
                    </div>
                    <p class="panel-note">{{ t('安全码一致才能确认双方之间没有中间人。') }}</p>
                    <div class="dialog-actions">
                        <button class="btn ghost sm" type="button" @click="$emit('reject')">
                            {{ t('不一致，终止') }}
                        </button>
                        <button class="btn primary sm" type="button" data-autofocus :disabled="confirmed" @click="$emit('confirm')">
                            {{ confirmed ? t('等待对方确认…') : t('安全码一致') }}
                        </button>
                    </div>
                </div>
            </div>
        </Transition>
    </Teleport>
</template>

<script setup>
import { computed, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import { t } from '../lib/i18n'
import { useFocusTrap } from '../lib/focus-trap'

const props = defineProps({
    open: { type: Boolean, default: false },
    code: { type: String, default: '' },
    confirmed: { type: Boolean, default: false }
})

defineEmits(['confirm', 'reject'])

const cardRef = ref(null)
useFocusTrap(computed(() => props.open), cardRef)

const groups = computed(() => {
    const value = String(props.code || '')
    return [value.slice(0, 3), value.slice(3, 6)].filter(Boolean)
})
</script>
