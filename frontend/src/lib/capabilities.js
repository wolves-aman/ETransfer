function has(name) {
    return typeof window[name] === 'function'
}

export const capabilities = Object.freeze({
    secureContext: window.isSecureContext === true,
    webrtc: has('RTCPeerConnection'),
    crypto: Boolean(window.crypto?.subtle),
    websocket: has('WebSocket'),
    filePicker: has('showSaveFilePicker'),
    directoryPicker: has('showDirectoryPicker'),
    displayMedia: Boolean(navigator.mediaDevices?.getDisplayMedia),
    userMedia: Boolean(navigator.mediaDevices?.getUserMedia),
    clipboard: Boolean(navigator.clipboard?.writeText)
})

export function blockingCapability() {
    if (!capabilities.websocket) return 'websocket'
    if (!capabilities.secureContext) return 'secure'
    if (!capabilities.crypto) return 'crypto'
    if (!capabilities.webrtc) return 'webrtc'
    return ''
}

export function capabilityMessage(code) {
    switch (code) {
        case 'secure':
            return { title: '需要 HTTPS', body: '加密密钥只在安全上下文中可用，请通过 HTTPS 或 localhost 打开。' }
        case 'crypto':
            return { title: '浏览器不支持 Web Crypto', body: '请升级浏览器后再使用端到端加密。' }
        case 'webrtc':
            return { title: '浏览器不支持 WebRTC', body: '当前浏览器无法建立点对点通道，请使用最新版 Chrome、Edge、Firefox 或 Safari。' }
        case 'websocket':
            return { title: '浏览器不支持实时连接', body: '当前浏览器过于陈旧，无法连接信令服务。' }
        default:
            return null
    }
}

export function filePickerFallbackMessage() {
    return capabilities.filePicker
        ? ''
        : '当前浏览器不支持选择保存位置，接收的文件会逐个下载。'
}

export function directoryPickerUnsupportedMessage() {
    return capabilities.directoryPicker
        ? ''
        : '当前浏览器不支持选择接收文件夹，请让发送方改为逐个发送文件。'
}
