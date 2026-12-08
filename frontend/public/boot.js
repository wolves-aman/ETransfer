(function () {
    var dev = location.port === '8080'
    var secure = location.protocol === 'https:'
    if (window.WSURL === undefined) {
        window.WSURL = dev
            ? (secure ? 'wss://' : 'ws://') + location.hostname + ':9090'
            : (secure ? 'wss://' : 'ws://') + location.host + '/ws'
    }
    if (window.API_URL === undefined) {
        window.API_URL = dev
            ? location.protocol + '//' + location.hostname + ':9090'
            : ''
    }
})()
