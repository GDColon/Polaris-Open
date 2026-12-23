const { escapeHtml } = require('./page-meta')
const { fmt, current } = require('../classes/ChristmasCalendar')

const gift = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<g id="present" stroke="#131746" stroke-width="3" stroke-linejoin="round">
<path fill="var(--bow)" d="M56 35C15 34 18 2 35 6Q49 8 56 26Q71-4 86 8Q104 28 56 35Z"/>
<path fill="var(--shade)" stroke="none" d="M48 27Q32 26 33 16Q38 11 48 27M65 26Q75 11 81 15Q84 22 65 26"/>
<path fill="var(--box)" d="M13 46 99 43 98 88 64 102 14 92Z"/>
<path fill="#240e63" stroke="none" opacity=".34" d="M63 51 98 45 97 87 64 100Z"/>
<path fill="var(--bow)" stroke="none" d="M32 52 46 54 46 97 32 94ZM74 56 85 51 85 92 74 97Z"/>
<path fill="#291247" stroke="none" opacity=".25" d="M15 49H97V62L63 74 15 65Z"/>
<path fill="var(--box)" d="M7 36 51 24 105 33 105 52 63 67 7 56Z"/>
<path fill="#fff" opacity=".3" stroke="none" d="M10 36 51 26 102 33 63 46Z"/>
<path fill="#16096c" opacity=".31" stroke="none" d="M63 46 104 33 104 51 63 65Z"/>
<path fill="var(--bow)" stroke="none" d="M27 41 66 28 80 30 43 43V62L27 59ZM25 32 41 28 90 38V56L76 61V42Z"/>
<path fill="none" stroke="#fff" opacity=".55" d="M10 38 63 48 101 35"/>
<path fill="#fff" stroke="none" d="m22 68 2 6 5 2-5 1-2 6-1-6-5-1 5-2Z"/>
</g>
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
function box(day) {
    if (day.art === 'moneda') return '<img class="gift treasure" src="/assets/navidad/moneda.png" alt="">'
    const color = ['red', 'gold', 'aqua', 'lilac', 'blue'][day.id % 5]
    const art = day.art === 'regalo' ? 'present' : day.art
    return `<svg class="gift ${color}" aria-hidden="true" viewBox="0 0 112 108"><use href="#${art}"/></svg>`
}
const coin = '<img class="coin" src="/assets/navidad/moneda.png" alt="">'
const statuses = { locked: 'Próximamente', expired: 'Finalizado', claimed: 'Reclamado', active: 'En curso', ready: '¡Reclamar!', drop: 'Drop inicial', pending: 'En revisión' }
const icons = {
    locked: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    claimed: '<path d="m4 12 5 5L20 6"/>',
    ready: '<path d="M12 2v12m0 4v3"/>',
    expired: '<path d="M5 5l14 14M19 5 5 19"/>',
}
function card(d, active) {
    const label = statuses[d.status]
    const date = d.date.toUpperCase()
    const badge = d.status === 'locked' ? d.art === 'regalo' ? 'Día ' + d.id : escapeHtml(d.title) : label
    return `<button type="button" class="tile ${d.art} ${d.status} ${active ? 'today' : ''}" data-day="${d.id}"
        aria-label="${date}, ${label}, ${fmt(d.coins)} monedas${d.link ? ' y dos roles' : ''}">
        <span class="date">${date}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true">${icons[d.status] || '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>'}</svg></span>
        ${box(d)}
        <span class="amount">${coin}${fmt(d.coins)}</span>
        <span class="tag">${badge}</span>
    </button>`
}

function reward(d) {
    return `<strong>${coin}${fmt(d.coins)} ${d.status === 'claimed' ? 'en tu banco' : 'monedas'}</strong>
        ${d.link ? `<p>+ Elfo Navideño y Distintivo Invernal</p><p>Drop para las primeras ${d.limit} personas · 24 h</p>` : ''}`
}

function mission(d, signedIn) {
    return d.tasks.map(t => {
        const label = escapeHtml(t.label)
        const link = t.channel ? `<a class="channel" href="https://discord.com/channels/${guild}/${t.channel}" target="_blank" rel="noopener">${label} ↗</a>` : label
        const hasCounter = signedIn && d.status !== 'locked'
        return `<div class="task"><span>${link}</span>${hasCounter ? `<b>${fmt(t.value)}/${fmt(t.goal)}</b>` : ''}</div>
            ${hasCounter ? `<progress value="${t.value}" max="${t.goal}" aria-label="${label}"></progress>` : ''}`
    }).join('<div class="or">o bien</div>')
}

