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
    iceTransportPolicy: window.WEBRTC_CONFIG?.iceTransportPolicy === 'relay' ? 'relay' : 'all',
    iceServers: window.WEBRTC_CONFIG?.iceServers || [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
    ],
    chunkSize: 64 * 1024,
    highWaterMark: 1024 * 1024
}

let icePromise = null

export function loadIceServers() {
    if (window.WEBRTC_CONFIG?.iceServers) return Promise.resolve(runtime.iceServers)
    if (icePromise) return icePromise
    icePromise = (async () => {
        try {
            const response = await fetch(apiUrl('/api/ice'), {
                cache: 'no-store',
                signal: AbortSignal.timeout(3000)
            })
            if (!response.ok) return runtime.iceServers
            const data = await response.json()
            if (Array.isArray(data.iceServers) && data.iceServers.length) {
                runtime.iceServers = data.iceServers
            }
        } catch {
            // STUN fallback remains available when the API is unreachable.
        }
        return runtime.iceServers
    })()
    return icePromise
}

export function apiUrl(path) {
    return `${apiBase}${path}`
}
