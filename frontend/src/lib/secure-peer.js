import { log } from './logger'
import {
    confirmKey,
    deriveSessionKey,
    decryptBytes,
    decryptJson,
    encryptBytes,
    encryptJson,
    exportPublicKey,
    generateKeyPair,
    importPublicKey,
    randomNonce,
    verifyConfirm
} from './crypto'

const CONTROL = 'control'
const CHAT = 'chat'
const FILE = 'file'

/**
 * One RTCPeerConnection for a strict 1:1 session.
 *
 * Initial SDP/ICE is sent through the external signaling callback. Once the
 * control channel is open, both peers exchange ephemeral P-256 public keys and
 * derive an AES-256-GCM key. After that, all control messages (including later
 * SDP/ICE renegotiation) travel inside the encrypted DataChannel.
 */
export class SecurePeer {
    constructor({
        iceServers,
        iceTransportPolicy = 'all',
        initiator = false,
        onSignal,
        onChat,
        onControl,
        onFileData,
        onPeer,
        onStream,
        onScreenStream,
        onReady,
        onVerified,
        onVerificationFailed,
        onClosed,
        onError,
        onDiagnostics
    }) {
        this.iceServers = iceServers || []
        this.iceTransportPolicy = iceTransportPolicy === 'relay' ? 'relay' : 'all'
        this.initiator = initiator
        this.polite = !initiator
        this.onSignal = onSignal
        this.onChat = onChat
        this.onControl = onControl
        this.onFileData = onFileData
        this.onPeer = onPeer
        this.onStream = onStream
        this.onScreenStream = onScreenStream
        this.onReady = onReady
        this.onVerified = onVerified
        this.onVerificationFailed = onVerificationFailed
        this.onClosed = onClosed
        this.onError = onError
        this.onDiagnostics = onDiagnostics

        this.peerId = ''
        this.peerName = ''
        this.pc = null
        this.control = null
        this.chat = null
        this.file = null
        this.fileWaiters = []
        this.remoteStream = new MediaStream()
        this.remoteScreenId = ''
        this.remoteScreenStream = null
        this.remoteStreams = new Map()
        this.ready = false
        this.detached = false
        this.closing = false
        this.makingOffer = false
        this.ignoreOffer = false
        this.candidates = []
        this.myNonce = randomNonce()
        this.peerNonce = ''
        this.myPublic = ''
        this.peerPublic = ''
        this.keyPair = null
        this.aesKey = null
        this.safetyCode = ''
        this.verified = false
        this.localVerified = false
        this.remoteVerified = false
        this.keyPromise = this.prepareKey()
        this.deriving = null
        this.handshakeTimer = null
        this.handshakeTimeoutMs = 25_000
        this.diagnostics = {
            iceState: 'new',
            connectionState: 'new',
            localCandidate: '',
            remoteCandidate: '',
            relay: null
        }
    }

    async prepareKey() {
        this.keyPair = await generateKeyPair()
        this.myPublic = await exportPublicKey(this.keyPair.publicKey)
    }

    snapshot() {
        return {
            id: this.peerId,
            name: this.peerName || '对端',
            connected: Boolean(this.pc && this.pc.connectionState === 'connected'),
            state: this.pc?.connectionState || 'new',
            chatReady: Boolean(this.chat && this.chat.readyState === 'open' && this.verified),
            stream: this.remoteStream
        }
    }

    emitPeer() {
        this.onPeer?.(this.snapshot())
    }

    connectTo(info) {
        this.peerId = info.id
        this.peerName = info.name || '对端'
        this.createPeerConnection()
        if (this.initiator) {
            this.attachChannel(this.pc.createDataChannel(CONTROL, { ordered: true }))
            this.attachChannel(this.pc.createDataChannel(CHAT, { ordered: true }))
        }
        this.emitPeer()
    }

