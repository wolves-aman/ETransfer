import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const serverBin = path.resolve(root, process.env.E2E_SERVER_BIN || (process.platform === 'win32' ? 'etransfer.exe' : 'etransfer'))
const serverPort = Number(process.env.E2E_PORT || 9097)
const relayMode = process.env.E2E_RELAY === '1'
const turnUrl = process.env.E2E_TURN_URL || ''
const chromeCandidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
].filter(Boolean)
const chromePath = chromeCandidates.find((candidate) => fs.existsSync(candidate))
if (!chromePath) {
    console.error('Chrome/Chromium not found. Set CHROME_PATH.')
    process.exit(2)
}
if (!fs.existsSync(serverBin)) {
    console.error(`Server binary not found: ${serverBin}. Build it first.`)
    process.exit(2)
}

let server = null
let serverOutput = ''
const browsers = []
let failed = false

function startServer() {
    const stats = path.join(os.tmpdir(), `etransfer-e2e-${process.pid}.json`)
    server = spawn(serverBin, [], {
        cwd: root,
        env: {
            ...process.env,
            PORT: String(serverPort),
            STATS_FILE: stats,
            LOG_LEVEL: 'warn',
            ...(relayMode && turnUrl ? { TURN_URLS: turnUrl, TURN_SECRET: process.env.TURN_SECRET || 'testsecret' } : {})
        },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true
    })
    server.stdout.on('data', (chunk) => { serverOutput += chunk.toString() })
    server.stderr.on('data', (chunk) => { serverOutput += chunk.toString() })
    server.on('error', (error) => { serverOutput += String(error) })
}

async function waitServer() {
    let lastError = null
    for (let i = 0; i < 80; i += 1) {
        try {
            const response = await fetch(`http://127.0.0.1:${serverPort}/health`)
            if (response.ok) return
        } catch (error) { lastError = error }
        await sleep(100)
    }
    throw new Error(`server did not become healthy: ${lastError?.message || ''} ${serverOutput.slice(0, 1000)}`)
}

class CdpPage {
    constructor(proc, socket) {
        this.proc = proc
        this.socket = socket
        this.id = 0
        this.pending = new Map()
        this.errors = []
        this.socket.addEventListener('message', (event) => {
            const message = JSON.parse(event.data)
            if (message.method === 'Runtime.exceptionThrown') {
                this.errors.push(message.params.exceptionDetails?.exception?.description || message.params.exceptionDetails?.text || 'exception')
            }
            if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
                this.errors.push(message.params.args.map((arg) => arg.value || arg.description || '').join(' '))
            }
            const pending = this.pending.get(message.id)
            if (!pending) return
            this.pending.delete(message.id)
            if (message.error) pending.reject(new Error(message.error.message))
            else pending.resolve(message.result)
        })
    }

    static async launch(port) {
        const profile = path.join(os.tmpdir(), `etransfer-e2e-chrome-${port}-${Date.now()}`)
        const proc = spawn(chromePath, [
            '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
            '--disable-extensions', '--no-first-run', '--hide-scrollbars',
            `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'
        ], { stdio: 'ignore', windowsHide: true })
        browsers.push(proc)
        for (let i = 0; i < 80; i += 1) {
            try {
                const response = await fetch(`http://127.0.0.1:${port}/json/version`)
                if (response.ok) break
            } catch { /* retry */ }
            await sleep(100)
        }
        const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
        const target = targets.find((item) => item.type === 'page')
        const socket = new WebSocket(target.webSocketDebuggerUrl)
        await new Promise((resolve, reject) => {
            socket.addEventListener('open', resolve, { once: true })
            socket.addEventListener('error', reject, { once: true })
        })
        const page = new CdpPage(proc, socket)
        await page.send('Page.enable')
        await page.send('Runtime.enable')
        return page
    }

    send(method, params = {}) {
        this.id += 1
        return new Promise((resolve, reject) => {
            this.pending.set(this.id, { resolve, reject })
            this.socket.send(JSON.stringify({ id: this.id, method, params }))
        })
    }

    async evaluate(expression) {
        const result = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
        if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
        return result.result.value
    }

    async waitFor(expression, timeout = 20_000) {
        const start = Date.now()
        while (Date.now() - start < timeout) {
            if (await this.evaluate(expression)) return
            await sleep(120)
        }
        throw new Error(`timeout: ${expression}`)
    }

    async fill(selector, value) {
        await this.evaluate(`(() => {
            const el = document.querySelector(${JSON.stringify(selector)})
            const setter = Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set
            setter.call(el, ${JSON.stringify(value)})
            el.dispatchEvent(new Event('input', { bubbles: true }))
        })()`)
    }

    close() {
        try { this.socket.close() } catch { /* ignore */ }
        try { this.proc.kill() } catch { /* ignore */ }
    }
}