function action(d, model) {
    if (!model.enabled) return 'Calendario en preparación'
    if (d.status === 'drop') return `<a class="cta" href="${escapeHtml(d.link)}">Ver drop</a>`
    if (d.status === 'locked') return 'Se abre el ' + d.date + ' a las ' + model.hour
    if (!['active', 'ready'].includes(d.status)) return statuses[d.status]
    if (!model.signedIn) return `<a class="cta" href="/discord?next=${encodeURIComponent(path)}">Entrar con Discord</a>`
    const ready = d.status === 'ready'
    const balance = d.tasks.some(t => t.type === 'saldo')
    return `<button class="cta" data-id="${d.id}" data-mode="${ready ? 'reclamar' : balance ? 'saldo' : 'actualizar'}">
        ${ready ? 'Reclamar regalo' : balance ? 'Comprobar saldo' : 'Actualizar progreso'}</button>`
}

module.exports = function page(model) {
    const { days, signedIn, now, hour, end } = model
    const today = current(model, now)
    const d = today || (now < days[0].open ? days[0] : days.at(-1))
    const count = days.filter(x => x.status === 'claimed').length
    const timer = days.find(x => x.open > now)?.open || (now < end ? end : null)
    const endText = new Date(end).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
    return `<!doctype html><html lang="es"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#091335">
    <meta name="csrf-token" content="${escapeHtml(model.csrf)}">
    <title>Calendario de Navidad · TS Community Brawl</title>
    <link rel="icon" href="/assets/server-icon-128.webp"><link rel="stylesheet" href="/css/navidad.css">
    <script defer src="/assets/navidad/calendario.js"></script></head>
    <body data-now="${now}">${gift}
    <header><div class="wrap"><div class="brand"><img width="34" height="34" src="/assets/server-icon-128.webp" alt="">TS Community Brawl</div>
    <button class="help" id="rules">Cómo jugar <b>?</b></button></div></header>
    <main class="wrap">
    <section class="title"><span>24 DIC &nbsp; ✦ &nbsp; 6 ENE</span><h1>CALENDARIO DE <em>NAVIDAD</em></h1>
    <p>Un drop de apertura y 13 misiones con premio.</p></section>
    <section class="focus">
        <div class="picture">${box(d)}</div>
        <div class="details"><div class="kicker">${d.date} &nbsp; • &nbsp; ${escapeHtml(d.title)}</div>
            ${reward(d)}${mission(d, signedIn)}
        </div>
        <div class="actions"><div id="action">${action(d, model)}</div>
        ${timer ? `<small>${now < d.open ? 'Abre en' : timer === end ? 'Termina en' : 'Siguiente en'} <time data-to="${timer}"></time></small>` : '<small>Evento finalizado</small>'}
        <div class="notice" role="status"></div></div>
    </section>
    <div class="heading"><h2>Misiones y regalos</h2>${signedIn ? `<span>${count} / 13 reclamados</span>` : ''}</div>
    <p class="hint">Toca una casilla para ver la misión. Puedes recuperar las anteriores hasta el ${endText}.</p>
    <section class="grid" aria-label="Regalos">${days.map(x => card(x, x === today)).join('')}</section>
    <footer>Nuevo regalo cada día a las ${hour} · Hora peninsular española</footer></main>
    <dialog aria-label="Detalles"><form method="dialog"><button class="close" aria-label="Cerrar">×</button></form><div id="info"></div></dialog>
    <template id="help"><h2>Cómo jugar</h2>
    <p>El 24 se reparte un drop de ${days[0].limit} plazas durante 24 horas. Es independiente del progreso de las 13 misiones.</p>
    <p>Cada día desde el 25 a las ${hour} se abre una misión para todos. Cuenta la actividad desde su apertura hasta el ${endText}, hora peninsular. Puedes avanzar en varias a la vez.</p>
    <p>Usa canales que den XP y respeta el tiempo entre mensajes. Los comandos no cuentan. En las reacciones elige publicaciones distintas de otras personas.</p>
    <p>Pulsa «Comprobar saldo» cuando alcances el importe. Se guarda el máximo observado desde la apertura de la misión. No se descuentan monedas.</p>
    <p>Reclama una vez por casilla aquí o en «Ver mi misión» de Discord. El premio se ingresa en el banco navideño.</p></template>
    ${days.map(x => `<template id="day-${x.id}">${box(x)}<h2>${escapeHtml(x.title)} · ${x.date}</h2>
    ${reward(x)}${mission(x, signedIn)}
    <div class="dialog-action">${action(x, model)}</div><div class="notice" role="status"></div>
    ${!x.link ? `<p>Hasta el ${endText}</p>` : ''}</template>`).join('')}
    </body></html>`
}
