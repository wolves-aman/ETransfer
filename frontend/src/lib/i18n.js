import { ref } from 'vue'

const STORAGE_KEY = 'etransfer-locale'

const english = {
    '端到端加密': 'End-to-end encrypted',
    '无需安装': 'No install',
    '信令按需连接': 'Signaling on demand',
    '正在连接': 'Connecting',
    '信令节点在线': 'Signaling online',
    '信令节点离线': 'Signaling offline',
    '重试': 'Retry',
    '文件不落地，': 'Files never land,',
    '直达': 'straight to',
    '对方屏幕': 'the other screen',
    '基于 WebRTC 的点对点传输。文件、图片、语音与屏幕画面在两端之间加密直连，服务器只负责牵线，不保存任何内容。':
        'Peer-to-peer transfer over WebRTC. Files, images, voice and screen streams travel encrypted between peers. The server only helps them meet.',
    '云端留存': 'Cloud retention',
    '文件大小': 'File size',
    'WebRTC 直连': 'WebRTC direct',
    'DTLS 加密': 'DTLS encrypted',
    '房间密码': 'Room password',
    '请输入至少 4 位房间短码。': 'Enter a room code with at least 4 characters.',
    '房间短码需要 4~12 位。': 'Room code must be 4–12 characters.',
    '房间密码至少 4 位字符。': 'Room password must be at least 4 characters.',
    '操作失败，请稍后重试。': 'Something went wrong. Try again.',
    '累计创建': 'Rooms created',
    '1 对 1 房间': '1-to-1 room',
    '1 对 1 直连': '1-to-1 direct',
    '一次性会话': 'One-time session',
    '1 对 1 加密会话，关闭页面即结束。': '1-to-1 encrypted session. Closing the page ends it.',
    '等待对端加入 · 分享邀请链接': 'Waiting for the peer · share the invite link',
    '正在建立加密 P2P 通道…': 'Establishing the encrypted P2P channel…',
    '接收': 'Accept',
    '拒绝': 'Reject',
    '接收文件': 'Receive files',
    '设置房间密码': 'Set a room password',
    '当前版本固定为一次性会话；任一方离开即结束': 'This version is always a one-time session; leaving ends it.',
    '端到端加密已建立': 'End-to-end encryption ready',
    '信令已切换到 WebRTC': 'Signaling moved into WebRTC',
    '文件发送失败': 'File send failed',
    '无法接收文件夹': 'Cannot receive folder',
    '当前浏览器不支持目录选择': 'This browser does not support directory selection',
    '创建通道': 'Create channel',
    '加入通道': 'Join channel',
    '建立传输通道': 'Create a transfer channel',
    '进入传输通道': 'Join a transfer channel',
    '生成一条一次性邀请链接，对方打开即可进入同一通道。':
        'Generate a one-time invite link. Anyone who opens it joins the same channel.',
    '输入对方发来的短码，如果房间设置了密码请一并填写。':
        'Enter the short code you received. Fill in the password if the room requires one.',
    '你的昵称': 'Your name',
    '最多 24 字': 'Up to 24 chars',
    '例如 Aman': 'e.g. Aman',
    '房间短码': 'Room code',
    '留空自动生成': 'Leave blank to generate',
    '必填': 'Required',
    '例如 A7F3K2': 'e.g. A7F3K2',
    '随机': 'Random',
    '没有则留空': 'Leave blank if none',
    '至少 4 位字符': 'At least 4 characters',
    '加入时需要输入密码': 'Members must enter this password',
    '{n} 个对端已连接 · 加密直连': '{n} peer(s) connected · encrypted direct',
    '正在建立通道…': 'Creating channel…',
    '创建房间': 'Create room',
    '加入房间': 'Join room',
    '已有房间号？': 'Already have a room?',
    '还没有房间？': 'No room yet?',
    '直接加入': 'Join directly',
    '创建一个': 'Create one',
    '复制房间号': 'Copy room code',
    '邀请 / 二维码': 'Invite / QR',
    '传输队列': 'Transfer queue',
    '房间日志': 'Room logs',
    '离开': 'Leave',
    '通道状态': 'Channel status',
    '你': 'You',
    '对端': 'Peer',
    '等待': 'Waiting',
    '密码保护': 'Password protected',
    '邀请链接': 'Invite link',
    '二维码': 'QR code',
    '快速发送': 'Quick send',
    '文件': 'Files',
    '多选 / 任意格式': 'Multi-select / any format',
    '图片': 'Images',
    '粘贴 / 压缩': 'Paste / compress',
    '文件夹': 'Folder',
    '递归发送': 'Send recursively',
    '停止共享': 'Stop sharing',
    '共享屏幕': 'Share screen',
    '含系统音频': 'With system audio',
    '搜索消息': 'Search messages',
    '麦克风': 'Microphone',
    '摄像头': 'Camera',
    '屏幕共享': 'Screen share',
    '结束通话': 'End call',
    '清空': 'Clear',
    '没有匹配的消息': 'No matching messages',
    '通道已就绪': 'Channel ready',
    '换个关键词，或清空搜索。': 'Try another keyword or clear the search.',
    '松手即可发送': 'Drop to send',
    '支持多文件、文件夹、图片；会按顺序进入传输队列。':
        'Multiple files, folders and images are supported and queued in order.',
    '关闭': 'Close',
    '正在建立 P2P 数据通道，消息会在通道就绪后可用。':
        'Establishing the P2P data channel. Messages will work once it is ready.',
    '输入消息，或把文件拖进来…': 'Type a message, or drop files here…',
    '等待通道建立…': 'Waiting for the channel…',
    '发送文件': 'Send files',
    '发送图片': 'Send images',
    '发送文件夹': 'Send folder',
    'ENTER 发送 · SHIFT+ENTER 换行': 'ENTER to send · SHIFT+ENTER for newline',
    '粘贴图片 / 拖入文件': 'Paste images / drop files',
    '消息已撤回': 'Message recalled',
    '复制': 'Copy',
    '撤回': 'Recall',
    '已完成': 'Complete',
    '接收中': 'Receiving',
    '已复制': 'Copied',
    '房间密码：{password}': 'Room password: {password}',
    '排队中': 'Queued',
    '传输中': 'Transferring',
    '已暂停': 'Paused',
    '失败': 'Failed',
    '队列为空，拖入文件或从聊天框发送。': 'Queue is empty. Drop files or send from the composer.',
    '{n} 个对端': '{n} peer(s)',
    '暂停': 'Pause',
    '继续': 'Resume',
    '取消': 'Cancel',
    '传输全部走 WebRTC DataChannel，不经过服务器。': 'Transfers use WebRTC DataChannel only, never the server.',
    '已取消': 'Canceled',
    '导出': 'Export',
    '暂无日志。连接、信令、传输和媒体事件都会出现在这里。': 'No logs yet. Connections, signaling, transfers and media events appear here.',
    '日志仅保存在当前页面内存中，关闭页面即清空。它只会在房间界面出现。': 'Logs live in this page only and are cleared when it closes. They are visible only inside a room.',
    '你 · 摄像头': 'You · camera',
    '关闭麦克风': 'Mute microphone',
    '开启麦克风': 'Unmute microphone',
    '关闭摄像头': 'Turn camera off',
    '开启摄像头': 'Turn camera on',
    '你正在共享屏幕': 'You are sharing your screen',
    '{name} 正在共享屏幕': '{name} is sharing their screen',
    '正在共享屏幕': 'is sharing their screen',
    '还原': 'Restore',
    '最大化': 'Maximize',
    '退出沉浸': 'Exit immersive',
    '沉浸全屏': 'Immersive fullscreen',
    '隐藏画面': 'Hide video',
    '正在建立共享画面…': 'Establishing screen share…',
    '拖动调整大小': 'Drag to resize',
    '{name} 正在共享屏幕，点击展开': '{name} is sharing their screen. Click to expand.',
    '展开': 'Expand',
    '通道已创建': 'Channel created',
    '短码 {code}': 'Code {code}',
    '创建房间失败': 'Could not create room',
    '已进入通道': 'Joined the channel',
    '加入房间失败': 'Could not join room',
    '已离开通道': 'Left the channel',
    '无法连接服务': 'Cannot connect to the server',
    '房间已关闭': 'Room closed',
    '通道已结束': 'The channel ended',
    '操作失败': 'Action failed',
    '服务器返回错误': 'The server returned an error',
    '暂无接收者': 'No receiver yet',
    '文件接收完成': 'File received',
    '文件接收失败': 'File receive failed',
    '房间号已复制': 'Room code copied',
    '邀请链接已复制': 'Invite link copied',
    '信令连接中断': 'Signaling interrupted',
    '正在尝试恢复连接…': 'Trying to restore the connection…',
    '图片 {n}': 'Image {n}',
    '上一张': 'Previous',
    '下一张': 'Next',
    '确认操作': 'Confirm action',
    '确定': 'Confirm',
    '会话已结束': 'Session ended',
    '你取消了共享': 'You canceled screen sharing',
    '发送方已停止': 'Sender stopped',
    '图片处理失败': 'Image processing failed',
    '图片较大': 'Image too large',
    '对端尚未建立加密连接': 'The peer has not established an encrypted connection',
    '屏幕共享失败': 'Screen sharing failed',
    '已拒绝接收': 'Receiving declined',
    '已转为文件传输': 'Sent as a file instead',
    '摄像头不可用': 'Camera unavailable',
    '连接已断开': 'Connection lost',
    '麦克风不可用': 'Microphone unavailable',
    '已保存': 'Saved',
    '加密通道已连接': 'Encrypted channel connected',
    '等待对端加入': 'Waiting for the peer',
    '离开会话': 'Leave session',
    '离开后双方会话都会结束，未完成的传输会被取消。确定离开？': 'Leaving ends the session for both sides and cancels unfinished transfers. Leave?',
    '邀请对端': 'Invite peer',
    '扫码或打开链接加入，链接在会话期间有效。': 'Scan or open the link to join; it is valid for this session.',
    '一次性会话：任一方离开后立即销毁。': 'One-time session: destroyed when either side leaves.',
    '文件只在双方之间直连，服务器只转发信令。': 'Files connect directly between the two peers; the server only relays signaling.',
    '搜索消息、文件名或对端…': 'Search messages, file names or peer…',
    '分享上方链接或二维码邀请对端，消息与文件都会加密直连。': 'Share the link or QR above. Messages and files stay encrypted and peer-to-peer.',
    '任一方离开即销毁，不可重复使用': 'Destroyed when either side leaves; cannot be reused.',
    '端到端加密：文件不经过服务器，只在双方之间直连。': 'End-to-end encrypted: files go directly between the two peers, never through the server.'
}

function initialLocale() {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'zh' || saved === 'en') return saved
    return String(navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

export const locale = ref(initialLocale())

export function t(text, params = {}) {
    const value = locale.value === 'en' ? (english[text] || text) : text
    return String(value).replace(/\{(\w+)\}/g, (_, key) => params[key] ?? `{${key}}`)
}

const TITLES = {
    zh: 'ETransfer · 1 对 1 端到端加密传输',
    en: 'ETransfer · 1-to-1 end-to-end encrypted transfer'
}

function applyDocumentLocale() {
    const lang = locale.value === 'zh' ? 'zh-CN' : 'en'
    document.documentElement.lang = lang
    document.title = TITLES[locale.value]
}

export function setLocale(next) {
    locale.value = next === 'en' ? 'en' : 'zh'
    localStorage.setItem(STORAGE_KEY, locale.value)
    applyDocumentLocale()
}

export function toggleLocale() {
    setLocale(locale.value === 'zh' ? 'en' : 'zh')
}

applyDocumentLocale()
