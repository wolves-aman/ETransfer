import { reactive } from 'vue'
import { nanoid } from 'nanoid'
import { runtime, apiUrl, loadIceServers } from './config'
import { SignalingClient } from './lib/signaling'
import { SseSignalingClient } from './lib/signaling-sse'
import { SecurePeer } from './lib/secure-peer'
import { MediaController } from './lib/media'
import { toast, confirmDialog } from './lib/feedback'
import { log } from './lib/logger'
import { compressImage, downloadBlob } from './lib/files'
import { groupCode } from './lib/format'
import { assertUniquePaths, sanitizeRelativePath } from './lib/paths'
import { capabilities, directoryPickerUnsupportedMessage, filePickerFallbackMessage } from './lib/capabilities'
import { Sha256 } from './lib/sha256'
import { t } from './lib/i18n'
import { fromBase64, toBase64 } from './lib/crypto'

const NAME_KEY = 'etransfer-name'
const MSG_KEY = 'etransfer-session-messages'

function codeFromHash() {
    const match = window.location.hash.match(/^#\/([A-Za-z0-9_-]{4,12})/)
    return match ? match[1].toUpperCase() : ''
}

export const state = reactive({
    view: 'landing',
    connection: 'idle',
    connectionError: '',
    name: localStorage.getItem(NAME_KEY) || '',
    initialCode: codeFromHash(),
    room: null,
    self: { id: '', name: '' },
    peers: [],
    messages: [],
    transfers: [],
    stats: { roomsCreated: null },
    verification: {
        open: false,
        code: '',
        confirmed: false,
        verified: false
    },
    diagnostics: {
        iceState: 'new',
        connectionState: 'new',
        localCandidate: '',
        remoteCandidate: '',
        relay: null
    },
    media: {
        active: false,
        micOn: false,
        camOn: false,
        sharing: false,
        cameraStream: null,
        screenStream: null,
        error: ''
    },
    ui: {
        inviteOpen: false,
        queueOpen: false,
        logsOpen: false,
        searchOpen: false,
        search: '',
        lightbox: null
    },
    roomLoading: false
})

let signaling = null
let peer = null
let media = null
let initialized = false
let signalingDetached = false
let detaching = false
let pendingOffer = null
let outgoingBatch = null
let incomingBatch = null
let peerInfo = null
let pendingSignals = []
const localMediaTracks = new Map()

function persistName(name) {
    const value = String(name || '').trim().slice(0, 24)
    state.name = value
    if (value) localStorage.setItem(NAME_KEY, value)
}


function upsertPeer(info) {
    if (!info?.id) return
    let item = state.peers.find((entry) => entry.id === info.id)
    if (!item) {
        item = reactive({
            id: info.id,
            name: info.name || '对端',
            connected: Boolean(info.connected),
            state: info.state || 'new',
            stream: info.stream || new MediaStream(),
            screenSharing: false,
            screenStream: null,
            screenStreamId: '',
            chatReady: Boolean(info.chatReady)
        })
        state.peers.push(item)
    } else {
        if (info.name) item.name = info.name
        if (info.connected !== undefined) item.connected = Boolean(info.connected)
        if (info.state) item.state = info.state
        if (info.chatReady !== undefined) item.chatReady = Boolean(info.chatReady)
        if (info.stream) item.stream = info.stream
    }
}

function removePeer(id) {
    const index = state.peers.findIndex((item) => item.id === id)
    if (index >= 0) state.peers.splice(index, 1)
}

function persistMessages() {
    try {
        const rows = state.messages.slice(-200).map((message) => {
            const copy = { ...message }
            if (copy.type === 'image') copy.image = ''
            if (copy.file) {
                copy.file = {
                    name: copy.file.name,
                    size: copy.file.size,
                    mime: copy.file.mime,
                    received: copy.file.received,
                    complete: copy.file.complete,
                    canceled: copy.file.canceled,
                    error: copy.file.error,
                    path: copy.file.path,
                    transferId: copy.file.transferId
                }
            }
            return copy
        })
        sessionStorage.setItem(MSG_KEY, JSON.stringify(rows))
    } catch {
        // sessionStorage 超限时保留内存状态
    }
}

function loadSessionMessages() {
    try {
        const rows = JSON.parse(sessionStorage.getItem(MSG_KEY) || '[]')
        state.messages = Array.isArray(rows) ? rows : []
    } catch {
        state.messages = []
    }
}

function clearSessionData() {
    sessionStorage.removeItem(MSG_KEY)
    sessionStorage.removeItem('etransfer-session-logs')
    log.clear()
}

async function clearLegacyStorage() {
    try { indexedDB.deleteDatabase('etransfer') } catch { /* ignore */ }
    try {
        if (navigator.storage?.getDirectory) {
            const root = await navigator.storage.getDirectory()
            for (const name of ['incoming', 'etransfer']) {
                await root.removeEntry(name, { recursive: true }).catch(() => {})
            }
        }
    } catch { /* ignore */ }
}

function addMessage(message, { persist = true } = {}) {
    state.messages.push(reactive(message))
    if (persist) persistMessages()
    return state.messages[state.messages.length - 1]
}

function addSystem(text) {
    addMessage({
        id: nanoid(10),
        type: 'system',
        text,
        fromName: '',
        ts: Date.now(),
        mine: false,
        revoked: false
    })
}


function setPeerStream(stream) {
    if (!state.peers[0]) return
    state.peers[0].stream = new MediaStream(stream.getTracks())
}

function handleStatus(status) {
    state.connection = status
    if (status === 'offline') state.connectionError = '无法连接信令服务'
    if (status === 'online') state.connectionError = ''
}

function handleSignalingEvent(message) {
    switch (message?.action) {
        case 'PEER_JOINED': {
            upsertPeer(message.peer)
            peerInfo = message.peer
            if (!peer) createPeer(message.peer, true)
            addSystem(`${message.peer?.name || '对端'} 已加入`)
            break
        }
        case 'ROOM_CLOSED':
            toast.warn(t('房间已关闭'), message.msg || t('通道已结束'))
            resetRoom()
            break
        case 'SIGNAL_CLOSED':
            if (!signalingDetached && state.room && !peer?.ready) {
                toast.warn(t('信令连接中断'), t('正在尝试恢复连接…'))
                setTimeout(() => signaling?.connect().catch(() => {}), 1000)
            }
            break
        case 'ERROR':
            toast.error(t('操作失败'), message.msg || t('服务器返回错误'))
            break
        case 'TRANSFER':
            if (peer) peer.handleSignal(message.from, message)
            else pendingSignals.push(message)
            break
        default:
            break
    }
}

function createPeer(info, initiator) {
    peer?.close()
    peerInfo = info
    peer = new SecurePeer({
        iceServers: runtime.iceServers,
        iceTransportPolicy: runtime.iceTransportPolicy,
        initiator,
        onSignal: (target, type, payload) => signaling?.signal(target, type, payload),
        onChat: handleChat,
        onControl: handleControl,
        onFileData: handleFileData,
        onPeer: (snapshot) => {
            if (snapshot.removed) removePeer(snapshot.id)
            else upsertPeer(snapshot)
        },
        onStream: setPeerStream,
        onScreenStream: (stream) => {
            const item = state.peers[0]
            if (!item) return
            item.screenStream = stream
            item.screenSharing = Boolean(stream)
            item.screenStreamId = stream ? (peer?.remoteScreenId || '') : ''
        },
        onReady: (code) => {
            state.verification = { open: true, code, confirmed: false, verified: false }
            toast.info(t('加密通道已建立'), t('请核对安全码'))
            detachSignaling()
        },
        onVerified: () => {
            state.verification.open = false
            state.verification.verified = true
            toast.success(t('安全码已验证'))
            if (media?.state.sharing) media.announceScreen(peerInfo?.id)
        },
        onVerificationFailed: () => {
            toast.error(t('安全码不一致'), t('会话已终止'))
            resetRoom()
        },
        onClosed: () => {
            if (!state.room) return
            toast.warn(t('连接已断开'), t('会话已结束'))
            resetRoom()
        },
        onDiagnostics: (diagnostics) => {
            state.diagnostics = { ...diagnostics }
        },
        onError: (error) => {
            log.warn('rtc', 'WebRTC 错误', { code: error.code, error: error.message })
            if (!error.fatal) return
            const message = error.code === 'HANDSHAKE_TIMEOUT'
                ? t('连接超时，请检查网络或配置 TURN 中继')
                : t('无法建立 P2P 连接，请检查网络或配置 TURN 中继')
            toast.error(t('无法建立加密连接'), message)
            resetRoom()
        }
    })
    peer.connectTo(info)
    for (const [track, stream] of localMediaTracks) peer.addTrack(track, stream)
    if (pendingSignals.length) {
        const queued = pendingSignals.splice(0)
        for (const message of queued) {
            if (!message.from || message.from === info.id) peer.handleSignal(message.from, message)
        }
    }
}

function detachSignaling() {
    if (detaching || signalingDetached || !peer?.ready) return
    detaching = true
    peer.markDetached()
    try {
        signaling?.detach()
    } catch {
        signaling?.close()
    }
    signalingDetached = true
    detaching = false
}

function createSignaling() {
    if (signaling) return signaling
    signaling = runtime.signalTransport === 'sse'
        ? new SseSignalingClient({ onEvent: handleSignalingEvent, onStatus: handleStatus })
        : new SignalingClient({ url: runtime.wsUrl, onEvent: handleSignalingEvent, onStatus: handleStatus })
    return signaling
}

async function ensureConnection() {
    await loadIceServers()
    if (signaling?.isOpen()) return
    await createSignaling().connect()
}

function attachRoom(response, options = {}) {
    state.room = {
        id: response.room_id,
        hasPassword: Boolean(response.has_password),
        password: options.password || ''
    }
    state.self = {
        id: response.self_id,
        name: response.self_name || state.name
    }
    state.view = 'room'
    state.messages = []
    state.peers.splice(0, state.peers.length)
    state.transfers.splice(0, state.transfers.length)
    state.verification = { open: false, code: '', confirmed: false, verified: false }
    state.diagnostics = { iceState: 'new', connectionState: 'new', localCandidate: '', remoteCandidate: '', relay: null }
    state.ui.inviteOpen = false
    state.ui.queueOpen = false
    state.ui.logsOpen = false
    state.ui.searchOpen = false
    state.ui.search = ''
    state.ui.lightbox = null
    signalingDetached = false
    peer = null
    peerInfo = null
    pendingOffer = null
    outgoingBatch = null
    incomingBatch = null
    window.history.pushState({}, '', `${window.location.pathname}${window.location.search}#/${response.room_id}`)
    loadSessionMessages()
    for (const item of response.peers || []) {
        upsertPeer(item)
        peerInfo = item
        createPeer(item, false)
    }
}

function resetRoom() {
    if (peer) peer.close()
    peer = null
    peerInfo = null
    pendingSignals = []
    pendingOffer = null
    outgoingBatch = null
    incomingBatch = null
    signalingDetached = false
    detaching = false
    try { signaling?.close() } catch { /* ignore */ }
    media?.hangup()
    clearSessionData()
    state.connection = 'idle'
    state.room = null
    state.self = { id: '', name: state.name }
    state.peers.splice(0, state.peers.length)
    state.messages.splice(0, state.messages.length)
    state.transfers.splice(0, state.transfers.length)
    state.verification = { open: false, code: '', confirmed: false, verified: false }
    state.diagnostics = { iceState: 'new', connectionState: 'new', localCandidate: '', remoteCandidate: '', relay: null }
    state.view = 'landing'
    state.ui.inviteOpen = false
    state.ui.queueOpen = false
    state.ui.logsOpen = false
    state.ui.searchOpen = false
    state.ui.search = ''
    state.ui.lightbox = null
    window.history.replaceState({}, '', `${window.location.pathname}${window.location.search}`)
    state.initialCode = ''
}

function frameChunk(header, data) {
    const head = new TextEncoder().encode(JSON.stringify(header))
    const out = new Uint8Array(4 + head.length + data.length)
    new DataView(out.buffer).setUint32(0, head.length)
    out.set(head, 4)
    out.set(data, 4 + head.length)
    return out.buffer
}

function parseFrame(buffer) {
    const bytes = new Uint8Array(buffer)
    const headLength = new DataView(bytes.buffer).getUint32(0)
    const header = JSON.parse(new TextDecoder().decode(bytes.slice(4, 4 + headLength)))
    return { header, data: bytes.slice(4 + headLength) }
}

async function sendChannel(channel, buffer) {
    while (channel.bufferedAmount > runtime.highWaterMark) {
        await new Promise((resolve) => setTimeout(resolve, 30))
    }
    channel.send(buffer)
}

async function getDirectoryFileHandle(root, path, name, { createFile = true } = {}) {
    const parts = String(path || name).split('/').filter(Boolean)
    let directory = root
    for (const part of parts.slice(0, -1)) {
        directory = await directory.getDirectoryHandle(part, { create: true })
    }
    const base = parts[parts.length - 1] || name
    try {
        const handle = await directory.getFileHandle(base)
        return { handle, existed: true }
    } catch (error) {
        if (error?.name !== 'NotFoundError') throw error
        if (!createFile) return { handle: null, existed: false }
        const handle = await directory.getFileHandle(base, { create: true })
        return { handle, existed: false }
    }
}

function transferItem(meta) {
    const item = reactive({
        id: meta.id,
        name: meta.name,
        path: meta.path,
        size: meta.size,
        mime: meta.mime,
        status: 'queued',
        progress: 0,
        sentBytes: 0,
        speed: 0,
        eta: null,
        error: '',
        parts: []
    })
    state.transfers.push(item)
    return item
}

async function sendFileBatch(wrappers) {
    if (!peer?.verified) {
        toast.warn(t('暂无接收者'), t('对端尚未建立加密连接'))
        return
    }
    const batchId = nanoid(12)
    let files
    try {
        files = wrappers.map((wrapper) => {
            const name = wrapper.file.name
            const path = sanitizeRelativePath(wrapper.path || name, name)
            return {
                id: nanoid(12),
                file: wrapper.file,
                name,
                path,
                size: wrapper.file.size,
                mime: wrapper.file.type || 'application/octet-stream'
            }
        })
        assertUniquePaths(files)
    } catch (error) {
        toast.error(t('无法发送文件'), t('文件路径不合法'))
        log.warn('file', '拒绝不安全文件路径', { error: error.message })
        return
    }
    const items = files.map((entry) => transferItem(entry))
    let offerTimedOut = false
    const accepted = await new Promise((resolve) => {
        const timer = setTimeout(() => {
            offerTimedOut = true
            pendingOffer = null
            resolve(false)
        }, 60_000)
        pendingOffer = {
            batchId,
            resolve: (value) => {
                clearTimeout(timer)
                pendingOffer = null
                resolve(value)
            }
        }
        peer.sendChat({
            kind: 'file-offer',
            batchId,
            files: files.map(({ id, name, path, size, mime }) => ({ id, name, path, size, mime }))
        }).then((sent) => {
            if (!sent) pendingOffer.resolve(false)
        })
    })
    if (!accepted) {
        for (const item of items) item.status = 'canceled'
        if (offerTimedOut) {
            toast.warn(t('接收方未响应'), t('文件接收请求已超时'))
        } else {
            toast.warn(t('已拒绝接收'), t('发送方已停止'))
        }
        return
    }
    outgoingBatch = { batchId, items, canceled: false }
    try {
        const channel = await peer.ensureFileChannel()
        for (let fileIndex = 0; fileIndex < files.length; fileIndex += 1) {
            const entry = files[fileIndex]
            const item = items[fileIndex]
            if (item.status === 'canceled') break
            item.status = 'active'
            item.startedAt = Date.now()
            const hasher = new Sha256()
            let offset = 0
            let index = 0
            if (entry.size === 0) {
                const aad = `file|${batchId}|${entry.id}|0`
                const encrypted = await peer.encryptFileChunk(new Uint8Array(0), aad)
                await sendChannel(channel, frameChunk({
                    batchId, fileId: entry.id, index: 0, last: true, iv: toBase64(encrypted.iv)
                }, encrypted.data))
            }
            while (offset < entry.size) {
                while (item.status === 'paused') {
                    await new Promise((resolve) => setTimeout(resolve, 120))
                }
                if (item.status === 'canceled') break
                const chunk = await entry.file.slice(offset, offset + runtime.chunkSize).arrayBuffer()
                const last = offset + chunk.byteLength >= entry.size
                const bytes = new Uint8Array(chunk)
                hasher.update(bytes)
                const aad = `file|${batchId}|${entry.id}|${index}`
                const encrypted = await peer.encryptFileChunk(new Uint8Array(chunk), aad)
                const frame = frameChunk({
                    batchId,
                    fileId: entry.id,
                    index,
                    last,
                    iv: toBase64(encrypted.iv)
                }, encrypted.data)
                await sendChannel(channel, frame)
                offset += chunk.byteLength
                item.sentBytes = offset
                item.progress = entry.size ? Math.min(100, Math.round(offset / entry.size * 100)) : 100
                index += 1
            }
            if (item.status !== 'canceled') {
                const sent = await peer.sendChat({
                    kind: 'file-digest',
                    batchId,
                    fileId: entry.id,
                    hash: hasher.hex()
                })
                if (!sent) throw new Error(t('无法发送文件校验值'))
                item.status = 'done'
                item.progress = 100
                item.sentBytes = entry.size
                addMessage({
                    id: entry.id,
                    type: 'file',
                    from: state.self.id,
                    fromName: state.self.name,
                    mine: true,
                    ts: Date.now(),
                    revoked: false,
                    file: {
                        name: entry.name,
                        size: entry.size,
                        mime: entry.mime,
                        received: entry.size,
                        complete: true,
                        canceled: false,
                        error: '',
                        path: entry.path
                    }
                })
            }
        }
    } catch (error) {
        for (const item of items) {
            if (item.status !== 'done') {
                item.status = 'error'
                item.error = error.message
            }
        }
        toast.error(t('文件发送失败'), error.message)
    } finally {
        outgoingBatch = null
    }
}

async function receiveFileOffer(payload) {
    if (!peer?.ready || incomingBatch) return
    let files
    try {
        files = (Array.isArray(payload.files) ? payload.files : []).map((file) => {
            const path = sanitizeRelativePath(file.path || file.name, file.name)
            return { ...file, path, name: path.split('/').pop() }
        })
        assertUniquePaths(files)
    } catch (error) {
        toast.error(t('文件接收失败'), t('文件路径不合法'))
        log.warn('file', '拒绝不安全文件路径', { error: error.message })
        await peer.sendChat({ kind: 'file-reject', batchId: payload.batchId })
        return
    }
    if (!files.length) return
    const isFolder = files.some((file) => file.path && file.path !== file.name)
    if (isFolder && !capabilities.directoryPicker) {
        toast.error(t('无法接收文件夹'), t(directoryPickerUnsupportedMessage()))
        await peer.sendChat({ kind: 'file-reject', batchId: payload.batchId })
        return
    }
    const names = files.slice(0, 4).map((file) => file.name).join('、')
    let message = files.length > 1 ? `${names} 等 ${files.length} 个文件` : names
    if (!isFolder && !capabilities.filePicker) {
        message += `\n\n${t(filePickerFallbackMessage())}`
    }
    const ok = await confirmDialog({
        title: t('接收文件'),
        message,
        confirmText: t('接收'),
        cancelText: t('拒绝')
    })
    if (!ok) {
        await peer.sendChat({ kind: 'file-reject', batchId: payload.batchId })
        return
    }

    let directory = null
    const entries = []
    try {
        if (isFolder) {
            if (!window.showDirectoryPicker) {
                toast.error(t('无法接收文件夹'), t('当前浏览器不支持目录选择'))
                await peer.sendChat({ kind: 'file-reject', batchId: payload.batchId })
                return
            }
            directory = await window.showDirectoryPicker({ mode: 'readwrite' })
            const conflicts = []
            for (const file of files) {
                const result = await getDirectoryFileHandle(directory, file.path, file.name, { createFile: false })
                if (result.existed) conflicts.push(file.path)
                entries.push({
                    meta: file,
                    handle: result.handle,
                    needCreate: !result.handle,
                    removeOnFailure: false,
                    fallback: null,
                    received: 0
                })
            }
            if (conflicts.length) {
                const overwrite = await confirmDialog({
                    title: t('目标目录存在同名文件'),
                    message: t('继续会覆盖 {n} 个已有文件。是否覆盖？', { n: conflicts.length }),
                    confirmText: t('覆盖'),
                    cancelText: t('取消接收'),
                    tone: 'warn'
                })
                if (!overwrite) {
                    await peer.sendChat({ kind: 'file-reject', batchId: payload.batchId })
                    return
                }
            }
            for (const entry of entries) {
                if (!entry.needCreate) continue
                const result = await getDirectoryFileHandle(directory, entry.meta.path, entry.meta.name)
                entry.handle = result.handle
                entry.needCreate = false
                entry.removeOnFailure = true
            }
        } else {
            for (const file of files) {
                if (window.showSaveFilePicker) {
                    const handle = await window.showSaveFilePicker({ suggestedName: file.name })
                    entries.push({ meta: file, handle, fallback: null, received: 0 })
                } else {
                    entries.push({ meta: file, handle: null, fallback: [], received: 0 })
                }
            }
        }
    } catch {
        await peer.sendChat({ kind: 'file-reject', batchId: payload.batchId })
        return
    }

    incomingBatch = { batchId: payload.batchId, entries }
    for (const entry of entries) {
        entry.hasher = new Sha256()
        const message = addMessage({
            id: entry.meta.id,
            type: 'file',
            from: peer?.peerId || state.peers[0]?.id || '',
            fromName: state.peers[0]?.name || '对端',
            mine: false,
            ts: Date.now(),
            revoked: false,
            file: {
                name: entry.meta.name,
                size: entry.meta.size,
                mime: entry.meta.mime,
                received: 0,
                complete: false,
                verified: false,
                canceled: false,
                error: '',
                path: entry.meta.path
            }
        })
        entry.message = message
    }
    await peer.sendChat({ kind: 'file-accept', batchId: payload.batchId })
}

async function failIncomingBatch(reason) {
    if (!incomingBatch) return
    for (const entry of incomingBatch.entries) {
        if (entry.digestTimer) {
            clearTimeout(entry.digestTimer)
            entry.digestTimer = null
        }
        if (entry.message?.file?.complete || entry.finalized) continue
        if (entry.writer) {
            await entry.writer.abort?.().catch(() => {})
            entry.writer = null
        }
        if (entry.message?.file) {
            entry.message.file.error = reason
            entry.message.file.canceled = true
        }
        if (entry.removeOnFailure && entry.handle?.remove) {
            try { await entry.handle.remove() } catch { /* best effort */ }
        }
    }
    await peer?.sendChat({ kind: 'file-cancel', batchId: incomingBatch.batchId, reason })
    persistMessages()
    incomingBatch = null
}

function finalizeFileEntry(entry) {
    if (!entry.finished || !entry.expectedHash || entry.finalized || !incomingBatch) return
    const actual = entry.hasher.hex()
    if (actual !== entry.expectedHash) {
        failIncomingBatch(t('文件校验失败'))
        return
    }
    entry.finalized = true
    if (entry.message?.file) {
        entry.message.file.complete = true
        entry.message.file.verified = true
        entry.message.file.received = entry.meta.size
    }
    if (!entry.handle) {
        downloadBlob(new Blob(entry.fallback, { type: entry.meta.mime }), entry.meta.name)
    }
    persistMessages()
    toast.success(t('文件校验通过'), entry.meta.name)
    if (incomingBatch.entries.every((item) => item.finalized)) {
        peer?.sendChat({ kind: 'file-complete', batchId: incomingBatch.batchId })
        incomingBatch = null
    }
}

async function handleFileData(buffer) {
    if (!incomingBatch) return
    let parsed
    try { parsed = parseFrame(buffer) } catch { return }
    const { header, data } = parsed
    const entry = incomingBatch.entries.find((item) => item.meta.id === header.fileId)
    if (!entry) return
    try {
        const plaintext = await peer.decryptFileChunk(
            fromBase64(header.iv),
            data,
            `file|${header.batchId}|${header.fileId}|${header.index}`
        )
        entry.hasher.update(plaintext)
        if (entry.handle) {
            if (!entry.writer) entry.writer = await entry.handle.createWritable()
            await entry.writer.write(plaintext)
        } else {
            entry.fallback.push(plaintext)
        }
        entry.received += plaintext.byteLength
        if (entry.message?.file) {
            entry.message.file.received = entry.received
        }
        if (header.last) {
            if (entry.writer) {
                await entry.writer.close()
                entry.writer = null
            }
            entry.finished = true
            if (entry.message?.file) {
                entry.message.file.received = entry.meta.size
            }
            finalizeFileEntry(entry)
            if (!entry.finalized) {
                entry.digestTimer = setTimeout(() => {
                    if (!entry.finalized) failIncomingBatch(t('文件校验超时'))
                }, 30_000)
            }
        }
    } catch (error) {
        if (entry.message?.file) {
            entry.message.file.error = error.message
            entry.message.file.canceled = true
        }
        persistMessages()
        toast.error(t('文件接收失败'), error.message)
        if (incomingBatch) {
            await peer.sendChat({ kind: 'file-cancel', batchId: incomingBatch.batchId, reason: error.message })
            incomingBatch = null
        }
    }
}

function handleControl(payload) {
    switch (payload?.kind) {
        case 'file-cancel':
            if (outgoingBatch) {
                for (const item of outgoingBatch.items) {
                    if (item.status !== 'done') item.status = 'canceled'
                }
            }
            break
        default:
            break
    }
}

async function handleChat(payload) {
    if (!payload) return
    switch (payload.kind) {
        case 'text':
        case 'image': {
            if (state.messages.some((message) => message.id === payload.id)) return
            if (payload.kind === 'image') {
                if (typeof payload.image !== 'string' || payload.image.length > 1_200_000) return
            }
            addMessage({
                id: payload.id || nanoid(10),
                type: payload.kind,
                text: payload.text || '',
                image: payload.image || '',
                from: peerInfo?.id || state.peers[0]?.id || '',
                fromName: peerInfo?.name || state.peers[0]?.name || '对端',
                mine: false,
                ts: payload.ts || Date.now(),
                revoked: false
            })
            break
        }
        case 'recall': {
            const message = state.messages.find((entry) => entry.id === payload.id)
            if (message) {
                message.revoked = true
                persistMessages()
            }
            break
        }
        case 'screen-start':
            peer?.setScreenStreamId(payload.streamId)
            break
        case 'screen-stop':
            peer?.clearScreenStream()
            break
        case 'file-offer':
            await receiveFileOffer(payload)
            break
        case 'file-accept':
            pendingOffer?.resolve(true)
            break
        case 'file-reject':
            pendingOffer?.resolve(false)
            break
        case 'file-digest': {
            const entry = incomingBatch?.entries.find((item) => item.meta.id === payload.fileId)
            if (!entry) break
            if (entry.digestTimer) {
                clearTimeout(entry.digestTimer)
                entry.digestTimer = null
            }
            const hash = String(payload.hash || '').toLowerCase()
            if (!/^[a-f0-9]{64}$/.test(hash)) {
                failIncomingBatch(t('文件校验失败'))
                break
            }
            entry.expectedHash = hash
            finalizeFileEntry(entry)
            break
        }
        case 'file-cancel':
            if (outgoingBatch) {
                for (const item of outgoingBatch.items) {
                    if (item.status !== 'done') item.status = 'canceled'
                }
            }
            if (incomingBatch) {
                for (const entry of incomingBatch.entries) {
                    entry.writer?.abort?.().catch(() => {})
                    if (entry.message?.file) {
                        entry.message.file.error = payload.reason || '传输已取消'
                        entry.message.file.canceled = true
                    }
                }
                persistMessages()
                incomingBatch = null
            }
            break
        case 'file-complete':
            break
        default:
            break
    }
}

export const actions = {
    async loadStats() {
        try {
            const response = await fetch(apiUrl('/api/stats'), { cache: 'no-store' })
            if (!response.ok) return
            const data = await response.json()
            state.stats.roomsCreated = Number.isFinite(data.rooms_created) ? data.rooms_created : null
        } catch { /* ignore */ }
    },

    async init() {
        if (initialized) return
        initialized = true
        state.name = localStorage.getItem(NAME_KEY) || ''
        clearLegacyStorage()
        clearSessionData()
        this.loadStats()
        loadIceServers()

        media = new MediaController({
            transport: {
                addTrack: (track, stream) => {
                    localMediaTracks.set(track, stream)
                    peer?.addTrack(track, stream)
                },
                removeTrack: (track) => {
                    localMediaTracks.delete(track)
                    peer?.removeTrack(track)
                },
                broadcast: (payload) => peer?.broadcast(payload),
                sendChat: (_peerId, payload) => peer?.sendChat(payload)
            }
        })
        state.media = media.state

        createSignaling()

        window.addEventListener('beforeunload', (event) => {
            if (state.transfers.some((item) => ['active', 'queued'].includes(item.status))) {
                event.preventDefault()
                event.returnValue = ''
            }
        })
    },

    async retryConnection() {
        try { await signaling?.connect() } catch (error) { toast.error(t('无法连接服务'), error.message) }
    },

    setName(name) { persistName(name) },

    async createRoom({ code, password, name }) {
        persistName(name || state.name)
        state.roomLoading = true
        try {
            await ensureConnection()
            const response = await signaling.createRoom({
                room_id: code || '',
                password: password || '',
                name: state.name || '发起方'
            })
            attachRoom(response, { password })
            this.loadStats()
            toast.success(t('通道已创建'), t('短码 {code}', { code: groupCode(response.room_id) }))
        } catch (error) {
            toast.error(t('创建房间失败'), error.message)
            throw error
        } finally {
            state.roomLoading = false
        }
    },

    async joinRoom({ code, password, name }) {
        persistName(name || state.name)
        state.roomLoading = true
        try {
            await ensureConnection()
            const response = await signaling.joinRoom({
                room_id: code,
                password: password || '',
                name: state.name || '加入方'
            })
            attachRoom(response, { password })
            toast.success(t('已进入通道'), t('短码 {code}', { code: groupCode(response.room_id) }))
        } catch (error) {
            toast.error(t('加入房间失败'), error.message)
            throw error
        } finally {
            state.roomLoading = false
        }
    },

    leaveRoom() {
        if (signaling && !signalingDetached) signaling.leaveRoom()
        const wasDetached = signalingDetached
        resetRoom()
        if (!wasDetached) toast.info(t('已离开通道'))
    },

    confirmSafetyCode() {
        if (!state.verification.open || state.verification.confirmed) return
        state.verification.confirmed = true
        peer?.confirmVerification()
    },

    rejectSafetyCode() {
        toast.warn(t('已终止会话'), t('安全码不一致'))
        resetRoom()
    },

    async sendText(text) {
        const value = String(text || '').trim()
        if (!value || !state.room) return
        if (!peer?.verified) {
            toast.warn(t('暂无接收者'), t('对端尚未建立加密连接'))
            return
        }
        const message = addMessage({
            id: nanoid(10),
            type: 'text',
            text: value,
            from: state.self.id,
            fromName: state.self.name,
            mine: true,
            ts: Date.now(),
            revoked: false
        })
        const sent = await peer?.sendChat({ kind: 'text', id: message.id, text: value, ts: message.ts })
        if (!sent) toast.warn(t('暂无接收者'), t('对端尚未建立加密连接'))
    },

    async sendImage(file) {
        if (!state.room || !file) return
        if (!peer?.verified) {
            toast.warn(t('暂无接收者'), t('对端尚未建立加密连接'))
            return
        }
        try {
            const compressed = await compressImage(file)
            if (compressed.dataUrl.length > 180_000) {
                toast.info(t('图片较大'), t('已转为文件传输'))
                await sendFileBatch([{ file, path: file.name }])
                return
            }
            const message = addMessage({
                id: nanoid(10),
                type: 'image',
                text: '',
                image: compressed.dataUrl,
                from: state.self.id,
                fromName: state.self.name,
                mine: true,
                ts: Date.now(),
                revoked: false
            })
            const sent = await peer?.sendChat({
                kind: 'image',
                id: message.id,
                image: compressed.dataUrl,
                ts: message.ts
            })
            if (!sent) toast.warn(t('暂无接收者'), t('对端尚未建立加密连接'))
        } catch (error) {
            toast.error(t('图片处理失败'), error.message)
        }
    },

    async sendFiles(wrappers) {
        if (!wrappers?.length) return
        state.ui.queueOpen = true
        await sendFileBatch(wrappers)
    },

    pauseTransfer(item) {
        if (item.status === 'active') item.status = 'paused'
    },
    resumeTransfer(item) {
        if (item.status === 'paused') item.status = 'active'
    },
    cancelTransfer(item) {
        item.status = 'canceled'
        if (outgoingBatch) {
            for (const entry of outgoingBatch.items) {
                if (entry.status !== 'done') entry.status = 'canceled'
            }
            peer?.sendChat({ kind: 'file-cancel', batchId: outgoingBatch.batchId })
        }
    },

    recallMessage(messageId) {
        const message = state.messages.find((item) => item.id === messageId)
        if (!message?.['mine']) return
        message.revoked = true
        persistMessages()
        peer?.sendChat({ kind: 'recall', id: messageId })
    },

    gallery() {
        return state.messages
            .filter((message) => message.type === 'image' && message.image && !message.revoked)
            .map((message) => ({ id: message.id, src: message.image, fromName: message.fromName, ts: message.ts }))
    },

    openGallery(index) { state.ui.lightbox = index },

    async toggleMic() {
        if (!peer?.verified) return
        if (!capabilities.userMedia) {
            toast.warn(t('麦克风不可用'), t('当前浏览器不支持麦克风'))
            return
        }
        try { await media?.toggleMic() } catch (error) { toast.error(t('麦克风不可用'), error.message) }
    },

    async toggleCam() {
        if (!peer?.verified) return
        if (!capabilities.userMedia) {
            toast.warn(t('摄像头不可用'), t('当前浏览器不支持摄像头'))
            return
        }
        try { await media?.toggleCam() } catch (error) { toast.error(t('摄像头不可用'), error.message) }
    },

    async shareScreen() {
        if (!peer?.verified) return
        if (!capabilities.displayMedia) {
            toast.warn(t('屏幕共享失败'), t('当前浏览器不支持屏幕共享'))
            return
        }
        try {
            await media?.shareScreen()
            if (!peer?.ready) toast.warn(t('暂无接收者'), t('对端尚未建立加密连接'))
        } catch (error) {
            toast.error(t('屏幕共享失败'), error.name === 'NotAllowedError' ? t('你取消了共享') : error.message)
        }
    },

    stopScreenShare() { media?.stopShare() },
    hangupMedia() { media?.hangup() }
}