    createPeerConnection() {
        if (this.pc) return
        const pc = new RTCPeerConnection({ iceServers: this.iceServers, iceTransportPolicy: this.iceTransportPolicy })
        this.pc = pc
        this.startHandshakeTimer()
        pc.onicecandidate = (event) => {
            if (!event.candidate) return
            this.updateDiagnostics({ localCandidate: event.candidate.type || '' })
            this.sendSignal('candidate', { candidate: event.candidate })
        }
        pc.oniceconnectionstatechange = () => {
            this.updateDiagnostics({ iceState: pc.iceConnectionState })
            if (pc.iceConnectionState === 'failed' && !this.ready && !this.closing) {
                this.failHandshake('ICE_FAILED')
            }
        }
        pc.onnegotiationneeded = () => {
            this.negotiate().catch((error) => {
                log.warn('rtc', '协商失败', { error: error.message })
                this.onError?.(error)
            })
        }
        pc.ondatachannel = (event) => this.attachChannel(event.channel)
        pc.ontrack = (event) => {
            const inbound = event.streams?.[0] || new MediaStream([event.track])
            this.remoteStreams.set(inbound.id, inbound)
            if (this.remoteScreenId && inbound.id === this.remoteScreenId) {
                this.remoteScreenStream = inbound
                this.onScreenStream?.(inbound)
                this.emitPeer()
                return
            }
            for (const track of inbound.getTracks()) {
                if (!this.remoteStream.getTracks().includes(track)) {
                    this.remoteStream.addTrack(track)
                }
                track.addEventListener('ended', () => {
                    if (this.remoteStream.getTracks().includes(track)) {
                        this.remoteStream.removeTrack(track)
                    }
                    this.onStream?.(new MediaStream(this.remoteStream.getTracks()))
                    this.emitPeer()
                })
            }
            this.onStream?.(new MediaStream(this.remoteStream.getTracks()))
            this.emitPeer()
        }
        pc.onconnectionstatechange = () => {
            this.updateDiagnostics({ connectionState: pc.connectionState })
            this.emitPeer()
            if (pc.connectionState === 'failed') {
                if (!this.ready && !this.closing) this.failHandshake('ICE_FAILED')
                else if (!this.closing) this.onClosed?.(pc.connectionState)
                return
            }
            if (pc.connectionState === 'closed' && !this.closing) {
                this.onClosed?.(pc.connectionState)
            }
            if (pc.connectionState === 'connected') this.refreshDiagnostics()
        }
    }

    startHandshakeTimer() {
        this.clearHandshakeTimer()
        this.handshakeTimer = setTimeout(() => {
            if (!this.ready && !this.closing) this.failHandshake('HANDSHAKE_TIMEOUT')
        }, this.handshakeTimeoutMs)
    }

    clearHandshakeTimer() {
        if (!this.handshakeTimer) return
        clearTimeout(this.handshakeTimer)
        this.handshakeTimer = null
    }

    failHandshake(code) {
        if (this.closing) return
        this.clearHandshakeTimer()
        const error = new Error(code)
        error.code = code
        error.fatal = true
        this.onError?.(error)
        this.close()
    }

    updateDiagnostics(patch) {
        this.diagnostics = { ...this.diagnostics, ...patch }
        this.onDiagnostics?.(this.diagnostics)
    }

    async refreshDiagnostics() {
        if (!this.pc) return
        try {
            const stats = await this.pc.getStats()
            let pair = null
            stats.forEach((report) => {
                if (report.type === 'transport' && report.selectedCandidatePairId) {
                    pair = stats.get(report.selectedCandidatePairId)
                }
            })
            if (!pair) {
                stats.forEach((report) => {
                    if (!pair && report.type === 'candidate-pair' && report.selected) pair = report
                })
            }
            if (!pair) return
            const local = stats.get(pair.localCandidateId)
            const remote = stats.get(pair.remoteCandidateId)
            this.updateDiagnostics({
                localCandidate: local?.candidateType || this.diagnostics.localCandidate,
                remoteCandidate: remote?.candidateType || this.diagnostics.remoteCandidate,
                relay: local?.candidateType === 'relay' || remote?.candidateType === 'relay'
            })
        } catch {
            // Diagnostics must never break the session.
        }
    }

    async negotiate() {
        if (!this.pc || this.makingOffer || this.pc.signalingState !== 'stable') return
        try {
            this.makingOffer = true
            await this.pc.setLocalDescription()
            const offer = this.pc.localDescription
            this.sendSignal('offer', { offer })
        } finally {
            this.makingOffer = false
        }
    }

    sendSignal(type, payload) {
        if (!this.peerId) return
        if (!this.detached) {
            this.onSignal?.(this.peerId, type, payload)
            return
        }
        this.sendControl({ kind: 'signal', type, ...payload }).catch((error) => {
            log.warn('rtc', 'DataChannel 内协商发送失败', { error: error.message })
            this.onError?.(error)
        })
    }

