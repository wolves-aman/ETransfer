<template>
    <section class="screen room room-screen" @dragenter.prevent="onDragEnter" @dragover.prevent @dragleave="onDragLeave" @drop.prevent="onDrop">
        <div class="screen-bg" aria-hidden="true">
            <i class="glow g1"></i><i class="glow g2"></i><i class="glow g3"></i>
            <div class="scan"></div>
        </div>

        <header class="topbar">
            <a class="brand" href="#" @click.prevent>
                <BrandMark />
                <span class="brand-name">ETRANSFER</span>
            </a>
            <div class="room-chip">
                <span>ROOM</span>
                <strong>{{ groupedCode }}</strong>
                <button class="mini-btn" type="button" :aria-label="t('复制房间号')" @click="copyCode">
                    <AppIcon name="copy" />
                </button>
            </div>

            <div class="topbar-actions">
                <span class="status-pill live">
                    <i class="dot"></i>
                    {{ connectedPeers.length + 1 }} ONLINE
                </span>
                <LangSwitch />
                <button class="icon-btn tip" type="button" :data-tip="t('邀请 / 二维码')" :aria-label="t('邀请 / 二维码')" @click="state.ui.inviteOpen = true">
                    <AppIcon name="qr" />
                </button>
                <button class="icon-btn tip" type="button" :data-tip="t('传输队列')" :aria-label="t('传输队列')" @click="state.ui.queueOpen = true">
                    <AppIcon name="upload" />
                    <span v-if="activeTransfers" class="badge-count">{{ activeTransfers }}</span>
                </button>
                <button class="icon-btn tip" type="button" :data-tip="t('房间日志')" :aria-label="t('房间日志')" @click="state.ui.logsOpen = true">
                    <AppIcon name="terminal" />
                </button>
                <button class="btn ghost sm" type="button" @click="leaveRoom">{{ t('离开') }}</button>
            </div>
        </header>

        <main id="main" class="room-main" tabindex="-1">
            <aside class="rail">
                <div class="panel">
                    <div class="panel-head"><span>{{ t('通道状态') }}</span><span class="secure"><AppIcon name="lock" /> LIVE</span></div>
                    <div class="nodes">
                        <div class="node"><div class="node-core">{{ initials(state.self.name) }}</div><span>{{ t('你') }}</span></div>
                        <div class="beam"></div>
                        <div class="node peer">
                            <div class="node-core multi">
                                {{ state.peers.length ? `${state.peers.length}` : '··' }}
                            </div>
                            <span>{{ state.peers.length ? t('对端') : t('等待') }}</span>
                        </div>
                    </div>
                    <div class="meta-grid">
                        <div><span>PROTOCOL</span><strong>WebRTC 1:1</strong></div>
                        <div><span>ENCRYPTION</span><strong>DTLS 1.2</strong></div>
                    </div>
                    <div class="room-meta-chips">
                        <span v-if="state.room.hasPassword" class="meta-chip"><AppIcon name="key" /> {{ t('密码保护') }}</span>
                        <span class="meta-chip warn"><AppIcon name="zap" /> {{ t('一次性会话') }}</span>
                        <span class="meta-chip" :class="{ warn: !state.verification.verified }">
                            <AppIcon name="shield" /> {{ state.verification.verified ? t('安全码已验证') : t('未验证') }}
                        </span>
                        <span v-if="state.verification.verified" class="meta-chip">
                            <AppIcon name="wifi" /> {{ state.diagnostics.relay === null ? t('诊断中') : state.diagnostics.relay ? t('TURN 中继') : t('P2P 直连') }}
                        </span>
                    </div>
                </div>

                <div class="panel">
                    <div class="panel-head">
                        <span>{{ t('邀请链接') }}</span>
                        <button class="mini-btn" type="button" :aria-label="t('二维码')" @click="state.ui.inviteOpen = true">
                            <AppIcon name="qr" />
                        </button>
                    </div>
                    <div class="link-box" @click="copyLink">
                        <span>{{ roomLink }}</span>
                        <AppIcon name="copy" style="width: 12px; height: 12px; color: var(--dim)" />
                    </div>
                    <p class="panel-note">
                        {{ t('1 对 1 加密会话，关闭页面即结束。') }}
                    </p>
                </div>

                <div class="panel quick-panel">
                    <div class="panel-head"><span>{{ t('快速发送') }}</span><span class="mono-label">DROP / PASTE</span></div>
                    <div class="quick">
                        <button type="button" :disabled="!state.verification.verified" @click="openPicker('file')">
                            <span class="quick-ico"><AppIcon name="file" /></span>
                            <span><strong>{{ t('文件') }}</strong><small>{{ t('多选 / 任意格式') }}</small></span>
                        </button>
                        <button type="button" :disabled="!state.verification.verified" @click="openPicker('image')">
                            <span class="quick-ico"><AppIcon name="image" /></span>
                            <span><strong>{{ t('图片') }}</strong><small>{{ t('粘贴 / 压缩') }}</small></span>
                        </button>
                        <button type="button" :disabled="!state.verification.verified" @click="openPicker('folder')">
                            <span class="quick-ico"><AppIcon name="folder" /></span>
                            <span><strong>{{ t('文件夹') }}</strong><small>{{ t('递归发送') }}</small></span>
                        </button>
                        <button type="button" :disabled="!state.verification.verified || !capabilities.displayMedia" @click="toggleScreen">
                            <span class="quick-ico"><AppIcon name="monitor" /></span>
                            <span><strong>{{ state.media.sharing ? t('停止共享') : t('共享屏幕') }}</strong><small>{{ t('含系统音频') }}</small></span>
                        </button>
                    </div>
                </div>

                <div class="secure-note">
                    <AppIcon name="shield" />
                    <p><strong>{{ t('端到端加密') }}</strong>{{ t('文件只在双方之间直连，服务器只转发信令。') }}</p>
                </div>
            </aside>

            <section class="chat">
                <div class="chat-head">
                    <div class="avatar-stack">
                        <span class="av">{{ initials(state.self.name) }}</span>
                        <span
                            v-for="peer in state.peers.slice(0, 2)"
                            :key="peer.id"
                            class="av peer"
                        >{{ initials(peer.name) }}</span>
                        <span v-if="state.peers.length > 2" class="av peer">+{{ state.peers.length - 2 }}</span>
                    </div>
                    <div class="chat-title">
                        <div class="chat-title-row">
                            <strong>{{ state.peers.length ? (state.verification.verified ? t('加密通道已连接') : t('等待安全码验证')) : t('等待对端加入') }}</strong>
                        </div>
                        <small><i class="dot"></i> {{ statusText }}</small>
                    </div>

                    <div class="chat-actions">
                        <button class="icon-btn tip" type="button" :data-tip="t('搜索消息')" @click="state.ui.searchOpen = !state.ui.searchOpen">
                            <AppIcon name="search" />
                        </button>
                        <button class="icon-btn tip" type="button" :disabled="!state.verification.verified || !capabilities.userMedia" :class="{ 'tool-active': state.media.micOn }" :data-tip="t('麦克风')" @click="actions.toggleMic()">
                            <AppIcon :name="state.media.micOn ? 'mic' : 'mic-off'" />
                        </button>
                        <button class="icon-btn tip" type="button" :disabled="!state.verification.verified || !capabilities.userMedia" :class="{ 'tool-active': state.media.camOn }" :data-tip="t('摄像头')" @click="actions.toggleCam()">
                            <AppIcon :name="state.media.camOn ? 'camera' : 'camera-off'" />
                        </button>
                        <button class="icon-btn tip" type="button" :disabled="!state.verification.verified || !capabilities.displayMedia" :class="{ 'tool-active': state.media.sharing }" :data-tip="t('屏幕共享')" @click="toggleScreen">
                            <AppIcon name="monitor" />
                        </button>
                        <button v-if="state.media.active" class="icon-btn tip danger" type="button" :data-tip="t('结束通话')" @click="actions.hangupMedia()">
                            <AppIcon name="phone-off" />
                        </button>
                    </div>
                </div>

                <div v-if="state.ui.searchOpen" class="search-strip">
                    <AppIcon name="search" />
                    <input v-model="state.ui.search" :placeholder="t('搜索消息、文件名或对端…')" autofocus>
                    <button v-if="state.ui.search" type="button" :aria-label="t('清空')" @click="state.ui.search = ''">
                        <AppIcon name="x" />
                    </button>
                </div>

                <div ref="listRef" class="chat-body" @scroll="onScroll">
                    <div v-if="!filteredMessages.length" class="empty-chat">
                        <BrandMark class="portal-mark" />
                        <strong>{{ state.ui.search ? t('没有匹配的消息') : t('通道已就绪') }}</strong>
                        <small v-if="state.ui.search">{{ t('换个关键词，或清空搜索。') }}</small>
                        <small v-else>{{ t('分享上方链接或二维码邀请对端，消息与文件都会加密直连。') }}</small>
                    </div>

                    <ChatMessage
                        v-for="message in filteredMessages"
                        :key="message.id"
                        :message="message"
                        @open-image="openImage"
                        @recall="actions.recallMessage"
                    />
                </div>

                <MediaStage />
                <ScreenShareStage />

                <ComposerBox
                    :can-send="canSend"
                    @send="actions.sendText"
                    @pick="openPicker"
                    @screen="toggleScreen"
                    @paste-files="onPasteFiles"
                />

                <div v-if="dragging" class="drop-veil">
                    <AppIcon name="upload" />
                    <strong>{{ t('松手即可发送') }}</strong>
                    <small>{{ t('支持多文件、文件夹、图片；会按顺序进入传输队列。') }}</small>
                </div>
            </section>
        </main>

        <input ref="fileInput" class="hidden-input" type="file" multiple @change="onFileInput($event, 'file')">
        <input ref="imageInput" class="hidden-input" type="file" accept="image/*" multiple @change="onFileInput($event, 'image')">
        <input ref="folderInput" class="hidden-input" type="file" webkitdirectory directory multiple @change="onFileInput($event, 'folder')">

        <InvitePanel
            v-if="state.ui.inviteOpen"
            :room="state.room"
            :link="roomLink"
            @close="state.ui.inviteOpen = false"
        />

        <TransferQueue
            :open="state.ui.queueOpen"
            :items="state.transfers"
            @close="state.ui.queueOpen = false"
            @pause="actions.pauseTransfer"
            @resume="actions.resumeTransfer"
            @cancel="actions.cancelTransfer"
        />

        <LogsPanel :open="state.ui.logsOpen" @close="state.ui.logsOpen = false" />

        <SafetyVerify
            :open="state.verification.open"
            :code="state.verification.code"
            :confirmed="state.verification.confirmed"
            @confirm="actions.confirmSafetyCode"
            @reject="actions.rejectSafetyCode"
        />

        <ImageLightbox
            v-if="state.ui.lightbox !== null"
            :images="gallery"
            :index="state.ui.lightbox"
            @update:index="state.ui.lightbox = $event"
            @close="state.ui.lightbox = null"
        />
    </section>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import BrandMark from './BrandMark.vue'
