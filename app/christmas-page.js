const { escapeHtml } = require('./page-meta')
const { fmt, current } = require('../classes/ChristmasCalendar')

const rarity = { verde: 'Especial', azul: 'Superespecial', morado: 'Épico', rojo: 'Mítico', oro: 'Legendario' }
const { guild, path } = require('../classes/ChristmasCalendar')
function box(day) {
    return `<img class="gift" src="/assets/navidad/${day.art === 'morado' ? 'rosa' : day.art}.png" alt="">`
}
const statuses = { locked: 'Bloqueado', expired: 'Finalizado', claimed: 'Reclamado', active: 'En curso', ready: 'Reclamar', pending: 'En revisión' }
const icons = {
    locked: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    claimed: '<path d="m4 12 5 5L20 6"/>', ready: '<path d="M12 3v11m0 5v1"/>',
    expired: '<path d="M5 5l14 14M19 5 5 19"/>',
}
function bar(t, mini = false) {
    return `<span class="meter${mini ? ' mini' : ''}" role="progressbar" aria-label="${escapeHtml(t.label)}"
        aria-valuenow="${t.value}" aria-valuemin="0" aria-valuemax="${t.goal}">
        <i style="width:${100 * t.value / t.goal}%"></i>${mini ? '' : `<b>${fmt(t.value)}/${fmt(t.goal)}</b>`}</span>`
}
function card(d, active) {
    const label = statuses[d.status]
    const best = d.tasks?.reduce((a,b) => a.value / a.goal >= b.value / b.goal ? a : b)
    const bottom = d.status === 'active' ? bar(best, true)
        : d.status === 'locked' ? '' : `<span class="tag">${label}</span>`
    return `<button type="button" class="tile ${d.art} ${d.status} ${active ? 'today' : ''}" data-day="${d.id}"
        aria-label="${d.date}, ${escapeHtml(d.title)}, ${rarity[d.art]}, ${label}" ${active ? 'aria-current="date"' : ''}>
        <span class="date">${d.date}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[d.status] || '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>'}</svg></span>
        ${box(d)}<span class="name">${escapeHtml(d.title)}</span>${bottom}</button>`
}
function reward(d) {
    const { coins, roles, xp, joker, stickerName } = d.prize
    const paid = d.status === 'claimed'
    const items = [
        coins && `<span><img src="/assets/navidad/moneda.png" alt="">${fmt(coins)} ${coins === 1 ? 'moneda' : 'monedas'}</span>`,
        xp && `<span><img src="/assets/icons/xp.png" alt="">${fmt(xp)} XP</span>`,
        ...roles.filter(r => !r.replaced).map(r => `<span>${r.key === 'elfo' ? '🧝' : '❄️'} ${escapeHtml(r.name)}</span>`),
        joker && '<span>🃏 Comodín de Navidad</span>',
        stickerName && `<span>Sticker «${escapeHtml(stickerName)}»</span>`,
    ].filter(Boolean).join('')
    const extra = roles.filter(r => r.replaced).map(r => `${escapeHtml(r.name)} (+${fmt(r.value)})`)
    const compensation = roles.length && roles.every(r => r.value === roles[0].value)
        ? `+${fmt(roles[0].value)} por cada rol que ya tengas${roles.some(r => r.key === 'elfo') ? ' o superes' : ''}.`
        : roles.map(r => `${escapeHtml(r.name)} (+${fmt(r.value)} si ya lo tienes)`).join(', ')
    return `<section class="prize"><h3>${paid ? 'Has recibido' : 'Recompensa'}</h3>
        <div class="items">${items}</div>
        ${extra.length ? `<p>El total incluye la compensación por ${extra.join(' y ')}.</p>` : ''}
        ${compensation && !paid && d.status !== 'pending' ? `<p>${compensation}</p>` : ''}
        ${joker ? `<p>${d.jokerUsed ? 'Comodín utilizado' : 'Completa otra misión abierta sin hacer la tarea. Un solo uso.'}</p>` : ''}
        ${stickerName && paid ? `<a class="cta" download href="${path}/sticker/${d.id}">Descargar sticker PNG</a>` : ''}</section>`
}
function mission(d) {
    return d.tasks.map(t => {
        const label = escapeHtml(t.label)
        const link = t.channel ? `<a class="channel" href="https://discord.com/channels/${guild}/${t.channel}" target="_blank" rel="noopener">${label} ↗</a>` : label
        return `<div class="task">${link}${bar(t)}</div>`
    }).join('<div class="or">o bien</div>')
}
function login(id) {
    const next = path + (id ? '?dia=' + id : '')
    return `<a class="cta" href="/discord?next=${encodeURIComponent(next)}">Entrar con Discord</a>`
}
function action(d, model) {
    if (!model.enabled) return 'Calendario en preparación'
    if (!['active', 'ready'].includes(d.status)) return statuses[d.status]
    if (!model.signedIn) return login(d.id)
    const ready = d.status === 'ready'
    const balance = d.tasks.some(t => t.type === 'saldo')
    return `<button class="cta ${ready ? 'collect' : ''}" data-id="${d.id}" data-mode="${ready ? 'reclamar' : balance ? 'saldo' : 'actualizar'}">
        ${ready ? '¡Reclamar regalo!' : balance ? 'Comprobar saldo' : 'Actualizar progreso'}</button>
        ${d.canSkip ? `<details><summary>🃏 Usar comodín</summary><p>Gastarás tu único comodín en esta misión.</p>
        <button class="cta" data-id="${d.id}" data-mode="comodin">Confirmar uso</button></details>` : ''}`
}
function detail(d, model) {
    const locked = d.status === 'locked'
    const paid = d.status === 'claimed'
    const heading = `<h2>${escapeHtml(d.title)} <small>${d.date}</small></h2>`
    const keepsake = paid ? `<b class="number">#${String(d.id).padStart(2, '0')}</b>
        <i class="spark" aria-hidden="true">✦</i><i class="spark right" aria-hidden="true">✦</i>` : ''
    const cap = `<div class="cap ${d.art}">${keepsake}${box(d)}<span>${rarity[d.art]}</span></div>`
    if (paid) return `<template id="day-${d.id}"><div class="receipt">${cap}
        <div class="content">${heading}<div class="success" role="status">✓ Regalo reclamado</div>
        ${reward(d)}<button class="cta" data-back>Volver al calendario</button></div></div></template>`
    return `<template id="day-${d.id}">${cap}
        <div class="content">${heading}${locked ? `<p>Se abre a las ${model.hour} (hora peninsular).</p>` : `
        ${d.skipped ? '<p>🃏 Misión completada con tu comodín</p>' :
            `<section><h3>${d.tasks.length === 2 ? 'Elige una misión' : 'Tu misión'}</h3>${mission(d)}</section>`}
        ${reward(d)}<div class="actions">${action(d, model)}<div class="notice" role="status"></div></div>`}
        </div></template>`
}
module.exports = function page(model) {
    const { days, signedIn, now, hour, end } = model
    const today = current(model, now)
    const count = days.filter(x => x.status === 'claimed').length
    const timer = days.find(x => x.open > now)?.open || (now < end ? end : null)
    const endText = new Date(end).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
    return `<!doctype html><html lang="es"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#091335">
    <meta name="csrf-token" content="${escapeHtml(model.csrf || '')}">
    <title>Calendario de Navidad · TS Community Brawl</title>
    <link rel="icon" href="/assets/server-icon-128.webp"><link rel="stylesheet" href="/css/navidad.css?v=2412b">
    <script defer src="/assets/navidad/calendario.js?v=2412b"></script></head>
    <body data-now="${now}">
    <header><div class="wrap"><a class="brand" href="https://tscommunity.es/"><img width="38" height="38" src="/assets/server-icon-128.webp" alt="">
    <span>TS Community <em>Brawl</em></span></a><button id="rules">Cómo jugar <b>?</b></button></div></header>
    <main class="wrap">
    <section class="title"><span>24 DIC &nbsp; ✦ &nbsp; 6 ENE</span><h1>CALENDARIO DE <em>NAVIDAD</em></h1></section>
    <div class="summary">${signedIn ? `<strong>${count}/${days.length} regalos</strong>` : login()}
    ${timer ? `<span>${!today ? 'Abre en' : timer === end ? 'Cierra en' : 'Siguiente en'} <time data-to="${timer}"></time></span>` : '<span>Evento finalizado</span>'}</div>
    <section class="grid" aria-label="Regalos">${days.map(x => card(x, x === today)).join('')}</section>
    </main>
    <dialog aria-label="Calendario de Navidad"><form method="dialog"><button class="close" aria-label="Cerrar">×</button></form><div id="info"></div></dialog>
    <template id="help"><div class="content help"><h2>Cómo jugar</h2>
    <p>Abre una casilla cada día a las <b>${hour}</b> (hora peninsular). Puedes recuperar las anteriores hasta el <b>${endText}</b>.</p>
    <p>Cuenta la actividad desde que se abre cada misión. Tus mensajes cuentan aunque no den XP. Se excluyen los comandos y los mensajes de bots.</p>
    <p>Para el saldo, pulsa «Comprobar saldo». Guardamos el máximo verificado sin descontar monedas.</p>
    <p>Entra con Discord y reclama cada regalo una sola vez. Las monedas se ingresan en tu banco navideño.</p></div></template>
    ${days.map(x => detail(x, model)).join('')}
    </body></html>`
}