    async handleSignal(from, data) {
        if (!this.pc) {
            this.peerId = from
            this.createPeerConnection()
        }
        try {
            if (data.type === 'candidate') {
                if (!data.candidate) return
                this.updateDiagnostics({ remoteCandidate: data.candidate.type || '' })
                if (!this.pc.remoteDescription) {
                    this.candidates.push(data.candidate)
                } else {
                    await this.pc.addIceCandidate(data.candidate).catch(() => {})
                }
                return
            }
            const description = data[data.type]
            if (!description) return
            const collision = data.type === 'offer'
                && (this.makingOffer || this.pc.signalingState !== 'stable')
            this.ignoreOffer = !this.polite && collision
            if (this.ignoreOffer) return
            if (collision) {
                await this.pc.setLocalDescription({ type: 'rollback' })
            }
            await this.pc.setRemoteDescription(description)
            while (this.candidates.length) {
                await this.pc.addIceCandidate(this.candidates.shift()).catch(() => {})
            }
            if (data.type === 'offer') {
                await this.pc.setLocalDescription()
                this.sendSignal('answer', { answer: this.pc.localDescription })
            }
        } catch (error) {
            log.warn('rtc', '处理 SDP/ICE 失败', { type: data.type, error: error.message })
            this.onError?.(error)
        }
    }

    attachChannel(channel) {
        if (channel.label === CONTROL) {
            this.control = channel
            channel.onopen = () => this.sendKeyExchange()
            channel.onmessage = (event) => this.handleControlRaw(event.data)
            channel.onclose = () => {
                this.emitPeer()
                if (this.ready && !this.closing) this.onClosed?.('control-closed')
            }
            return
        }
        if (channel.label === CHAT) {
            this.chat = channel
            channel.onopen = () => this.emitPeer()
            channel.onclose = () => {
                this.emitPeer()
                if (this.ready && !this.closing) this.onClosed?.('chat-closed')
            }
            channel.onmessage = (event) => this.handleChatMessage(event.data)
            return
        }
        if (channel.label === FILE) {
            channel.binaryType = 'arraybuffer'
            this.file = channel
            channel.onmessage = (event) => this.onFileData?.(event.data)
            const waiters = this.fileWaiters.splice(0)
            for (const resolve of waiters) resolve(channel)
        }
    }

    async sendKeyExchange() {
        await this.keyPromise
        if (!this.control || this.control.readyState !== 'open') return
        this.control.send(JSON.stringify({
            type: 'key-exchange',
            publicKey: this.myPublic,
            nonce: this.myNonce
        }))
    }

    async handleControlRaw(raw) {
        let message
        try {
            message = JSON.parse(raw)
        } catch {
            return
        }
        if (message.type === 'key-exchange') {
            this.peerPublic = message.publicKey
            this.peerNonce = message.nonce
            await this.tryDerive()
            return
        }
        if (message.type === 'key-confirm') {
            await this.tryDerive()
            if (!this.aesKey) return
            const ok = await verifyConfirm(
                this.aesKey,
                message.packet,
                ...[this.myPublic, this.peerPublic].sort(),
                ...[this.myNonce, this.peerNonce].sort()
            ).catch(() => false)
            if (ok) this.markReady()
            return
        }
        if (message.type === 'encrypted' && this.aesKey) {
            const value = await decryptJson(this.aesKey, message, 'control').catch(() => null)
            if (!value) return
            if (value.kind === 'signal') {
                await this.handleSignal(this.peerId, value)
                return
            }
            if (value.kind === 'verify') {
                this.handleVerification(value)
                return
            }
            this.onControl?.(value)
        }
    }

    handleVerification(value) {
        if (!this.safetyCode || value.code !== this.safetyCode) {
            this.onVerificationFailed?.()
            return
        }
        this.remoteVerified = true
        this.maybeVerified()
    }

    confirmVerification() {
        if (!this.ready || this.verified) return
        this.localVerified = true
        this.sendControl({ kind: 'verify', code: this.safetyCode })
            .then((sent) => {
                if (!sent) this.onVerificationFailed?.()
            })
            .catch(() => this.onVerificationFailed?.())
        this.maybeVerified()
    }

    maybeVerified() {
        if (this.verified || !this.localVerified || !this.remoteVerified) return
        this.verified = true
        this.emitPeer()
        this.onVerified?.()
    }

    async tryDerive() {
        if (this.aesKey || !this.peerPublic || !this.peerNonce) return
        if (this.deriving) return this.deriving
        this.deriving = (async () => {
            await this.keyPromise
            if (this.aesKey || !this.myPublic) return
            const peerKey = await importPublicKey(this.peerPublic)
            const salt = new TextEncoder().encode([this.myNonce, this.peerNonce].sort().join('|'))
            const transcript = [
                ...[this.myPublic, this.peerPublic].sort(),
                ...[this.myNonce, this.peerNonce].sort()
            ].join('|')
            const session = await deriveSessionKey(
                this.keyPair.privateKey,
                peerKey,
                salt,
                'etransfer-1to1-aes-256-gcm-v1',
                transcript
            )
            this.aesKey = session.key
            this.safetyCode = session.safetyCode
            const packet = await confirmKey(
                this.aesKey,
                ...[this.myPublic, this.peerPublic].sort(),
                ...[this.myNonce, this.peerNonce].sort()
            )
            this.control?.send(JSON.stringify({ type: 'key-confirm', packet }))
        })()
        try {
            await this.deriving
        } finally {
            this.deriving = null
        }
    }