import ChatMessage from './ChatMessage.vue'
import ComposerBox from './ComposerBox.vue'
import InvitePanel from './InvitePanel.vue'
import TransferQueue from './TransferQueue.vue'
import LogsPanel from './LogsPanel.vue'
import MediaStage from './MediaStage.vue'
import ScreenShareStage from './ScreenShareStage.vue'
import SafetyVerify from './SafetyVerify.vue'
import ImageLightbox from './ImageLightbox.vue'
import LangSwitch from './LangSwitch.vue'
import { state, actions } from '../store'
import { groupCode, initials } from '../lib/format'
import { t } from '../lib/i18n'
import { capabilities } from '../lib/capabilities'
import { copyText } from '../lib/clipboard'
import { toast, confirmDialog } from '../lib/feedback'
import { collectFiles, filesFromInput, isImage } from '../lib/files'
import { log } from '../lib/logger'

const fileInput = ref(null)
const imageInput = ref(null)
const folderInput = ref(null)
const listRef = ref(null)
const dragDepth = ref(0)
const dragging = computed(() => dragDepth.value > 0)
let stickToBottom = true

const groupedCode = computed(() => groupCode(state.room?.id || ''))
const roomLink = computed(() => `${window.location.origin}${window.location.pathname}#/${state.room?.id || ''}`)
const connectedPeers = computed(() => state.peers.filter((peer) => peer.chatReady))
const canSend = computed(() => connectedPeers.value.length > 0)
const activeTransfers = computed(() => state.transfers.filter((item) => (
    ['queued', 'active', 'paused'].includes(item.status)
)).length)
const statusText = computed(() => {
    if (!state.peers.length) return t('等待对端加入 · 分享邀请链接')
    if (state.verification.open) return t('等待安全码验证')
    if (connectedPeers.value.length) return t('{n} 个对端已连接 · 加密直连', { n: connectedPeers.value.length })
    return t('正在建立加密 P2P 通道…')
})
const gallery = computed(() => actions.gallery())
const filteredMessages = computed(() => {
    const keyword = state.ui.search.trim().toLowerCase()
    if (!keyword) return state.messages
    return state.messages.filter((message) => {
        const haystack = [
            message.text,
            message.fromName,
            message.file?.name
        ].filter(Boolean).join(' ').toLowerCase()
        return haystack.includes(keyword)
    })
})

