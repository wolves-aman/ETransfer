<template>
    <section class="screen landing">
        <div class="screen-bg" aria-hidden="true">
            <i class="glow g1"></i><i class="glow g2"></i><i class="glow g3"></i>
            <div class="scan"></div>
        </div>

        <header class="topbar">
            <a class="brand" href="#" @click.prevent>
                <BrandMark />
                <span class="brand-name">ETRANSFER</span>
                <span class="brand-beta">BETA</span>
            </a>
            <nav class="topnav">
                <a href="#features">{{ t('端到端加密') }}</a>
                <a href="#features">{{ t('无需安装') }}</a>
                <a href="https://github.com/wolves-aman/ETransfer" target="_blank" rel="noreferrer">
                    GITHUB <AppIcon name="external" />
                </a>
            </nav>
            <LangSwitch />
            <div class="net-pill" :class="state.connection">
                <i class="dot"></i>
                {{ connectionLabel }}
                <button v-if="state.connection === 'offline'" @click="actions.retryConnection()">{{ t('重试') }}</button>
            </div>
        </header>

        <main id="main" class="landing-main" tabindex="-1">
            <div class="hero">
                <div class="eyebrow"><span class="eyebrow-line"></span> PEER-TO-PEER / NO CLOUD / NO TRACE</div>
                <h1>{{ t('文件不落地，') }}<br><span class="grad-text">{{ t('直达') }}</span>{{ t('对方屏幕') }}<span class="cursor"></span></h1>
                <p class="lede">{{ t('基于 WebRTC 的点对点传输。文件、图片、语音与屏幕画面在两端之间加密直连，服务器只负责牵线，不保存任何内容。') }}</p>

                <div class="hero-facts">
                    <div class="fact"><strong>0<small>KB</small></strong><span>{{ t('云端留存') }}</span></div>
                    <div class="fact"><strong>2<small>PEERS</small></strong><span>{{ t('1 对 1 房间') }}</span></div>
                    <div class="fact"><strong>0<small>ACCOUNT</small></strong><span>{{ t('无需账号') }}</span></div>
                    <div class="fact"><strong>{{ state.stats.roomsCreated ?? '—' }}<small>ROOMS</small></strong><span>{{ t('累计创建') }}</span></div>
                </div>

                <div class="chips" id="features">
                    <span class="chip"><AppIcon name="zap" /> {{ t('WebRTC 直连') }}</span>
                    <span class="chip"><AppIcon name="lock" /> {{ t('DTLS 加密') }}</span>
                    <span class="chip"><AppIcon name="users" /> {{ t('1 对 1 直连') }}</span>
                    <span class="chip"><AppIcon name="shield" /> {{ t('房间密码') }}</span>
                    <span class="chip"><AppIcon name="clock" /> {{ t('一次性会话') }}</span>
                </div>
            </div>

            <div class="portal">
                <div class="orbit o1"><i></i></div>
                <div class="orbit o2"><i></i></div>
                <div class="orbit o3"></div>
                <span class="float-tag t1">DTLS 1.2</span>
                <span class="float-tag t3">WEBRTC / SCTP</span>

                <form class="create-card" @submit.prevent="submit">
                    <i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i>
                    <div class="card-head">
                        <span class="mono-label">{{ mode === 'create' ? 'NEW 1:1 CHANNEL' : 'JOIN 1:1 CHANNEL' }}</span>
                        <span class="secure"><AppIcon name="lock" /> END-TO-END</span>
                    </div>

                    <div v-if="capability" class="capability-alert" role="alert">
                        <AppIcon name="alert" />
                        <div>
                            <strong>{{ t(capability.title) }}</strong>
                            <p>{{ t(capability.body) }}</p>
                        </div>
                    </div>

                    <div class="mode-switch">
                        <button type="button" :class="{ on: mode === 'create' }" @click="switchMode('create')">{{ t('创建通道') }}</button>
                        <button type="button" :class="{ on: mode === 'join' }" @click="switchMode('join')">{{ t('加入通道') }}</button>
                    </div>

                    <h2>{{ mode === 'create' ? t('建立传输通道') : t('进入传输通道') }}</h2>
                    <p class="card-sub">
                        {{ mode === 'create'
                            ? t('生成一条一次性邀请链接，对方打开即可进入同一通道。')
                            : t('输入对方发来的短码，如果房间设置了密码请一并填写。') }}
                    </p>

                    <div class="form-stack" style="margin-top: 18px">
                        <div>
                            <label class="compact-label" for="name">{{ t('你的昵称') }} <span>{{ t('最多 24 字') }}</span></label>
                            <div class="input-shell small">
                                <AppIcon name="user" />
                                <input id="name" v-model="form.name" maxlength="24" :placeholder="t('例如 Aman')" autocomplete="nickname">
                            </div>
                        </div>

                        <div>
                            <label class="compact-label" for="code">
                                {{ t('房间短码') }}
                                <span>{{ mode === 'create' ? t('留空自动生成') : t('必填') }}</span>
                            </label>
                            <div class="input-shell small">
                                <AppIcon name="hash" />
                                <input
                                    id="code"
                                    :value="form.code"
                                    maxlength="12"
                                    :placeholder="t('例如 A7F3K2')"
                                    autocomplete="off"
                                    spellcheck="false"
                                    @input="onCodeInput"
                                >
                                <button v-if="mode === 'create'" class="ghost-chip" type="button" @click="randomCode">{{ t('随机') }}</button>
                            </div>
                        </div>

                        <div v-if="mode === 'join'">
                            <label class="compact-label" for="join-password">{{ t('房间密码') }} <span>{{ t('没有则留空') }}</span></label>
                            <div class="input-shell small">
                                <AppIcon name="key" />
                                <input
                                    id="join-password"
                                    v-model="form.password"
                                    type="password"
                                    maxlength="64"
                                    :placeholder="t('房间密码')"
                                    autocomplete="current-password"
                                >
                            </div>
                        </div>

                        <template v-if="mode === 'create'">
                            <button class="advanced-toggle" type="button" @click="advanced = !advanced">
                                <span>{{ t('设置房间密码') }}</span>
                                <AppIcon :name="advanced ? 'shrink' : 'expand'" />
                            </button>

                            <div v-if="advanced" class="advanced-panel">
                                <div class="switch-row">
                                    <div>
                                        <strong>{{ t('设置房间密码') }}</strong>
                                        <small>{{ t('加入时需要输入密码') }}</small>
                                    </div>
                                    <button
                                        class="switch"
                                        :class="{ on: form.usePassword }"
                                        type="button"
                                        :aria-pressed="form.usePassword"
                                        @click="form.usePassword = !form.usePassword"
                                    ></button>
                                </div>

                                <div v-if="form.usePassword">
                                    <div class="input-shell small">
                                        <AppIcon name="key" />
                                        <input
                                            v-model="form.password"
                                            type="password"
                                            maxlength="64"
                                            :placeholder="t('至少 4 位字符')"
                                            autocomplete="new-password"
                                        >
                                    </div>
                                </div>

                                <div class="switch-row">
                                    <div>
                                        <strong>{{ t('一次性会话') }}</strong>
                                        <small>{{ t('当前版本固定为一次性会话；任一方离开即结束') }}</small>
                                    </div>
                                    <span class="meta-chip">ALWAYS</span>
                                </div>
                            </div>
                        </template>
                    </div>

                    <p v-if="error" class="error-line">{{ error }}</p>

                    <button class="btn primary" type="submit" :disabled="busy || Boolean(blockingCode)">
                        <AppIcon v-if="busy" name="refresh" class="spin" />
                        {{ busy ? t('正在建立通道…') : (mode === 'create' ? t('创建房间') : t('加入房间')) }}
                        <AppIcon v-if="!busy" name="arrow" />
                    </button>

                    <div class="join-line">
                        {{ mode === 'create' ? t('已有房间号？') : t('还没有房间？') }}
                        <a href="#" @click.prevent="switchMode(mode === 'create' ? 'join' : 'create')">
                            {{ mode === 'create' ? t('直接加入') : t('创建一个') }}
                        </a>
                    </div>

                    <div class="card-foot">
                        <span>{{ mode === 'create' ? '01' : '02' }} / 03</span>
                        <span class="foot-secure"><i></i> SECURE HANDSHAKE</span>
                    </div>
                </form>
            </div>
        </main>

        <footer class="screen-foot">
            <span>ETRANSFER / 2026</span>
            <span>FILES NEVER TOUCH THE CLOUD</span>
        </footer>
    </section>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import BrandMark from './BrandMark.vue'
