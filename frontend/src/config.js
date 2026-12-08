const isDev = process.env.NODE_ENV === 'development'
const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
const host = window.location.hostname || '127.0.0.1'
const devPort = window.location.port === '8080'

function trimBase(value) {
    return String(value || '').replace(/\/+$/, '')
}

const apiBase = window.API_URL !== undefined
    ? trimBase(window.API_URL)
    : isDev || devPort
        ? `${window.location.protocol}//${host}:9090`
        : ''

const transportFromQuery = new URLSearchParams(window.location.search).get('transport')
const signalTransport = String(
    window.SIGNAL_TRANSPORT
    || transportFromQuery
    || 'ws'
).toLowerCase()

export const runtime = {
    wsUrl: window.WSURL || `${protocol}//${host}:9090`,
    apiBase,
    signalTransport: signalTransport === 'sse' ? 'sse' : 'ws',
    iceServers: window.WEBRTC_CONFIG?.iceServers || [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
    ],
    chunkSize: 64 * 1024,
    highWaterMark: 1024 * 1024
}

export function apiUrl(path) {
    return `${apiBase}${path}`
}