    markReady() {
        if (this.ready) return
        if (!this.chat || this.chat.readyState !== 'open') {
            this.chat?.addEventListener('open', () => this.markReady(), { once: true })
            return
        }
        this.ready = true
        this.clearHandshakeTimer()
        this.emitPeer()
        this.onReady?.(this.safetyCode)
    }

    handleChatMessage(raw) {
        let message
        try {
            message = JSON.parse(raw)
        } catch {
            return
        }
        if (!this.aesKey || message.type !== 'chat') return
        decryptJson(this.aesKey, message, 'chat')
            .then((payload) => this.onChat?.(payload))
            .catch((error) => log.warn('chat', '聊天解密失败', { error: error.message }))
    }

    async sendChat(payload) {
        if (!this.verified || !this.chat || this.chat.readyState !== 'open') return false
        const packet = await encryptJson(this.aesKey, payload, 'chat')
        this.chat.send(JSON.stringify({ type: 'chat', ...packet }))
        return true
    }

    broadcast(payload) {
        return this.sendChat(payload)
    }

    async sendControl(value) {
        if (!this.ready || !this.control || this.control.readyState !== 'open') return false
        const packet = await encryptJson(this.aesKey, value, 'control')
        this.control.send(JSON.stringify({ type: 'encrypted', ...packet }))
        return true
    }

    async encryptFileChunk(bytes, aad) {
        if (!this.aesKey) throw new Error('加密密钥尚未就绪')
        const packet = await encryptBytes(this.aesKey, bytes, aad)
        return { iv: packet.iv, data: packet.data }
    }

    async decryptFileChunk(iv, data, aad) {
        if (!this.aesKey) throw new Error('加密密钥尚未就绪')
        return decryptBytes(this.aesKey, iv, data, aad)
    }

    async ensureFileChannel() {
        if (this.file && this.file.readyState === 'open') return this.file
        if (this.file && this.file.readyState === 'connecting') {
            return new Promise((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error('文件通道打开超时')), 15000)
                this.file.addEventListener('open', () => {
                    clearTimeout(timer)
                    resolve(this.file)
                }, { once: true })
            })
        }
        if (!this.initiator) {
            return new Promise((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error('文件通道打开超时')), 15000)
                this.fileWaiters.push((channel) => {
                    clearTimeout(timer)
                    resolve(channel)
                })
            })
        }
        const channel = this.pc.createDataChannel(FILE, { ordered: true })
        this.attachChannel(channel)
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('文件通道打开超时')), 15000)
            channel.addEventListener('open', () => {
                clearTimeout(timer)
                resolve(channel)
            }, { once: true })
        })
    }

    addTrack(track, stream) {
        if (!this.pc) return
        this.pc.addTrack(track, stream || new MediaStream([track]))
    }

    removeTrack(track) {
        if (!this.pc) return
        for (const sender of this.pc.getSenders()) {
            if (sender.track === track) {
                try { this.pc.removeTrack(sender) } catch { /* ignore */ }
            }
        }
    }

    connectedPeers() {
        return this.verified ? [{ id: this.peerId, name: this.peerName }] : []
    }

    setScreenStreamId(streamId) {
        this.remoteScreenId = streamId || ''
        const stream = this.remoteStreams.get(this.remoteScreenId)
        if (!stream) return
        for (const track of stream.getTracks()) {
            if (this.remoteStream.getTracks().includes(track)) {
                this.remoteStream.removeTrack(track)
            }
        }
        this.remoteScreenStream = stream
        this.onScreenStream?.(stream)
        this.emitPeer()
    }

    clearScreenStream() {
        this.remoteScreenId = ''
        this.remoteScreenStream = null
        this.onScreenStream?.(null)
    }

    markDetached() {
        this.detached = true
    }

    close() {
        if (this.closing) return
        this.closing = true
        this.clearHandshakeTimer()
        for (const channel of [this.control, this.chat, this.file]) {
            try { channel?.close() } catch { /* ignore */ }
        }
        try { this.pc?.close() } catch { /* ignore */ }
    }
}
