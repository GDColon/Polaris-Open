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
    const height = dialog.scrollHeight
    for (let i = 0; i < 76; i++) {
        const bit = document.createElement('i')
        bit.style.background = colors[i % colors.length]
        const side = i % 2 ? 1 : -1
        const rise = 80 + Math.random() * 110
        const reach = side * dialog.clientWidth * (.2 + Math.random() * .75)
        bit.style.left = side === 1 ? '4%' : '96%'
        bit.style.top = '33%'
        layer.append(bit)
        bit.animate([
            { transform: 'scale(.2)' },
            { transform: `translate(${reach * .6}px, -${rise}px) rotate(310deg)`, offset: .24, opacity: 1 },
            { transform: `translate(${reach * .83}px, ${height * .14}px) rotate(660deg)`, opacity: .8, offset: .64 },
            { transform: `translate(${reach}px, ${height * .7}px) rotate(1040deg)`, opacity: 0 },
        ], { duration: 2300 + Math.random() * 1450, delay: (i < 44 ? 120 : 1120) + Math.random() * 380 })
    }
    setTimeout(() => layer.remove(), 5300)
}

function detail(id, celebrate = false) {
    dialog.dataset.day = id.startsWith('day-') ? id.slice(4) : ''
    info.replaceChildren(document.getElementById(id).content.cloneNode(true))
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
    if (celebrate && info.querySelector('.receipt')) {
        info.querySelector('.receipt').classList.add('celebrate')
        confetti()
    }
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

async function refresh(openId, celebrate) {
    const response = await fetch('/calendario-navidad', { cache: 'no-store' })
    if (!response.ok) throw Error('calendar')
    const page = new DOMParser().parseFromString(await response.text(), 'text/html')
    if (!page.querySelector('template#day-14')) throw Error('calendar')
    const csrf = 'meta[name="csrf-token"]'
    document.querySelector(csrf).content = page.querySelector(csrf).content
    document.getElementById('account').replaceWith(page.getElementById('account'))
    document.querySelector('main').replaceWith(page.querySelector('main'))
    for (const template of page.querySelectorAll('template')) document.getElementById(template.id).replaceWith(template)
    document.body.dataset.now = page.body.dataset.now
    started = Date.now()
    tick()
    if (openId) detail('day-' + openId, celebrate)
    else if (dialog.open && dialog.dataset.day && !info.querySelector('.celebrate')) detail('day-' + dialog.dataset.day, celebrate)
}

function notice(text) {
    const target = document.querySelector('#profile')?.getClientRects().length ? document.querySelector('#profile .notice') :
         info.querySelector('.notice') || document.getElementById('feedback')
    target.textContent = text
    if (target.id === 'feedback' && text) setTimeout(() => { target.textContent = '' }, 6000)
}

async function update(button) {
    if (busy) return
    busy = true
    const { mode, id } = button?.dataset || {}
    const label = button?.textContent
    if (button) {
        notice('')
        button.disabled = true
        button.textContent = button.classList.contains('direct') ? '…' : mode === 'reclamar' ? 'Entregando…' : 'Comprobando…'
    }
    try {
        const result = mode && mode !== 'actualizar' ? await submit(mode, Number(id)) : 'updated'
        if (mode === 'logout' && result === 'logout') {
            location.replace('/calendario-navidad')
            return
        }
        if (['updated','paid','already','pending','closed','login','mission','csrf','unavailable'].includes(result)) {
            const direct = button?.classList.contains('direct')
            await refresh(direct ? id : undefined, result === 'paid')
            if (result === 'csrf') notice('Sesión actualizada. Inténtalo de nuevo.')
            if (result === 'unavailable') notice('Este regalo no está disponible ahora.')
        } else {
            notice(result === 'member' ? 'Debes ser miembro de TS Community Brawl.' : 'Entrega no disponible. Vuelve a intentarlo en unos minutos.')
        }
    } catch {
        notice('No se pudo actualizar. Comprueba el estado antes de volver a reclamar.')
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
    const button = event.target.closest('button[data-mode]')
    if (button) return update(button)
    const tile = event.target.closest('.tile')
    if (tile && !busy) detail('day-' + tile.dataset.day)
})
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) update()
})
tick()
setInterval(tick, 1000)