try {
    startServer()
    await waitServer()
    const a = await CdpPage.launch(9601)
    const b = await CdpPage.launch(9602)

    const initScript = "localStorage.setItem('etransfer-locale', 'zh');" + (relayMode ? "window.WEBRTC_CONFIG = { iceTransportPolicy: 'relay' };" : '')
    await a.send('Page.addScriptToEvaluateOnNewDocument', { source: initScript })
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: initScript })
    await a.send('Page.navigate', { url: `http://127.0.0.1:${serverPort}/` })
    await a.waitFor("Boolean(document.querySelector('.create-card'))")
    await a.fill('#name', 'Alice')
    await a.fill('#code', 'E2E001')
    await a.evaluate("document.querySelector('form.create-card').requestSubmit()")
    await a.waitFor("Boolean(document.querySelector('.room-screen'))")

    await b.send('Page.navigate', { url: `http://127.0.0.1:${serverPort}/#/E2E001` })
    await b.waitFor("Boolean(document.querySelector('.create-card'))")
    await b.fill('#name', 'Bob')
    await b.evaluate("document.querySelector('form.create-card').requestSubmit()")
    await b.waitFor("Boolean(document.querySelector('.room-screen'))")

    await a.waitFor("Boolean(document.querySelector('.safety-code'))")
    await b.waitFor("Boolean(document.querySelector('.safety-code'))")
    const codeA = await a.evaluate("document.querySelector('.safety-code').innerText.replace(/\\s/g, '')")
    const codeB = await b.evaluate("document.querySelector('.safety-code').innerText.replace(/\\s/g, '')")
    if (!/^\d{6}$/.test(codeA) || codeA !== codeB) throw new Error(`safety code mismatch: ${codeA} / ${codeB}`)

    await a.evaluate("document.querySelector('.safety-card .btn.primary').click()")
    await b.evaluate("document.querySelector('.safety-card .btn.primary').click()")
    await a.waitFor("!document.querySelector('.safety-code')")
    await b.waitFor("!document.querySelector('.safety-code')")
    await a.waitFor("document.querySelector('.room-meta-chips')?.innerText.includes('安全码已验证')")
    if (relayMode) await a.waitFor("document.querySelector('.room-meta-chips')?.innerText.includes('TURN 中继')", 30_000)

    await a.fill('.composer textarea', 'e2e encrypted message')
    await a.evaluate("document.querySelector('.send-btn').click()")
    await b.waitFor("[...document.querySelectorAll('.text-content')].some((el) => el.textContent === 'e2e encrypted message')")

    const pickerStub = `window.__e2eChunks = []
        window.showSaveFilePicker = async function () {
            return {
                createWritable: async function () {
                    return {
                        write: async function (chunk) { window.__e2eChunks.push(Array.from(new Uint8Array(chunk))) },
                        close: async function () {},
                        abort: async function () {}
                    }
                }
            }
        }`
    await b.evaluate(pickerStub)
    const payload = `file-integrity-${'x'.repeat(2000)}`
    await a.evaluate(`(() => {
        const file = new File([new TextEncoder().encode(${JSON.stringify(payload)})], 'e2e.txt', { type: 'text/plain' })
        const transfer = new DataTransfer()
        transfer.items.add(file)
        const input = document.querySelectorAll('input[type=file]')[0]
        input.files = transfer.files
        input.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
    await b.waitFor("Boolean(document.querySelector('.dialog-card'))")
    await b.evaluate("document.querySelector('.dialog-card .btn.primary').click()")
    await b.waitFor("document.querySelector('.file-status')?.innerText.includes('已校验')", 30_000)
    const savedBytes = await b.evaluate('window.__e2eChunks.flat()')
    const savedText = new TextDecoder().decode(new Uint8Array(savedBytes))
    if (savedText !== payload) throw new Error('received file does not match sent bytes')

    if (a.errors.length || b.errors.length) {
        throw new Error(`browser errors: ${JSON.stringify({ a: a.errors, b: b.errors })}`)
    }
    console.log('E2E PASS')
    console.log(JSON.stringify({ code: codeA, chat: true, fileBytes: savedBytes.length, fileVerified: true, relay: relayMode || undefined }))
    a.close()
    b.close()
} catch (error) {
    failed = true
    console.error('E2E FAIL:', error.message)
} finally {
    for (const proc of browsers) {
        try { proc.kill() } catch { /* ignore */ }
    }
    if (server) {
        try { server.kill() } catch { /* ignore */ }
    }
    process.exitCode = failed ? 1 : 0
}
