const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i

export class UnsafePathError extends Error {
    constructor(message) {
        super(message)
        this.name = 'UnsafePathError'
    }
}

export function sanitizeRelativePath(input, fallbackName = '') {
    const raw = String(input || fallbackName || '').replace(/\\/g, '/').trim()
    if (!raw) throw new UnsafePathError('文件路径为空')
    if (raw.length > 1024) throw new UnsafePathError('文件路径过长')
    if (raw.startsWith('/') || raw.startsWith('//') || /^[a-zA-Z]:/.test(raw)) {
        throw new UnsafePathError('不允许绝对路径')
    }
    for (const char of raw) {
        if (char.charCodeAt(0) < 32) throw new UnsafePathError('文件路径包含控制字符')
    }
    const parts = raw.split('/')
    if (parts.length > 32) throw new UnsafePathError('文件夹层级过深')
    const normalized = []
    for (const part of parts) {
        if (!part || part === '.' || part === '..') {
            throw new UnsafePathError('文件路径包含无效片段')
        }
        if (part.length > 255) throw new UnsafePathError('文件名过长')
        if (part.endsWith('.') || part.endsWith(' ')) {
            throw new UnsafePathError('文件名不能以点或空格结尾')
        }
        if (WINDOWS_RESERVED.test(part)) throw new UnsafePathError('文件名为系统保留名称')
        normalized.push(part)
    }
    return normalized.join('/')
}

export function assertUniquePaths(files) {
    const seen = new Set()
    for (const file of files) {
        const key = String(file.path || file.name).toLowerCase()
        if (seen.has(key)) {
            throw new UnsafePathError(`存在重复文件路径：${file.path || file.name}`)
        }
        seen.add(key)
    }
}
