import { nextTick, onBeforeUnmount, watch } from 'vue'

const FOCUSABLE = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])'
].join(',')

export function useFocusTrap(open, container, { onEscape } = {}) {
    let previous = null

    function focusable() {
        const root = container.value
        if (!root) return []
        return [...root.querySelectorAll(FOCUSABLE)].filter((element) => element.offsetParent !== null)
    }

    function onKeydown(event) {
        if (!open.value) return
        if (event.key === 'Escape' && onEscape) {
            event.preventDefault()
            onEscape()
            return
        }
        if (event.key !== 'Tab') return
        const items = focusable()
        if (!items.length) return
        const first = items[0]
        const last = items[items.length - 1]
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault()
            last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first.focus()
        }
    }

    function stop() {
        document.removeEventListener('keydown', onKeydown)
        if (previous && typeof previous.focus === 'function') {
            previous.focus()
        }
        previous = null
    }

    watch(open, async (value) => {
        if (value) {
            previous = document.activeElement
            await nextTick()
            const items = focusable()
            const preferred = container.value?.querySelector?.('[data-autofocus]')
            ;(preferred || items[0] || container.value)?.focus?.()
            document.addEventListener('keydown', onKeydown)
        } else {
            stop()
        }
    }, { immediate: true })

    onBeforeUnmount(stop)
}