function onScroll() {
    const element = listRef.value
    if (!element) return
    stickToBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 120
}

async function scrollToBottom(force = false) {
    await nextTick()
    const element = listRef.value
    if (!element) return
    if (force || stickToBottom) {
        element.scrollTop = element.scrollHeight
    }
}

watch(() => state.messages.length, () => scrollToBottom())
watch(() => state.ui.search, () => scrollToBottom(true))

onMounted(() => {
    window.scrollTo(0, 0)
    scrollToBottom(true)
})

function openPicker(type) {
    if (type === 'image') imageInput.value?.click()
    else if (type === 'folder') folderInput.value?.click()
    else fileInput.value?.click()
}

async function onFileInput(event, type) {
    const wrappers = filesFromInput(event.target)
    event.target.value = ''
    await handleWrappers(wrappers, type === 'image')
}

async function handleWrappers(wrappers, preferImages = false) {
    if (!wrappers.length) return
    const folderLike = wrappers.some((item) => String(item.path || '').includes('/'))
    if (!folderLike && (preferImages || wrappers.every((item) => isImage(item.file)))) {
        for (const item of wrappers) {
            await actions.sendImage(item.file)
        }
        return
    }
    actions.sendFiles(wrappers)
}

function onDragEnter(event) {
    if (!event.dataTransfer?.types?.includes('Files')) return
    dragDepth.value += 1
}

function onDragLeave() {
    dragDepth.value = Math.max(0, dragDepth.value - 1)
}

async function onDrop(event) {
    dragDepth.value = 0
    const wrappers = await collectFiles(event.dataTransfer)
    await handleWrappers(wrappers)
}

async function onPasteFiles(files) {
    await handleWrappers(files.map((file) => ({ file, path: file.name })))
}

function toggleScreen() {
    if (state.media.sharing) {
        actions.stopScreenShare()
    } else {
        actions.shareScreen()
    }
}

async function copyCode() {
    if (await copyText(state.room?.id || '')) toast.success(t('房间号已复制'))
}

async function copyLink() {
    if (await copyText(roomLink.value)) toast.success(t('邀请链接已复制'))
}

function openImage(message) {
    const index = gallery.value.findIndex((item) => item.id === message.id)
    state.ui.lightbox = index === -1 ? 0 : index
}

async function leaveRoom() {
    const ok = await confirmDialog({
        title: t('离开会话'),
        message: t('离开后双方会话都会结束，未完成的传输会被取消。确定离开？'),
        confirmText: t('离开'),
        tone: 'warn'
    })
    if (!ok) return
    actions.leaveRoom()
    log.info('room', '用户主动离开')
}
</script>
