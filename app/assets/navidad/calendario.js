'use strict'
const dialog = document.querySelector('dialog')
const info = document.getElementById('info')
const timer = document.querySelector('time')
let busy = false
function detail(id) {
    dialog.dataset.day = id.startsWith("day-") ? id.slice(4) : ""
    info.replaceChildren(document.getElementById(id).content.cloneNode(true))
    dialog.showModal()
}
document.getElementById('rules').onclick = () => detail('help')
for (const tile of document.querySelectorAll('.tile')) tile.onclick = () => detail('day-' + tile.dataset.day)
function reload() {
    const url = new URL(location.href)
    if (dialog.open && dialog.dataset.day) url.searchParams.set('dia', dialog.dataset.day)
    else url.searchParams.delete('dia')
    history.replaceState(null, '', url)
    location.reload()
}
const previous = new URLSearchParams(location.search).get('dia')
if (previous && /^[0-9]+$/.test(previous) && document.getElementById('day-' + previous)) detail('day-' + previous)
document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !busy) reload()
})
const started = Date.now()
function tick() {
    const diff = Number(timer.dataset.to) - Number(document.body.dataset.now) - (Date.now() - started)
    if (diff <= 0) { if (!busy) reload(); return }
    const seconds = Math.ceil(diff / 1000)
    const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    timer.textContent = parts.map(n => String(n).padStart(2, '0')).join(':')
}
if (timer) { tick(); setInterval(tick, 1000) }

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

document.addEventListener('click', async event => {
    const button = event.target.closest('button[data-mode]')
    if (!button || busy) return
    const { mode, id } = button.dataset
    if (mode === 'actualizar') return reload()
    busy = true
    button.disabled = true
    const notice = button.closest('.actions, #info').querySelector('.notice')
    const label = button.textContent
    button.textContent = 'Comprobando…'
    try {
        const result = await submit(mode, Number(id))
        if (['updated','paid','already','pending','closed','login','mission','csrf'].includes(result)) return reload()
        notice.textContent = result === 'member' ? 'Debes ser miembro de TS Community Brawl.' : 'No se ha podido confirmar. Vuelve a consultar tu progreso.'
    } catch {
        notice.textContent = 'Comprueba el estado antes de volver a reclamar.'
    } finally {
        busy = false
        button.textContent = label
        button.disabled = false
    }
})
