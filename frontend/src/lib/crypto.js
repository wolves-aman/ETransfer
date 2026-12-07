const enc = new TextEncoder()
const dec = new TextDecoder()

export function toBase64(value) {
    const bytes = value instanceof Uint8Array ? value : new Uint8Array(value)
    let binary = ''
    for (const byte of bytes) binary += String.fromCharCode(byte)
    return btoa(binary)
}

export function fromBase64(value) {
    const binary = atob(value)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
    return bytes
}

export async function generateKeyPair() {
    return crypto.subtle.generateKey(
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        ['deriveBits']
    )
}

export async function exportPublicKey(key) {
    return toBase64(await crypto.subtle.exportKey('spki', key))
}

export async function importPublicKey(value) {
    return crypto.subtle.importKey(
        'spki',
        fromBase64(value),
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        []
    )
}

export async function deriveAesKey(privateKey, peerPublicKey, salt, info) {
    const shared = await crypto.subtle.deriveBits(
        { name: 'ECDH', public: peerPublicKey },
        privateKey,
        256
    )
    const hkdf = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey'])
    return crypto.subtle.deriveKey(
        { name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode(info) },
        hkdf,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    )
}

export async function encryptJson(key, value, aad) {
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const plaintext = enc.encode(JSON.stringify(value))
    const ciphertext = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: enc.encode(aad || '') },
        key,
        plaintext
    )
    return { iv: toBase64(iv), data: toBase64(ciphertext) }
}

export async function decryptJson(key, packet, aad) {
    const plaintext = await crypto.subtle.decrypt(
        {
            name: 'AES-GCM',
            iv: fromBase64(packet.iv),
            additionalData: enc.encode(aad || '')
        },
        key,
        fromBase64(packet.data)
    )
    return JSON.parse(dec.decode(plaintext))
}

export async function encryptBytes(key, bytes, aad) {
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const ciphertext = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: enc.encode(aad || '') },
        key,
        bytes
    )
    return { iv, data: new Uint8Array(ciphertext) }
}

export async function decryptBytes(key, iv, data, aad) {
    const plaintext = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv, additionalData: enc.encode(aad || '') },
        key,
        data
    )
    return new Uint8Array(plaintext)
}

export async function confirmKey(key, publicA, publicB, nonceA, nonceB) {
    const transcript = `${publicA}|${publicB}|${nonceA}|${nonceB}`
    const packet = await encryptJson(key, { text: 'etransfer-key-confirm', transcript }, 'key-confirm')
    return packet
}

export async function verifyConfirm(key, packet, publicA, publicB, nonceA, nonceB) {
    const value = await decryptJson(key, packet, 'key-confirm')
    const transcript = `${publicA}|${publicB}|${nonceA}|${nonceB}`
    return value?.text === 'etransfer-key-confirm' && value?.transcript === transcript
}

export function randomNonce() {
    return toBase64(crypto.getRandomValues(new Uint8Array(32)))
}