import LangSwitch from './LangSwitch.vue'
import { state, actions } from '../store'
import { t } from '../lib/i18n'
import { capabilityMessage, blockingCapability } from '../lib/capabilities'

const blockingCode = blockingCapability()
const capability = capabilityMessage(blockingCode)
const mode = ref(state.initialCode ? 'join' : 'create')
const advanced = ref(false)
const busy = ref(false)
const error = ref('')

const form = reactive({
    name: state.name || '',
    code: state.initialCode || '',
    password: '',
    usePassword: false
})

const connectionLabel = computed(() => {
    if (state.connection === 'online') return t('信令节点在线')
    if (state.connection === 'connecting') return t('正在连接')
    if (state.connection === 'idle') return t('信令按需连接')
    return t('信令节点离线')
})


onMounted(() => {
    actions.loadStats()
})

function switchMode(next) {
    mode.value = next
    error.value = ''
    if (next === 'join') {
        advanced.value = false
    }
}

function onCodeInput(event) {
    form.code = event.target.value
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 12)
    event.target.value = form.code
}

function randomCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    let code = ''
    for (let i = 0; i < 6; i += 1) {
        code += alphabet[Math.floor(Math.random() * alphabet.length)]
    }
    form.code = code
}

async function submit() {
    if (blockingCode) return
    error.value = ''
    const code = form.code.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase()

    if (mode.value === 'join' && code.length < 4) {
        error.value = t('请输入至少 4 位房间短码。')
        return
    }
    if (mode.value === 'create' && code && (code.length < 4 || code.length > 12)) {
        error.value = t('房间短码需要 4~12 位。')
        return
    }
    if (form.usePassword && mode.value === 'create' && form.password.length < 4) {
        error.value = t('房间密码至少 4 位字符。')
        return
    }

    busy.value = true
    try {
        if (mode.value === 'create') {
            await actions.createRoom({
                code,
                password: form.usePassword ? form.password : '',
                name: form.name
            })
        } else {
            await actions.joinRoom({
                code,
                password: form.password,
                name: form.name
            })
        }
    } catch (err) {
        error.value = err.message || t('操作失败，请稍后重试。')
    } finally {
        busy.value = false
    }
}
</script>
