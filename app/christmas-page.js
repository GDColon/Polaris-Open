const { escapeHtml } = require('./page-meta')
const { fmt, current } = require('../classes/ChristmasCalendar')

const gift = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<g id="saco" stroke="#351936" stroke-width="4" stroke-linejoin="round">
<path fill="#f54257" d="M37 33 23 10Q25 2 45 12Q58-3 68 10L88 8 74 34Q118 73 92 94Q75 108 25 97Q-7 81 37 33Z"/>
<path fill="#b51d45" stroke="none" d="M75 41Q99 86 31 96Q130 109 75 41M42 22 51 35H70L75 15 62 29Z"/>
<path d="M35 32Q53 37 75 31L78 40Q54 47 33 40Z" fill="#ffda50"/>
<path d="m55 49 6 12 14 2-10 10 2 14-12-7-13 7 3-14-10-10 14-2Z" fill="#ffdf61" stroke-width="2.5"/>
<path d="M23 67Q25 57 34 51" fill="none" stroke="#ffadb4" stroke-width="6" stroke-linecap="round"/></g>
<g id="arbol" stroke="#102848" stroke-width="3.5" stroke-linejoin="round">
<path d="M45 80h22v22H45Z" fill="#d98148"/>
<path d="m56 11 31 39-12-1 21 24-16-1 22 20H10l23-21-17 2 22-25-13 2Z" fill="#19bd86"/>
<path d="m55 26 15 21-3 6 15 15-12 3 19 16H43Q68 72 55 26" fill="#087768" stroke="none"/>
<path d="M27 48 47 42 57 47 71 42 85 48M18 72 40 65 54 72 70 65 93 71" fill="none" stroke="#d7fbff" stroke-width="5"/>
<path d="M56 2 62 13 75 15 66 24 68 36 56 30 44 36 46 24 37 15 50 13Z" fill="#ffdc51"/>
<circle cx="43" cy="56" r="6" fill="#ff5864"/><circle cx="69" cy="77" r="6" fill="#ffda54"/><circle cx="36" cy="83" r="5" fill="#ffacdd"/></g>
<g id="inocentes" stroke="#34183c" stroke-width="4" stroke-linejoin="round">
<path fill="#cb234f" d="M19 66Q6 21 39 40Q42-3 72 20L65 46Q94 11 103 62L84 54 81 73Z"/>
<path fill="#ff4768" d="M22 62Q20 21 54 40L42 61M43 57Q45 21 69 17Q76 16 81 30L67 28 62 59" stroke="none"/>
<path fill="#f9fcff" d="M25 67Q42 53 83 63L87 77Q53 98 27 82Z"/>
<path fill="#ffdc38" d="m20 58 16-14 11 13 13-21 9 19 16-14 5 18-3 13Q56 62 24 75Z"/>
<circle cx="14" cy="62" r="10" fill="#fff5c3"/><circle cx="83" cy="24" r="10" fill="#fff5c3"/><circle cx="100" cy="61" r="9" fill="#fff5c3"/>
<path d="M36 80Q43 73 49 79M64 78Q70 72 77 78" fill="none" stroke-linecap="round"/>
<path fill="#fb4b72" d="M43 85Q58 91 71 83Q58 110 43 85Z" stroke-width="3"/></g>
<g id="reloj" stroke="#241845" stroke-width="4" stroke-linejoin="round">
<path fill="#ffd658" d="M29 34Q17 5 42 14L52 7 66 10 76 18 70 36Z"/>
<circle cx="56" cy="61" r="41" fill="#ffb02e"/><circle cx="56" cy="58" r="39" fill="#ffdf64"/><circle cx="56" cy="58" r="31" fill="#ebfaff"/>
<path d="M56 36V58L42 42M56 82v3M32 58h-2M80 58h2" stroke-linecap="round" fill="none" stroke-width="5"/>
<circle cx="56" cy="58" r="6" fill="#ff4f59" stroke-width="3"/>
<path d="M89 4 94 13 104 16 95 21 90 31 85 21 76 17 85 13Z" fill="#fff5a9" stroke-width="2"/></g>
<g id="estrella" stroke="#361858" stroke-width="4" stroke-linejoin="round">
<path fill="#ff9b32" d="m56 9 17 28 33 6-24 25 5 34-31-16-33 16 6-34L6 43l34-6Z"/>
<path fill="#ffdf4f" d="m56 4 17 28 33 6-24 25 5 32-31-16-33 16 6-32L6 38l34-6Z"/>
<path d="m56 16 10 24 23 3-24 5-7 20-7-20-24-5 20-3Z" fill="#fff7a4" stroke="none"/>
<path d="m14 4 3 9 8 3-8 3-3 8-3-8-8-3 8-3Z" fill="#fff" stroke-width="1"/></g>
<g id="corona" stroke="#311842" stroke-width="4" stroke-linejoin="round">
<path fill="#e24a67" d="M18 76Q-1 30 36 36L56 20 80 37Q116 30 94 77Z"/>
<path d="M21 87 9 34 36 54 56 15 77 54 103 34 92 87Z" fill="#ffd74c"/>
<path d="m22 74-6-27 21 19 18-23 23 20 17-17-6 28Z" fill="#f19222" stroke="none"/>
<path d="M20 77Q55 70 92 77L91 92Q56 86 21 93Z" fill="#ffe478"/>
<circle cx="10" cy="33" r="7" fill="#ffde59"/><circle cx="102" cy="33" r="7" fill="#ffde59"/><circle cx="56" cy="13" r="8" fill="#ffe674"/>
<path d="m56 42 12 16-12 14-12-14Z" fill="#5edffe" stroke-width="3"/></g></defs></svg>`

const { guild, path } = require('../classes/ChristmasCalendar')
const png = new Set(["azul", "rojo", "verde", "rosa", "oro"])
function box(day) {
    return png.has(day.art)
        ? `<img class="gift" src="/assets/navidad/${day.art}.png" alt="">`
        : `<svg class="gift" aria-hidden="true" viewBox="0 0 112 108"><use href="#${day.art}"/></svg>`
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
    return `<button type="button" class="tile ${d.golden ? 'gold' : ''} ${d.status} ${active ? 'today' : ''}" data-day="${d.id}"
        aria-label="${d.date}, ${label}" ${active ? 'aria-current="date"' : ''}>
        <span class="date">${d.date}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[d.status] || '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>'}</svg></span>
        ${box(d)}${bottom}</button>`
}
function reward(d) {
    const special = d.special && d.special.remaining !== 0 ? d.special : null
    const { coins, roles, stickerName } = special?.prize || d.prize
    const download = d.status === 'claimed'
    const compensation = roles.length && roles.every(r => r.value === roles[0].value)
        ? `+${fmt(roles[0].value)} por cada rol que ya tengas${roles.some(r => r.key === 'elfo') ? ' o superes' : ''}.`
        : roles.map(r => `${escapeHtml(r.name)} · +${fmt(r.value)} si ya lo tienes${r.key === 'elfo' ? ' o lo superas' : ''}.`).join(' ')
    const fallback = [d.prize.coins && fmt(d.prize.coins) + ' monedas', ...d.prize.roles.map(r => r.name),
        d.prize.stickerName && 'Sticker «' + d.prize.stickerName + '»'].filter(Boolean).join(' · ')
    const roleList = roles.map(r => r.replaced
        ? `<small>${escapeHtml(r.name)} · ${fmt(r.value)} incluidas en el total</small>`
        : `<span>${r.key === 'elfo' ? '🧝' : '❄️'} ${escapeHtml(r.name)}</span>`).join('')
    return `<section class="prize"><h3>${special ? 'Primeros ' + special.limit + ' canjes' : 'Recompensa'}</h3>
        <div class="items">${coins ? `<span><img src="/assets/navidad/moneda.png" alt=""> ${fmt(coins)} monedas</span>` : ''}
        ${roleList}${stickerName ? `<span>🎨 Sticker «${escapeHtml(stickerName)}»</span>` : ''}</div>
        ${special ? `<p>${special.remaining != null ? 'Quedan ' + special.remaining + ' de ' + special.limit + '. ' : ''}Después, ${escapeHtml(fallback)}.</p>` : ''}
        ${compensation && !download ? `<p>${compensation}</p>` : ''}
        ${stickerName && download ? `<a class="cta" download href="${path}/sticker/${d.id}">Descargar sticker PNG</a>` : ''}</section>`
}
function mission(d) {
    return d.tasks.map(t => {
        const label = escapeHtml(t.label)
        const link = t.channel ? `<a class="channel" href="https://discord.com/channels/${guild}/${t.channel}" target="_blank" rel="noopener">${label} ↗</a>` : label
        return `<div class="task">${link}${bar(t)}</div>`
    }).join('<div class="or">o bien</div>')
}
const login = '<a class="cta" href="/discord?next=' + encodeURIComponent(path) + '">Entrar con Discord</a>'
function action(d, model) {
    if (!model.enabled) return 'Calendario en preparación'
    if (!['active', 'ready'].includes(d.status)) return statuses[d.status]
    if (!model.signedIn) return login
    const ready = d.status === 'ready'
    const balance = d.tasks.some(t => t.type === 'saldo')
    return `<button class="cta ${ready ? 'collect' : ''}" data-id="${d.id}" data-mode="${ready ? 'reclamar' : balance ? 'saldo' : 'actualizar'}">
        ${ready ? 'Reclamar regalo' : balance ? 'Comprobar saldo' : 'Actualizar progreso'}</button>`
}
function detail(d, model) {
    const locked = d.status === 'locked'
    return `<template id="day-${d.id}">
        <div class="cap ${d.golden ? 'gold' : ''}">${box(d)}</div>
        <div class="content">${locked ? `<h2>${d.date}</h2><p>Se abre a las ${model.hour} (hora peninsular).</p>` : `
        <h2>${escapeHtml(d.title)} <small>${d.date}</small></h2>
        <section><h3>${d.tasks.length === 2 ? 'Elige una misión' : 'Tu misión'}</h3>${mission(d)}</section>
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
    <link rel="icon" href="/assets/server-icon-128.webp"><link rel="stylesheet" href="/css/navidad.css?v=2412">
    <script defer src="/assets/navidad/calendario.js?v=2412"></script></head>
    <body data-now="${now}">${gift}
    <header><div class="wrap"><a class="brand" href="https://tscommunity.es/"><img width="38" height="38" src="/assets/server-icon-128.webp" alt="">
    <span>TS Community <em>Brawl</em></span></a><button id="rules">Cómo jugar <b>?</b></button></div></header>
    <main class="wrap">
    <section class="title"><span>24 DIC &nbsp; ✦ &nbsp; 6 ENE</span><h1>CALENDARIO DE <em>NAVIDAD</em></h1></section>
    <div class="summary">${signedIn ? `<strong>${count}/${days.length} regalos</strong>` : login}
    ${timer ? `<span>${!today ? 'Abre en' : timer === end ? 'Cierra en' : 'Siguiente en'} <time data-to="${timer}"></time></span>` : '<span>Evento finalizado</span>'}</div>
    <section class="grid" aria-label="Regalos">${days.map(x => card(x, x === today)).join('')}</section>
    </main>
    <dialog aria-label="Calendario de Navidad"><form method="dialog"><button class="close" aria-label="Cerrar">×</button></form><div id="info"></div></dialog>
    <template id="help"><div class="content help"><h2>Cómo jugar</h2>
    <p>Abre una casilla cada día a las <b>${hour}</b> (hora peninsular). Puedes recuperar las anteriores hasta el <b>${endText}</b>.</p>
    <p>Cuenta la actividad desde que se abre cada misión. Usa canales que den XP y respeta el tiempo entre mensajes. Los comandos no cuentan.</p>
    <p>Para el saldo, pulsa «Comprobar saldo». Guardamos el máximo verificado sin descontar monedas.</p>
    <p>Reclama una vez por casilla aquí o en Discord. Las monedas van al banco navideño y los stickers se descargan desde su casilla.</p></div></template>
    ${days.map(x => detail(x, model)).join('')}
    </body></html>`
}
