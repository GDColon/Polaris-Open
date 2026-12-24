'use strict'
const dialog = document.querySelector('dialog')
const info = document.getElementById('info')
let busy = false
let started = Date.now()

function confetti() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate) return
    const layer = document.createElement('div')
    layer.className = 'confetti'
    layer.setAttribute('aria-hidden', 'true')
    info.append(layer)
    const colors = ['#ffda3d','#ff5586','#79ffae','#8deeff','#d5a3ff','#ffffff']
    for (let i = 0; i < 43; i++) {
        const bit = document.createElement('i')
        bit.style.background = colors[i % colors.length]
        bit.style.left = Math.random() * 100 + '%'
        layer.append(bit)
        bit.animate([
            { transform: 'translateY(0)' },
            { transform: `translate(${(Math.random() - .5) * 145}px, ${dialog.scrollHeight + 40}px) rotate(${360 + Math.random() * 900}deg)` },
        ], { duration: 1000 + Math.random() * 950, delay: Math.random() * 480 })
    }
    setTimeout(() => layer.remove(), 2500)
}

function detail(id, celebrate = false) {
    dialog.dataset.day = id.startsWith('day-') ? id.slice(4) : ''
    info.replaceChildren(document.getElementById(id).content.cloneNode(true))
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
    if (celebrate && info.querySelector('.receipt')) confetti()
}
document.getElementById('rules').onclick = () => detail('help')
dialog.addEventListener('click', event => {
    const rect = dialog.getBoundingClientRect()
    const outside = event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom)
    if (outside || event.target.closest('[data-back]')) dialog.close()
})
dialog.addEventListener('close', () => {
    info.replaceChildren()
    const url = new URL(location.href)
    if (url.searchParams.has('dia')) {
        url.searchParams.delete('dia')
        history.replaceState(null, '', url)
    }
})
const previous = new URLSearchParams(location.search).get('dia')
if (previous && /^[0-9]+$/.test(previous) && document.getElementById('day-' + previous)) detail('day-' + previous)

function tick() {
    const timer = document.querySelector('time')
    if (!timer) return
    const diff = Number(timer.dataset.to) - Number(document.body.dataset.now) - (Date.now() - started)
    if (diff <= 0) { if (!busy) update(); return }
    const seconds = Math.ceil(diff / 1000)
    const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    timer.textContent = parts.map(n => String(n).padStart(2, '0')).join(':')
}
async function submit(mode, day) {
    const response = await fetch('/calendario-navidad/' + mode, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]').content,
        },
        body: JSON.stringify({ day }),
    })
    return (await response.json()).result
}

async function refresh(celebrateId) {
    const response = await fetch('/calendario-navidad', { cache: 'no-store' })
    if (!response.ok) throw Error('calendar')
    const page = new DOMParser().parseFromString(await response.text(), 'text/html')
    if (!page.querySelector('template#day-14')) throw Error('calendar')
    const csrf = 'meta[name="csrf-token"]'
    document.querySelector(csrf).content = page.querySelector(csrf).content
    document.querySelector('main').replaceWith(page.querySelector('main'))
    for (const template of page.querySelectorAll('template')) document.getElementById(template.id).replaceWith(template)
    document.body.dataset.now = page.body.dataset.now
    started = Date.now()
    tick()
    const day = dialog.dataset.day
    if (dialog.open && day) detail('day-' + day, celebrateId === day)
}

async function update(button) {
    if (busy) return
    busy = true
    const { mode, id } = button?.dataset || {}
    const label = button?.textContent
    if (button) {
        button.disabled = true
        button.textContent = mode === 'reclamar' ? 'Entregando…' : 'Comprobando…'
    }
    try {
        const result = mode && mode !== 'actualizar' ? await submit(mode, Number(id)) : 'updated'
        if (['updated','paid','already','pending','closed','login','mission','csrf','unavailable'].includes(result)) {
            await refresh(result === 'paid' ? id : null)
        } else {
            const notice = button?.closest('.actions')?.querySelector('.notice')
            if (notice) notice.textContent = result === 'member' ? 'Debes ser miembro de TS Community Brawl.' : 'Entrega no disponible. Vuelve a intentarlo en unos minutos.'
        }
    } catch {
        const notice = info.querySelector('.notice')
        if (notice) notice.textContent = 'No se pudo actualizar. Comprueba el estado antes de volver a reclamar.'
        const timer = document.querySelector('time')
        if (timer && !button) {
            timer.textContent = 'Actualizando…'
            started = Date.now() - (Number(timer.dataset.to) - Number(document.body.dataset.now)) + 30000
        }
    } finally {
        busy = false
        if (button) {
            button.textContent = label
            button.disabled = false
        }
    }
}
document.addEventListener('click', event => {
    const tile = event.target.closest('.tile')
    if (tile) detail('day-' + tile.dataset.day)
    const button = event.target.closest('button[data-mode]')
    if (button) update(button)
})
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) update()
})
tick()
setInterval(tick, 1000)
