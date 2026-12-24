// this code is real messy forgive me

const express = require('express')
const { csrfGuard, sessionId } = require('./classes/BrowserSession')
const Christmas = require('./classes/ChristmasCalendar')
const compression = require('compression')
const timeout = require('connect-timeout')
const cors = require('cors')

const path = require('path')
const fs = require('fs')
const mongoose = require("mongoose")
const Discord = require('discord.js')
const { REST } = require("@discordjs/rest")

const Tools = require('./classes/Tools.js')
const Model = require("./classes/DatabaseModel.js");
const LevelUpEmbed = require('./classes/LevelUpEmbed.js')
const LevelUpMessage = require("./classes/LevelUpMessage.js")
const { unlockWebEasterEgg, resolveServerId, getWebEasterMeta, DEFAULT_EASTEREGG_GUILD_ID } = require("./classes/WebEasterEgg.js")
const Drops = require("./classes/Drops.js")
const { createDropRateLimiter } = require("./app/celebration-page.js")
// Tope anti-fuerza-bruta en páginas de drops (ver createDropRateLimiter).
const dropRateLimit = createDropRateLimiter()
const { webRecords } = require("./classes/PublicRecords")
const auth = require('./config.json')
const curvePresets = require('./json/curve_presets.json')
const schemaData = require("./database_schema.js")

module.exports = (client) => {

const app = express();
const tools = Tools.global

app.disable('x-powered-by')
app.use(compression()) // gzip/brotli para HTML, CSS, JS y JSON (nginx no comprime lo que viene del proxy)
app.use(express.json({ limit: '20mb' }));  // keeping the limit pretty high for json imports, some servers are like 10+ megabytes
app.use(timeout('20s'));
app.set('json spaces', 2)
require('./classes/DropStaff').register(app,client)
app.use(csrfGuard)

require('express-async-errors') // why is this NEEDED (actually malding)

const siteURL = tools.WEBSITE

// discord endpoints
const discordAPI = "https://discord.com/api/v9/"
const discord_auth = discordAPI + `oauth2/authorize?client_id=${process.env.DISCORD_ID}&redirect_uri=${encodeURIComponent(siteURL)}%2Fauth&response_type=code&scope=identify%20guilds`

// use this for discord requests
const rest = new REST({ version: '9' }).setToken(process.env.DISCORD_TOKEN);

// discord perms
// kept as BigInt on purpose - guild.permissions can exceed Number.MAX_SAFE_INTEGER for users with lots of perms,
// and converting to Number silently rounds it, corrupting the exact bits we're checking (like Administrator)
const manage_roles = Discord.PermissionFlagsBits.ManageRoles
const manage_messages = Discord.PermissionFlagsBits.ManageMessages
const manage_server = Discord.PermissionFlagsBits.ManageGuild
const server_admin = Discord.PermissionFlagsBits.Administrator

function hasPerm(permissions, bit) {
    return (BigInt(permissions || 0) & bit) !== 0n
}

// database
let schema = new mongoose.Schema({
    _id: String,
    access_token: String,
    refresh_token: String,
    expires: Number
}, { collection: "auth" })
let authDB = new Model("auth", schema)

// ---------- Páginas y archivos estáticos ----------
// Cada página se sirve con sus CSS/JS/imágenes versionados por contenido
// (?v=<mtime+tamaño>): el navegador los guarda un año y solo vuelve a
// pedirlos cuando el archivo cambia, sin tener que subir ?v= a mano.
const STATIC_DIRS = { css: "/app/css", assets: "/app/assets", js: "/app/js" }
const assetVersions = new Map() // ruta -> { v, checked }
function assetVersion(urlPath) {
    let cached = assetVersions.get(urlPath)
    if (cached && Date.now() - cached.checked < 5000) return cached.v
    let file = urlPath == "/polaris.js"
        ? path.join(__dirname, "app/js/extras.js")
        : path.join(__dirname, STATIC_DIRS[urlPath.split("/")[1]], urlPath.split("/").slice(2).join("/"))
    let v = "0"
    try { let st = fs.statSync(file); v = (Math.round(st.mtimeMs) + st.size).toString(36) } catch (e) {}
    assetVersions.set(urlPath, { v, checked: Date.now() })
    return v
}

const FONT_PRELOADS = ["inter-latin-wght-normal", "lilita-one-latin-400-normal"]
    .map(f => `<link rel="preload" href="/assets/fonts/${f}.woff2" as="font" type="font/woff2" crossorigin>`).join("\n    ")
const pageCache = new Map() // nombre -> { html, mtime, at }
const { withPageMeta, registerSearchRoutes } = require('./app/page-meta')
function renderPage(name) {
    let file = path.join(__dirname, `app/html/${name}.html`)
    let mtime = fs.statSync(file).mtimeMs
    let cached = pageCache.get(name)
    if (cached && cached.mtime == mtime && Date.now() - cached.at < 5000) return cached.html
    let html = fs.readFileSync(file, "utf8")
        .replace(/\b(href|src)="(\/(?:css|assets|js)\/[^"?#]+|\/polaris\.js)(?:\?[^"#]*)?"/g, (m, attr, url) => `${attr}="${url}?v=${assetVersion(url)}"`)
        .replace(/(<meta name="viewport"[^>]*>)/, `$1\n    ${FONT_PRELOADS}`)
    pageCache.set(name, { html, mtime, at: Date.now() })
    return html
}

function sendPage(res, name, route) {
    res.set("Cache-Control", "no-cache") // el HTML se revalida siempre (ETag); lo pesado va versionado
    const html = renderPage(name)
    return res.type("html").send(route ? withPageMeta(html, route) : html)
}

function sendRedirect(res, name) {
    return res.redirect(name)
}

function canManageServer(guild) {
    if (!guild) return false
    return guild.owner || hasPerm(guild.permissions, server_admin)
}

// Antes se preguntaba a Discord en cada carga de la portada (300-600 ms); el dato casi nunca cambia.
let botPublicCache = { value: undefined, at: 0 }
async function botIsPublic() {
    if (botPublicCache.value !== undefined && Date.now() - botPublicCache.at < 10 * 60 * 1000) return botPublicCache.value
    try {
        botPublicCache = { value: (await client.application.fetch()).botPublic, at: Date.now() }
    } catch (e) {
        if (botPublicCache.value === undefined) throw e
    }
    return botPublicCache.value
}

function notFalse(val) {
    return val && val != "false" && val != "0"
} 

function clearDeletedData(settings, roles, channels) {
    if (roles) {
        settings.rewards = settings.rewards.filter(x => roles.some(r => r.id == x.id))
        settings.multipliers.roles = settings.multipliers.roles.filter(x => roles.some(r => r.id == x.id))
    }

    if (channels) {
        settings.multipliers.channels = settings.multipliers.channels.filter(x => channels.some(c => c.id == x.id))
        if (settings.levelUp.channel.length > 10 && !channels.some(c => c.id == settings.levelUp.channel)) settings.levelUp.channel = "current"
    }

    return settings
}

// Con ?v= (o fuentes, que nunca cambian) el archivo es inmutable; sin versión, un día.
const staticOptions = {
    setHeaders(res, file) {
        const versioned = "v" in (res.req.query || {}) || file.includes(`${path.sep}fonts${path.sep}`) || file.includes(`${path.sep}vendor${path.sep}`)
        res.set("Cache-Control", versioned ? "public, max-age=31536000, immutable" : "public, max-age=86400")
    }
}
app.use("/css", express.static(__dirname + '/app/css', staticOptions));
app.use("/assets", express.static(__dirname + '/app/assets', staticOptions));
app.use("/js/secret-egg.js", express.static(__dirname + "/app/js/secret-egg.js", staticOptions));
app.use("/js/vendor", express.static(__dirname + '/app/js/vendor', staticOptions));
app.use("/polaris.js", express.static(__dirname + '/app/js/extras.js', staticOptions));

app.use(function(req, res, next) {
    res.apiError = function(message, code) {
        let error = { apiError: true, message }
        if (code) error.code = code
        return res.status(400).send(error)
    }
    next()
})

// Subdominio dedicado a drops (config.json -> dropsHostname, p. ej.
// drops.tscommunity.es): ahí solo viven las páginas de drops, /discord y
// /auth; lo demás redirige a la web principal. Requiere apuntar el
// subdominio al mismo puerto en nginx (ver drops.tscommunity.es.nginx).
app.use(function(req, res, next) {
    const dropsHost = Drops.dropsHostname()
    if (req.hostname === dropsHost || /^\/(api|internal|auth|discord|logout|ajustes|drop|easteregg)(\/|$)/i.test(req.path) || /^\/\d{10,30}\/[A-Z0-9]{6,12}\/?$/i.test(req.path)) {
        res.set('X-Robots-Tag','noindex, nofollow')
    }
    if (!dropsHost || req.hostname !== dropsHost) return next()
    if (['/navidad', '/calendario-navidad', '/misiones-de-navidad', Christmas.path].includes(req.path) || req.path.startsWith(Christmas.path + '/')) return next()
    if (/^\/(drop|discord|auth)(\/|$)/.test(req.path)) return next()
    // Ruta corta de drops: /<servidor>/<CODIGO>.
    if (/^\/\d{10,30}\/[A-Z0-9]{6,12}\/?$/i.test(req.path)) return next()
    // Ruta corta sin servidor: /<CODIGO> (enlace directo de /drops del
    // servidor principal; hasta ahora caía al 404 y se redirigía a niveles).
    if (/^\/[A-Z0-9]{6,12}\/?$/i.test(req.path)) return next()
    return res.redirect(`${siteURL}${req.originalUrl}`)
})

registerSearchRoutes(app)
require('./routes/christmas')(app, client, getDiscordInfo, { logout: endSession })
// Ya no hay selector de servidores: /servers lleva directo a la clasificación
app.get("/servers", (req, res) => res.redirect(301,"/clasificacion"))
// La web ya es solo de TS Community Brawl: las rutas no llevan el ID del servidor y van en español.
const LB_PAGES = ["clasificacion", "rango", "recompensas", "niveles", "records"]
app.get(LB_PAGES.map(p => "/" + p), (req, res) => sendPage(res, "leaderboard", req.path.toLowerCase().replace(/\/$/, "")))
app.get("/ajustes", (req, res) => sendPage(res, "config", "/ajustes"))
// Rutas antiguas (en inglés y/o con ID del servidor): redirección permanente a la nueva
const OLD_ROUTES = { leaderboard: "clasificacion", top: "clasificacion", rank: "rango", roles: "recompensas", levels: "niveles", records: "records", settings: "ajustes" }
const OLD_ROUTE_PATHS = Object.keys(OLD_ROUTES).flatMap(p => [`/${p}`, `/${p}/:id(\\d{10,30})`])
    .concat(LB_PAGES.concat("ajustes").map(p => `/${p}/:id(\\d{10,30})`))
app.get(OLD_ROUTE_PATHS, (req, res) => {
    const first = req.path.split("/")[1]
    const qs = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : ""
    res.redirect(301, "/" + (OLD_ROUTES[first] || first) + qs)
})
// Las APIs también se pueden llamar sin ID; se rellena el del servidor principal
app.use((req, res, next) => {
    if (/^\/api\/(leaderboard|settings|xp)\/?$/.test(req.path)) req.url = req.url.replace(/^(\/api\/[a-z]+)\/?/, `$1/${DEFAULT_EASTEREGG_GUILD_ID}`)
    next()
})
// Portada: el top 5 va ya dentro del HTML, así no se ve el esqueleto vacío al cargar.
// Se pide a la propia API como visitante anónimo (sin cookie: no espera a Discord) y se
// guarda un minuto; si aún no hay datos, la página lo carga por su cuenta como antes.
let homeTop = { json: null, at: 0, pending: null }
function refreshHomeTop() {
    if (homeTop.pending) return homeTop.pending
    homeTop.pending = fetch(`http://127.0.0.1:${auth.serverPort}/api/leaderboard?page=1&pageSize=5`, { signal: AbortSignal.timeout(8000) })
        .then(r => r.ok ? r.json() : null)
        .then(d => {
            if (d && d.guild && Array.isArray(d.leaderboard)) homeTop = { json: JSON.stringify({
                guild: { members: d.guild.members, totalMessages: d.guild.totalMessages },
                leaderboard: d.leaderboard.slice(0, 5).map(u => ({ xp: u.xp, avatar: u.avatar, nickname: u.nickname, displayName: u.displayName, username: u.username }))
            }).replace(/</g, "\\u003c"), at: Date.now(), pending: null }
        })
        .catch(() => {})
        .finally(() => {
            homeTop.pending = null
            if (!homeTop.json) setTimeout(refreshHomeTop, 10000) // al arrancar los datos aún no están: reintenta
        })
    return homeTop.pending
}
app.get("/", (req, res) => {
    if (Date.now() - homeTop.at > 60 * 1000) refreshHomeTop()
    res.set("Cache-Control", "no-cache")
    let html = withPageMeta(renderPage("home"), "/")
    if (homeTop.json) html = html.replace("</head>", `<script>window.__HOME_TOP__=${homeTop.json}</script>\n</head>`)
    return res.type("html").send(html)
})



app.get("/easteregg", async function(req, res) {
    res.set("Cache-Control", "no-store")
    const { renderCelebrationPage, escapeHtml } = require("./app/celebration-page.js")
    const [user, guilds] = await getDiscordInfo(req, false, true)
    const guildId = resolveServerId({ guildId: req.query.guild || req.query.server || req.query.guildId, guilds, defaultGuildId: DEFAULT_EASTEREGG_GUILD_ID })

    const meta = getWebEasterMeta()
    // El módulo ya escapa el título: aquí va el valor crudo.
    const eggNameRaw = meta?.tier?.name || meta?.record?.label || "Al otro lado"
    const eggName = escapeHtml(eggNameRaw)
    const eggDesc = escapeHtml(meta?.tier?.desc || "Encuentra el secreto escondido en la web.")
    const eggXp = Number(meta?.tier?.xp ?? 20000)
    const xpStr = `+${eggXp.toLocaleString("es-ES")} XP`
    // Textos cortos: el título lleva el nombre del reto y el párrafo no lo
    // repite. Tras reclamar, dos CTA: rango (primario) y records (secundario).
    const rewardDetail = (note) => `<div class="detail"><span>Recompensa</span><strong><img src="/assets/icons/xp.png" alt="XP">${escapeHtml(xpStr)}</strong><small>${note}</small></div>`
    const serverButtons = id => `<a class="btn-primary" href="/rango">Ver mi rango</a>`
        + `<a class="secondary" href="/records">Ver mis records</a>`

    if (!user) {
        // Sin sesión: celebra el hallazgo, pero el CTA es iniciar sesión.
        const anonGuild = escapeHtml((guildId && client.guilds.cache.get(guildId)?.name) || guildId || "el servidor")
        return res.send(renderCelebrationPage({
            title: "¡Easter egg encontrado!",
            message: `Has descubierto el logro oculto <strong>${eggName}</strong> en ${anonGuild}. <strong>Inicia sesión con Discord</strong> para reclamarlo.`,
            badge: "egg",
            kicker: "Logro oculto",
            status: "login",
            celebration: true,
            detailsHtml: rewardDetail(`${eggDesc}. Se suma a tu XP en el servidor.`),
            actionsHtml: `<a class="btn-primary" href="/discord?next=${encodeURIComponent(req.originalUrl)}">Iniciar sesión para reclamar</a>`,
        }))
    }

    if (!guildId) {
        return res.status(400).send(renderCelebrationPage({
            title: "Easter egg",
            message: "No pude detectar el servidor. Abre el secreto desde la web o añade <strong>?guild=TU_ID</strong> al enlace.",
            kicker: "Sin servidor",
            badge: "egg",
            status: "warning",
            celebration: false,
            actionsHtml: `<a class="btn-primary" href="/">Volver al inicio</a>`,
        }))
    }

    const avatarUrl = user.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${String(user.avatar).startsWith("a_") ? "gif" : "png"}?size=128` : ""
    const result = await unlockWebEasterEgg({
        client,
        guildId,
        userId: user.id,
        guild: client.guilds.cache.get(guildId) || null,
        guilds,
        avatarUrl,
    })
    const name = escapeHtml(client.guilds.cache.get(guildId)?.name || (Array.isArray(guilds) ? guilds.find(g => String(g.id) === String(guildId))?.name : null) || guildId)
    const progress = result.result
        ? `${result.result.totalCompleted ?? result.result.done ?? 1}/${result.result.totalVisible ?? result.result.total ?? 1} Records`
        : null
    const progressDetail = progress ? `<div class="detail"><span>Tu progreso</span><strong><img src="/assets/icons/records.png" alt="Records">${escapeHtml(progress)}</strong><small>Consulta /records para ver tus logros.</small></div>` : ""

    if (result.unlocked) {
        return res.send(renderCelebrationPage({
            title: eggNameRaw,
            message: `Logro oculto <strong>conseguido</strong> en ${name}: la recompensa ya está sumada a tu <strong>XP en el servidor</strong>.`,
            badge: "egg",
            kicker: "Desbloqueado",
            status: "easter",
            celebration: true,
            detailsHtml: rewardDetail(eggDesc) + progressDetail,
            actionsHtml: serverButtons(guildId),
        }))
    }

    return res.send(renderCelebrationPage({
        title: eggNameRaw,
        message: `Ya has <strong>reclamado</strong> este secreto en ${name}: la recompensa no se repite, pero puedes volver a celebrarlo cuando quieras.`,
        badge: "egg",
        kicker: "Ya lo tienes",
        status: "claimed",
        celebration: "soft",
        detailsHtml: rewardDetail(`${eggDesc}. Ya la recibiste la primera vez.`) + progressDetail,
        actionsHtml: serverButtons(guildId),
    }))
})


// Drops de XP: el staff crea un reparto (/drop) y este enlace lo reclama.
// Abrir el enlace con sesión iniciada reclama directamente (una vez por
// persona, hasta agotar usos o que caduque).
async function handleDropClaim(req, res) {
    res.set("Cache-Control", "no-store")
    const { renderCelebrationPage: renderCelebration, escapeHtml: escapeDropHtml } = require("./app/celebration-page.js")
    const Drops = require("./classes/Drops.js")

    const guildId = String(req.params.guild || "")
    const code = String(req.params.code || "").toUpperCase()
    const validPath = /^\d{10,30}$/.test(guildId) && /^[A-Z0-9]{6,12}$/.test(code)

    if (validPath && req.query.view === 'staff' && guildId === Drops.MAIN_GUILD_ID) {
        return res.redirect(302, Drops.managementUrl(guildId, code))
    }

    const timings = []
    const timed = async (name, operation) => {
        const start = performance.now()
        try { return await operation() }
        finally { timings.push(name + ';dur=' + (performance.now() - start).toFixed(1)); res.set('Server-Timing', timings.join(', ')) }
    }
    const [user, doc] = await Promise.all([
        validPath ? timed("identity", () => getDiscordInfo(req, true)) : null,
        validPath ? timed("drop_read", () => client.db.fetch(guildId, [`drops.${code}`]).exec().catch(() => null)) : null,
    ])
    const drop = (doc?.drops || {})[code] || null
    const staffView = req.query.view === 'staff'
    const canonicalDropPath = `/drop/${encodeURIComponent(guildId)}/${encodeURIComponent(code)}`
    const renderCelebrationPage = options => renderCelebration({
        ...options,
        meta: {
            title: staffView ? 'Drops' : drop?.name || options.title,
            description: staffView ? 'Consulta los repartos y sus reclamaciones.' : 'Consulta los premios y el estado de este reparto de TS Community Brawl.',
            url: new URL(validPath ? canonicalDropPath : '/', siteURL).href,
        },
    })
    const guildName = escapeDropHtml(client.guilds.cache.get(guildId)?.name || guildId || "el servidor")

    // Fechas siempre en hora de Madrid (el VPS suele estar en UTC).
    const fmtDate = ts => new Date(Number(ts)).toLocaleString("es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })

    // Premio resumido en una frase (para mensajes de estado).
    const dropPrize = d => {
        if (d.kind === "bundle") {
            const p = d.prizes || {}
            const parts = []
            if (Number(p.xp) > 0) parts.push(`${Number(p.xp).toLocaleString("es-ES")} XP`)
            if (Number(p.coins) > 0) parts.push(`${Number(p.coins).toLocaleString("es-ES")} monedas`)
            for (const r of (Array.isArray(p.roles) ? p.roles : [])) parts.push(`rol ${escapeDropHtml(r.name || "del evento")}`)
            for (const it of (Array.isArray(p.items) ? p.items : [])) parts.push(`${Number(it.qty).toLocaleString("es-ES")}x ${escapeDropHtml(it.name || "objeto")}`)
            return parts.join(" + ") || "un pack vacío"
        }
        if (d.kind === "role") return `rol ${escapeDropHtml(d.roleName || "del evento")}`
        if (d.kind === "item") return `${Number(d.amount).toLocaleString("es-ES")}x ${escapeDropHtml(d.itemName || "objeto")}`
        return `+${Number(d.amount).toLocaleString("es-ES")} ${Drops.kindName(d.kind)}`
    }

    // Apartado 1: lista de recompensas personalizada, una fila por premio.
    // Las monedas se ingresan en el BANCO de UnbelievaBoat (ver addBoatCoins en classes/Drops.js).
    const XP_NOTE = "se suma a tu XP en el servidor"
    const COINS_NOTE = "van a tu banco de UnbelievaBoat"
    const rewardRows = d => {
        const rows = []
        const receipts = d.claimReceipts?.[String(user?.id || '')]
        const itemRow = it => {
            const receipt = receipts?.find(r => r.itemId === it.id)
            if (receipt?.kind === 'coins') return [`+${Number(receipt.coins).toLocaleString('es-ES')} monedas por ${escapeDropHtml(receipt.name)}`,
                escapeDropHtml(`En tu banco: ${receipt.reason}. Se sustituye el objeto por su precio × unidades.`)]
            if (receipt?.kind === 'actions') return [escapeDropHtml(receipt.name), escapeDropHtml(receipt.details.join(' · ') || 'Acciones de la tienda completadas')]
            return [`${Number(it.qty).toLocaleString('es-ES')}x ${escapeDropHtml(it.name || 'objeto')}`,
                receipt?.kind === 'inventory' || it.delivery === 'inventory' ? 'a tu inventario de UnbelievaBoat'
                    : it.delivery === 'actions' ? `Acciones de tienda; si no cumples los requisitos: ${Number(it.price * it.qty).toLocaleString('es-ES')} monedas`
                        : 'Inventario o acciones según su configuración en la tienda']
        }
        if (d.kind === "bundle") {
            const p = d.prizes || {}
            if (Number(p.xp) > 0) rows.push([`+${Number(p.xp).toLocaleString("es-ES")} XP`, XP_NOTE])
            if (Number(p.coins) > 0) rows.push([`+${Number(p.coins).toLocaleString("es-ES")} monedas`, COINS_NOTE])
            for (const r of (Array.isArray(p.roles) ? p.roles : [])) rows.push([`Rol ${escapeDropHtml(r.name || "del evento")}`, "tuyo para siempre"])
            for (const it of (Array.isArray(p.items) ? p.items : [])) rows.push(itemRow(it))
        } else if (d.kind === "coins") {
            rows.push([`+${Number(d.amount).toLocaleString("es-ES")} monedas`, COINS_NOTE])
        } else if (d.kind === "role") {
            rows.push([`Rol ${escapeDropHtml(d.roleName || "del evento")}`, "tuyo para siempre"])
        } else if (d.kind === "item") {
            rows.push(itemRow({ id: d.itemId, name: d.itemName, qty: d.amount }))
        } else {
            rows.push([`+${Number(d.amount).toLocaleString("es-ES")} XP`, XP_NOTE])
        }
        return rows.map(([value, note]) => `<div class="rewardRow"><b>${value}</b><small>${note}</small></div>`).join("")
    }
    const rewardsDetail = d => `<div class="detail"><span>Recompensas</span>${rewardRows(d)}</div>`

    // Apartado 2: cuántos han reclamado, con barra de progreso.
    const claimsDetail = (d, left) => {
        const claimed = Math.max(0, (d.maxClaims || 0) - Math.max(0, left))
        const pct = d.maxClaims > 0 ? Math.min(100, Math.round((claimed / d.maxClaims) * 100)) : 100
        return `<div class="detail dropMetric"><span>Reclamados</span><strong>${claimed} de ${d.maxClaims}</strong><div class="claimBar" role="progressbar" aria-label="Reclamaciones" aria-valuenow="${pct}" aria-valuetext="${claimed} de ${d.maxClaims}"><i style="width:${pct}%"></i></div><small>${left > 0 ? `Quedan ${left} usos.` : "No quedan usos."}</small></div>`
    }

    // Apartado 3: cuenta atrás viva si sigue abierto; fecha de cierre si no.
    const expiryDetail = (d, ended) => {
        if (ended) {
            return `<div class="detail"><span>Cerró el</span><strong class="countdownPast">${escapeDropHtml(fmtDate(d.expiresAt))}</strong><small>El enlace ya no otorga premios.</small></div>`
        }
        return `<div class="detail dropMetric"><span>Caduca en</span><strong class="countdown" id="dropCountdown" data-expires="${Number(d.expiresAt) || 0}">…</strong><small>Después el enlace deja de funcionar.</small></div>`
    }
    const expiredDrop = d => Number(d.expiresAt) <= Date.now()

    // Apartado 4 (solo drops reservados): quiénes pueden reclamar. Con los
    // nombres guardados al crear no hace falta preguntar a la API de Discord.
    const allowNames = d => (Array.isArray(d?.allow) ? d.allow : []).map(u => escapeDropHtml(String(u?.name || "").trim() || `usuario ${String(u?.id || "?").slice(-4)}`))
    const reserveDetail = d => {
        const names = allowNames(d)
        if (!names.length) return ""
        const shown = names.slice(0, 12).join(", ") + (names.length > 12 ? ` y ${names.length - 12} más` : "")
        return `<div class="detail"><span>Reservado a</span><strong>${shown}</strong><small>Solo estas personas pueden reclamarlo.</small></div>`
    }

    // Tras iniciar sesión se vuelve al enlace canónico completo: la ruta
    // corta depende del subdominio y desde /auth (web principal) acababa en
    // un 404 sin reclamar.
    const loginNext = `/drop/${encodeURIComponent(guildId)}/${encodeURIComponent(code)}`

    // CTA fija: rango primero (donde se ve el resultado) y records después.
    const serverButtons = `<a class="btn-primary" href="/rango">Ver mi rango</a>`
        + `<a class="secondary" href="/records">Ver mis records</a>`
    const homeButton = `<a class="secondary" href="/">Volver al inicio</a>`

    if (!validPath || !drop) {
        return res.status(404).send(renderCelebrationPage({
            title: "Este drop no existe",
            message: "No hemos encontrado ningún drop con este enlace. Revisa que esté <strong>completo</strong> o que el drop no se haya <strong>eliminado</strong>.",
            kicker: "No encontrado",
            badge: "search",
            status: "error",
            celebration: false,
            actionsHtml: homeButton,
        }))
    }

    if (req.query.view === 'staff') {
        if (!user) return res.send(renderCelebrationPage({ title: 'Drops', message: 'Inicia sesi&oacute;n para consultar este drop.', badge: 'lock', actionsHtml: '<a class="btn-primary" href="/discord?next=' + encodeURIComponent(canonicalDropPath + '?view=staff') + '">Iniciar sesi&oacute;n</a>' }))
        const claims = Array.isArray(drop.claims) ? drop.claims : []
        const pages = Math.max(1, Math.ceil(claims.length / 50))
        const page = Math.min(pages, Math.max(1, parseInt(req.query.claimsPage, 10) || 1))
        const ids = claims.slice((page - 1) * 50, page * 50).map(String)
        const settingsDoc = await client.db.fetch(guildId, ['settings.dropRoles']).exec()
        const staff = await client.shard.broadcastEval(async (cl, ctx) => {
            const guild = cl.guilds.cache.get(ctx.guildId)
            if (!guild) return null
            const member = await guild.members.fetch({ user: ctx.userId, force: true }).catch(() => null)
            if (!member) return null
            const manager = guild.ownerId === member.id || member.permissions.has('Administrator') || member.permissions.has('ManageGuild')
            if (!(ctx.strict ? ctx.roles.some(id => member.roles.cache.has(id)) : manager || ctx.roles.some(id => member.roles.cache.has(id)))) return null
            return { allowed: true, names: Object.fromEntries(ctx.ids.map(id => {
                const claimant = guild.members.cache.get(id)
                return [id, claimant?.displayName || cl.users.cache.get(id)?.username || id]
            })), avatars: Object.fromEntries(ctx.ids.map(id => {
                const claimant = guild.members.cache.get(id) || cl.users.cache.get(id)
                return [id, claimant?.displayAvatarURL?.({ size: 64 }) || '']
            })) }
        }, { context: { guildId, userId: String(user.id), ids, strict: guildId === Drops.MAIN_GUILD_ID, roles: Drops.dropRoleIds(guildId, settingsDoc?.settings, true) } })
        const staffData = staff.find(result => result?.allowed)
        if (!staffData) return res.status(403).send(renderCelebrationPage({ title: 'Acceso restringido', message: 'Necesitas permisos para consultar la gestión de drops.', badge: 'shield', celebration: false }))
        const catalog = await timed('drop_catalog', () => client.db.fetch(guildId, ['drops']).exec().catch(() => null))
        const drops = Drops.listDrops(catalog || { drops: { [code]: drop } })
            .sort((a, b) => Number(b.drop.createdAt || 0) - Number(a.drop.createdAt || 0))
            .map(row => ({
                code: row.code, name: row.drop.name,
                status: row.expired ? 'Caducado' : row.left === 0 ? 'Agotado' : 'Activo',
                url: `/drop/${encodeURIComponent(guildId)}/${encodeURIComponent(row.code)}?view=staff`,
            }))
        const elapsed = Math.max(0, Math.floor((Date.now() - Number(drop.createdAt || Date.now())) / 60000))
        const status = expiredDrop(drop) ? 'Caducado' : Drops.claimsLeft(drop) === 0 ? 'Agotado' : 'Activo'
        const renderDropStaffPage = require('./app/drop-staff-page')
        return res.send(renderDropStaffPage({
            title: drop.name, status, code, created: fmtDate(drop.createdAt),
            creator: drop.createdBy || 'Sin registrar',
            elapsed: Math.floor(elapsed / 60) + ' h ' + elapsed % 60 + ' min',
            claimed: claims.length, capacity: Number(drop.maxClaims), page, pages,
            members: ids.map(id => ({
                id, name: staffData.names[id], avatar: staffData.avatars?.[id],
                date: drop.claimTimes?.[id] ? fmtDate(drop.claimTimes[id]) : null,
            })),
            details: rewardsDetail(drop) + reserveDetail(drop),
            drops,
            expiresAt: Number(drop.expiresAt), expiryLabel: fmtDate(drop.expiresAt),
            publicUrl: canonicalDropPath,
            staffUrl: canonicalDropPath + '?view=staff',
        }))
    }

    const check = Drops.validateClaim(drop, user?.id || "", Date.now())
    const left = Drops.claimsLeft(drop)
    const dropDetails = (d, l, ended = expiredDrop(d)) => rewardsDetail(d) + reserveDetail(d) + claimsDetail(d, l) + expiryDetail(d, ended)

    if (!user) {
        // Un drop caducado o agotado ya no se puede reclamar: no tiene sentido
        // pedir login. Se muestra el estado final directamente.
        if (expiredDrop(drop)) {
            return res.send(renderCelebrationPage({
                title: drop.name,
                message: `<strong>Cerró el ${escapeDropHtml(fmtDate(drop.expiresAt))}</strong>. El enlace ya no otorga premios.`,
                badge: "hourglass",
                kicker: "Terminado",
                status: "expired",
                celebration: false,
                detailsHtml: rewardsDetail(drop) + reserveDetail(drop) + claimsDetail(drop, left) + expiryDetail(drop, true),
                actionsHtml: serverButtons,
            }))
        }
        if (left <= 0) {
            return res.send(renderCelebrationPage({
                title: drop.name,
                message: "Este drop se ha <strong>agotado</strong>: ya se han reclamado todos los usos. ¡Más suerte la próxima vez!",
                badge: "soldout",
                kicker: "Agotado",
                status: "expired",
                celebration: false,
                detailsHtml: rewardsDetail(drop) + reserveDetail(drop) + claimsDetail(drop, 0),
                actionsHtml: serverButtons,
            }))
        }
        const reserved = allowNames(drop)
        const reservedNote = reserved.length
            ? ` Es un drop <strong>reservado</strong>: solo pueden reclamarlo ${reserved.slice(0, 12).join(", ")}${reserved.length > 12 ? ` y ${reserved.length - 12} más` : ""}.`
            : ""
        return res.send(renderCelebrationPage({
            title: drop.name,
            message: `El staff de ${guildName} está repartiendo <strong>${dropPrize(drop)}</strong>.${reservedNote} <strong>Inicia sesión con Discord</strong> para reclamar el tuyo antes de que se agote o caduque.`,
            kicker: "Sesión necesaria",
            badge: "login",
            status: "login",
            celebration: "soft",
            detailsHtml: dropDetails(drop, left),
            actionsHtml: `<a class="btn-primary" href="/discord?next=${encodeURIComponent(loginNext)}">Iniciar sesión para reclamar</a>`,
        }))
    }

    if (expiredDrop(drop)) {
        return res.send(renderCelebrationPage({
            title: drop.name,
            message: `<strong>Cerró el ${escapeDropHtml(fmtDate(drop.expiresAt))}</strong>. El enlace ya no otorga premios.`,
            badge: "hourglass",
            kicker: "Terminado",
            status: "expired",
            celebration: false,
            detailsHtml: rewardsDetail(drop) + reserveDetail(drop) + claimsDetail(drop, left) + expiryDetail(drop, true),
            actionsHtml: serverButtons,
        }))
    }

    if (check.reason === "expired") {
        return res.send(renderCelebrationPage({
            title: drop.name,
            message: "Este drop <strong>terminó</strong> hace un momento. Estate atento a los próximos que lance el staff.",
            badge: "hourglass",
            kicker: "Terminado",
            status: "expired",
            celebration: false,
            detailsHtml: rewardsDetail(drop) + reserveDetail(drop) + claimsDetail(drop, 0) + expiryDetail(drop, true),
            actionsHtml: serverButtons,
        }))
    }

    if (check.reason === "soldout") {
        return res.send(renderCelebrationPage({
            title: drop.name,
            message: "Este drop se ha <strong>agotado</strong>: ya se han reclamado todos los usos. ¡Más suerte la próxima vez!",
            badge: "soldout",
            kicker: "Agotado",
            status: "expired",
            celebration: false,
            detailsHtml: rewardsDetail(drop) + reserveDetail(drop) + claimsDetail(drop, 0),
            actionsHtml: serverButtons,
        }))
    }

    if (check.reason === "not-allowed") {
        return res.status(403).send(renderCelebrationPage({
            title: drop.name,
            message: "Este drop está <strong>reservado</strong>: solo pueden reclamarlo las personas que el staff haya elegido.",
            badge: "lock",
            kicker: "Reservado",
            status: "warning",
            celebration: false,
            detailsHtml: dropDetails(drop, left),
            actionsHtml: serverButtons,
        }))
    }

    if (check.reason === "already") {
        return res.send(renderCelebrationPage({
            title: drop.name,
            message: "Ya has <strong>reclamado</strong> este drop antes. Cada persona solo puede reclamarlo una vez.",
            badge: "check",
            kicker: "Ya lo tienes",
            status: "claimed",
            celebration: "soft",
            detailsHtml: dropDetails(drop, left),
            actionsHtml: serverButtons,
        }))
    }

    const claimed = await timed("claim", () => Drops.claimDrop(client, guildId, code, String(user.id)))
    if (!claimed.ok) {
        const current = claimed.drop || drop
        const currentLeft = Drops.claimsLeft(current)

        if (claimed.reason === "not-allowed") {
            return res.status(403).send(renderCelebrationPage({
                title: drop.name,
                message: "Alguien ha <strong>reservado</strong> el drop mientras abrías la página: ahora solo pueden reclamarlo las personas que el staff haya elegido.",
                badge: "lock",
                kicker: "Reservado",
                status: "warning",
                celebration: false,
                detailsHtml: dropDetails(current, currentLeft),
                actionsHtml: serverButtons,
            }))
        }
        // Los drops de rol están desactivados en el comando; estos dos mensajes
        // solo salen si algún día se activan.
        if (claimed.reason === "role-hierarchy") {
            return res.status(403).send(renderCelebrationPage({
                title: drop.name,
                message: "<strong>No se ha podido reclamar</strong> este drop: incluye un rol que está por encima de tu rol más alto y el bot no puede dártelo. Tu reclamo sigue disponible: avisa al staff.",
                badge: "alert",
                kicker: "No reclamado",
                status: "warning",
                celebration: false,
                detailsHtml: dropDetails(current, currentLeft),
                actionsHtml: serverButtons,
            }))
        }
        if (claimed.reason === "role-unsafe") {
            return res.status(403).send(renderCelebrationPage({
                title: drop.name,
                message: "<strong>No se ha podido reclamar</strong> este drop: el rol que incluye ahora tiene <strong>permisos peligrosos</strong> y el bot no lo entrega. Tu reclamo sigue disponible: avisa al staff.",
                badge: "alert",
                kicker: "No reclamado",
                status: "warning",
                celebration: false,
                detailsHtml: dropDetails(current, currentLeft),
                actionsHtml: serverButtons,
            }))
        }
        if (claimed.reason === "item-unavailable") {
            return res.status(409).send(renderCelebrationPage({
                title: drop.name,
                message: "Un objeto de este drop ya no admite esta entrega o sus restricciones han cambiado. <strong>No has gastado tu reclamo</strong>: avisa al staff para que revise el premio.",
                badge: "alert", kicker: "No reclamado", status: "warning", celebration: false,
                detailsHtml: dropDetails(current, currentLeft), actionsHtml: serverButtons,
            }))
        }
        if (claimed.reason === "api-error") {
            const cause = current.kind === "coins"
                ? "No se pudo conectar con UnbelievaBoat."
                : "El bot no pudo entregar el premio (falta de permisos o economía caída)."
            return res.status(502).send(renderCelebrationPage({
                title: drop.name,
                message: `${cause} <strong>No has gastado tu reclamo</strong>: pulsa Reintentar. Si sigue fallando, avisa al staff.`,
                badge: "alert",
                kicker: "Error",
                status: "error",
                celebration: false,
                detailsHtml: dropDetails(current, currentLeft),
                actionsHtml: `<a class="btn-primary" href="">Reintentar</a>`,
            }))
        }
        if (claimed.reason === "missing") {
            return res.status(404).send(renderCelebrationPage({
                title: "Este drop no existe",
                message: "Este drop se ha <strong>eliminado</strong> justo ahora. Estate atento a los próximos.",
                kicker: "No encontrado",
                badge: "search",
                status: "error",
                celebration: false,
                actionsHtml: homeButton,
            }))
        }
        return res.send(renderCelebrationPage({
            title: drop.name,
            message: "Alguien se te ha <strong>adelantado</strong>: ya no quedan usos.",
            badge: "soldout",
            kicker: "Agotado",
            status: "expired",
            celebration: false,
            detailsHtml: rewardsDetail(drop) + reserveDetail(drop) + claimsDetail(drop, 0),
            actionsHtml: serverButtons,
        }))
    }

    return res.send(renderCelebrationPage({
        title: drop.name,
        message: "¡Has <strong>reclamado</strong> el drop! Tus recompensas ya están entregadas.",
        badge: "gift",
        kicker: "Reclamado",
        status: "success",
        celebration: true,
        detailsHtml: dropDetails(claimed.drop, claimed.claimsLeft),
        actionsHtml: serverButtons,
    }))
}


app.get("/drop/:guild/:code", dropRateLimit, handleDropClaim)
// En el subdominio de drops la ruta es corta: drops.tscommunity.es/<guild>/<CODE>.
// Fuera de él redirige a la completa para no duplicar URLs.
app.get("/:guild(\\d{10,30})/:code([A-Za-z0-9]{6,12})", function(req, res, next) {
    const dropsHost = Drops.dropsHostname()
    if (dropsHost && req.hostname === dropsHost) return dropRateLimit(req, res, () => handleDropClaim(req, res))
    return res.redirect(`/drop/${req.params.guild}/${req.params.code}`)
})

if (auth.supportURL) app.get("/support", (req, res) => res.redirect(auth.supportURL))
if (auth.changelogURL) app.get("/changelog", (req, res) => res.redirect(auth.changelogURL))

app.get("/invite/:id?", (req, res) => {
    res.redirect(`https://discord.com/oauth2/authorize?client_id=${client.user.id}&permissions=429765545024&scope=bot%20applications.commands${req.params.id ? `&guild_id=${req.params.id}` : ""}`)
})

app.get("/api/loggedin", async function(req, res) {
    let botPublic = await botIsPublic()
    let info = await getDiscordInfo(req, true)
    return res.send({ login: info ? { id: info.id, username: info.username } : null, botPublic })
})

app.get("/api/discordinfo", async function(req, res) {
    let info = await getDiscordInfo(req)
    return res.send(info)
})

app.get("/api/guilds", async function(req, res) {
    let [user, guilds] = await getDiscordInfo(req)
    if (!user || !guilds) return res.apiError("Not logged in!", "login")

    // don't send all user stuff, just the important things
    let userData = { id: user.id, username: user.username, displayName: user.global_name, avatar: user.avatar, color: user.banner_color }

    // find all servers that exist in the database + the user is currently in
    let guildList = guilds.map(x => x.id)
    let foundServers = await client.db.find({ "_id": { $in: guildList } }, "settings").catch(() => [])
    let validServers = guilds.filter(x => x.owner || hasPerm(x.permissions, manage_server) || foundServers.some(g => g._id == x.id)) // filter to just the servers above, OR manageable servers

    let activeIDs = await client.shard.broadcastEval(async (cl, xd) => {
        return xd.ids.filter(x => cl.guilds.cache.has(x))
    }, { context: { ids: validServers.map(x => x.id) } })
    activeIDs = activeIDs.flat()

    validServers = validServers.map(x => {
        let inServer = activeIDs.includes(x.id)
        let admin = x.owner || hasPerm(x.permissions, server_admin)
        let perms = {
            owner: x.owner,
            server: admin,
            roles: admin || hasPerm(x.permissions, manage_roles),
            messages: admin || hasPerm(x.permissions, manage_messages),
        }
        let foundDB = foundServers.find(g => g._id == x.id)
        let xpEnabled = inServer && foundDB?.settings?.enabled  // if xp is enabled for this server
        let hasLeaderboard = xpEnabled && !foundDB.settings.leaderboard.disabled // if leaderboard is enabled
        return { id: x.id, name: x.name, icon: x.icon, permissions: perms, xp: xpEnabled, inServer, leaderboard: hasLeaderboard, hasData: !!foundDB?.settings }
    })

    let botPublic = await botIsPublic()

    return res.send({ user: userData, guilds: validServers, botPublic })
})

app.get("/api/settings/:id", async function(req, res) {
    let [user, guilds] = await getDiscordInfo(req)
    if (!user || !guilds) return res.apiError("Not logged in!", "login")
    let serverID = req.params.id
    if (!serverID) return res.apiError("Invalid server ID!")

    // this allows devs to view and modify ANY SERVER
    // it's actually new to the open source version, previously i hacked together some other thing
    // main use for this is to make json imports easy
    let force = tools.isDev(user)

    let foundGuild = guilds.find(x => x.id == serverID)
    if (!foundGuild && !force) return res.apiError("Missing permissions!", "noPerms")

    let canManage = force || canManageServer(foundGuild)
    if (!canManage) return res.apiError("Missing permissions!", "noPerms")

    let serverData = await client.db.fetch(serverID, ["settings", "info"]) || await client.db.create({ _id: serverID })
    if (!serverData) return res.apiError("No server data!");

    let guildData = await client.shard.broadcastEval(async (cl, xd) => {
        const Discord = require('discord.js')
        const path = require("path")
        const Tools = require(path.join(xd.dir, "/classes/Tools.js"))  // broadcastEval executes from a different path so gotta do this
        const ChannelType = Discord.ChannelType
        let tools = Tools.global
        let guild = cl.guilds.cache.get(xd.guildID)
        if (!guild) return null

        let server = {
            name: guild.name,
            icon: guild.iconURL({format: "png", dynamic: true}),
            members: guild.memberCount
        }

        let roles = guild.roles.cache.sort((a, b) => b.position - a.position).map(x => ({
            id: x.id,
            name: x.name,
            color: x.hexColor,
            managed: x.managed,
            grantable: x.editable && x.id != guild.id
        }))

        let channels = guild.channels.cache
        .filter(x => x && (x.isTextBased() || x.type == ChannelType.GuildCategory || x.type == ChannelType.GuildForum || x.isVoiceBased()))
        .sort((a, b) => {
            let channelA = tools.getTrueChannelPos(a, ChannelType)
            let channelB = tools.getTrueChannelPos(b, ChannelType)
            return (channelA.group - channelB.group) || (channelA.section - channelB.section) || (channelA.position - channelB.position)
        }).map(x => ({
            id: x.id,
            name: x.name,
            pos: x.position,
            type: x.type == ChannelType.GuildForum ? "forum" : x.type == ChannelType.GuildCategory ? "category" : x.isVoiceBased() ? "vc" : x.isThread() ? "thread" : "channel",
            threads: x.threads?.cache?.size || undefined
        }))

        let me = await guild.members.fetch(xd.userID).catch(() => null)
        let top = me && (me.roles.hoist || me.roles.highest)
        let viewer = me ? { topRole: top && top.id != guild.id ? top.name : null, isOwner: me.id == guild.ownerId } : null

        return { server, roles, channels, viewer }

    }, { context: { guildID: serverID, dir: __dirname, userID: user.id } })
    .then(x => x.find(r => r)) // filter out empty shards
    .catch(console.error)

    if (!guildData) return res.apiError("Could not fetch server info!");

    let guildInfo = {
        name: guildData.server.name || foundGuild?.name || serverID,
        id: serverID,
        icon: guildData.server.icon,
        members: guildData.server.members || 0,
        lastUpdate: serverData.info.lastUpdate
    }
    if (force) guildInfo.botDev = true

    serverData.settings = clearDeletedData(serverData.settings, guildData.roles, guildData.channels)

    let lvlMessage = serverData.settings.levelUp.message
    if (serverData.settings.levelUp.embed && lvlMessage) {
        serverData.settings.levelUp.message = JSON.stringify(JSON.parse(lvlMessage), null, 2)
    }

    let ownedServers = guilds.filter(x => x.owner && x.id != serverID).map(x => ({ name: x.name, id: x.id }))

    let userData = { id: user.id, username: user.username, displayName: user.global_name, avatar: user.avatar, color: user.banner_color, topRole: guildData.viewer?.topRole || null, isOwner: !!guildData.viewer?.isOwner }

    return res.send({ guild: guildInfo, settings: serverData.settings, roles: guildData.roles, channels: guildData.channels, ownedServers, curvePresets, user: userData })
})

function validateSetting(val, setting, guildData={}) {
    switch (setting.type) {
        case "bool":
            return notFalse(val)
        case "int": case "float":
            let numVal = setting.type == "int" ? Math.round(val) : Number(Number(val).toFixed(setting.precision || 4))
            if (isNaN(numVal)) return setting.default
            else return tools.clamp(numVal, setting.min, setting.max)
        case "string":
            let strVal = String(val).slice(0, setting.maxlength || 64).trim()
            if (setting.accept) {
                let acceptList = setting.accept.filter(x => !x.startsWith("discord:"))
                if (setting.accept.includes("discord:role")) acceptList = acceptList.concat(guildData.roles)
                if (setting.accept.includes("discord:channel")) acceptList = acceptList.concat(guildData.channels)
                let foundAccept = acceptList.includes(strVal)
                if (!foundAccept) strVal = null
            }
            return strVal || setting.default
        case "collection":
            let collection = []
            if (!val || !Array.isArray(val)) return []
            val.forEach(x => {
                let validated = {}
                Object.entries(x).forEach(s => {
                    let [innerKey, innerVal] = s
                    let foundSetting = setting.values[innerKey]
                    if (foundSetting) validated[innerKey] = validateSetting(innerVal, foundSetting, guildData)
                })
                collection.push(validated)
            })
            return collection
    }
}

app.post("/api/settings", async function(req, res) {
    
    if (typeof req.body != "object") return res.apiError("Invalid save data!");
    let guildID = req.body.guildID
    if (!guildID) return res.apiError("No guild ID!");

    let [user, guilds] = await getDiscordInfo(req)
    if (!user || !guilds) return res.apiError("Not logged in!")

    let force = tools.isDev(user);

    let foundGuild = guilds.find(x => x.id == guildID)
    if (!foundGuild && !force) return res.apiError("Not in server!")

    let canManage = canManageServer(foundGuild)
    if (!canManage && !force) return res.apiError("Manage server permission required!")

    if (req.body.resetSettings) {
        return client.db.update(guildID, { $unset: { "settings": "x" }, $set: { "info.lastUpdate": Date.now() } }).exec().then(() => {
            return res.end("All settings reset!")
        }).catch(console.error)
    }

    else if (req.body.resetXP) {
        return client.db.update(guildID, { $unset: { "users": "x" } }).exec().then(() => {
            return res.end("All XP reset!")
        }).catch(console.error)
    }

    let guildData = await client.shard.broadcastEval(async (cl, xd) => {
        let guild = cl.guilds.cache.get(xd.guildID)
        if (!guild) return null

        return {
            roles: guild.roles.cache.map(x => x.id),
            channels: guild.channels.cache.map(x => x.id)
        }
    }, { context: { guildID } })
    .then(x => x.find(r => r))
    .catch(console.error)
    if (!guildData) return res.apiError("Could not fetch server info!");

    let dbObj = { }
    Object.entries(req.body).forEach(x => {
        let [key, val] = x
        let setting = schemaData.settingsIDs[key]
        if (!setting) return
        else dbObj["settings." + setting.db] = validateSetting(val, setting, guildData)
    })

    if (dbObj["settings.levelUp.embed"] && dbObj["settings.levelUp.message"]) {
        let lvlEmbed = new LevelUpEmbed(dbObj["settings.levelUp.message"])
        if (lvlEmbed.invalid) {
            dbObj["settings.levelUp.message"] = ""
            dbObj["settings.levelUp.embed"] = false
        }
        else dbObj["settings.levelUp.message"] = JSON.stringify(lvlEmbed.json())
    }

    // prevent min > max
    let xpMin = dbObj["settings.gain.min"]
    let xpMax = dbObj["settings.gain.max"]
    if (xpMin > xpMax) {
        dbObj["settings.gain.min"] = xpMax
        dbObj["settings.gain.max"] = xpMin
    }

    // prevent 0 curve
    if (dbObj["settings.curve.3"] == 0 && dbObj["settings.curve.2"] == 0 && dbObj["settings.curve.1"] == 0) dbObj["settings.curve.1"] = 1

    dbObj['info.lastUpdate'] = Date.now()

    try {
        await client.db.update(guildID, { $set: dbObj }).exec()
        return res.end("cool and good")
    } catch (error) {
        console.error(`Could not save settings for ${guildID}:`, error)
        return res.status(500).send({ apiError: true, message: "No se pudieron guardar los ajustes. Inténtalo de nuevo." })
    }

})

app.post("/api/sendexample", async function(req, res) {
    if (typeof req.body != "object") return res.apiError("Invalid data!");
    if (!req.body.message) return res.apiError("No message!")

    let guildID = req.body.guildID
    if (!guildID) return res.apiError("No guild ID!");

    let [user, guilds] = await getDiscordInfo(req)
    if (!user || !guilds) return res.apiError("Not logged in!")

    let foundGuild = guilds.find(x => x.id == guildID)
    if (!foundGuild) return res.apiError("Not in server!")

    let canManage = canManageServer(foundGuild)
    if (!canManage) return res.apiError("Manage server permission required!")

    let forceLevel = req.body.level ? tools.clamp(Math.round(req.body.level), 1, 1000) : null

    let guildData = await client.shard.broadcastEval(async (cl, xd) => {
        let guild = cl.guilds.cache.get(xd.guildID)
        if (!guild) return null

        let server = {
            icon: guild.iconURL({format: "png", dynamic: true}),
        }

        let roles = guild.roles.cache.map(x => ({name: x.name, id: x.id}))

        let member = await guild.members.fetch(xd.userID).then(x => ({
            displayName: x.displayName,
            avatar: x.displayAvatarURL(),
            color: x.displayHexColor
        })).catch(() => ({}))

        return { server, roles, member }
    }, { context: { guildID, userID: user.id } })
    .then(x => x.find(r => r)) // filter out empty shards
    .catch(console.error)

    if (!guildData) return res.apiError("Could not fetch server info!");
 
    let data = await client.db.fetch(guildID, ["settings", `users.${user.id}`])
    if (!data || !data.settings) return res.apiError("No data!")
    let currentXP = forceLevel ? tools.xpForLevel(forceLevel, data.settings) : (data.users || [])[user.id]?.xp || 42069
    let currentLevel = forceLevel || tools.getLevel(currentXP, data.settings) || 1

    let msgData = {
        author: {
            id: user.id,
            username: user.username,
            displayName: user.global_name,
            discriminator: user.discriminator || "0",
        },
        member: {
            displayName: guildData.member.displayName || user.global_name || user.username,
            avatarLink: guildData.member.avatar || `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}`
        },
        guild: {
            id: foundGuild.id,
            name: foundGuild.name,
            iconLink: guildData.server.icon || `https://cdn.discordapp.com/icons/${foundGuild.id}/${foundGuild.icon || "nope"}`
        },
        channel: {
            id: "944290668086448148",
            name: "channel"
        }
    }

    data.settings.levelUp.embed = !!req.body.embed
    data.settings.levelUp.message = req.body.message.slice(0, schemaData.settings.levelUp.message.maxlength)

    let storedPreviewUser = (data.users || [])[user.id] || {}
    let lvlMessage = new LevelUpMessage(data.settings, msgData, { level: currentLevel, roleList: guildData.roles, userData: { messages: 0, monthlyMessages: 0, ...storedPreviewUser, xp: currentXP }, example: true })
    if (lvlMessage.invalid) return res.apiError("Embed is invalid!");
     
    let fetchedUser = await client.users.fetch(user.id)
    fetchedUser.send( lvlMessage.msg )
    .then(() => res.end(JSON.stringify(lvlMessage.msg, null, 2)))
    .catch((e) => {
        fetchedUser.send(`**Error sending level up message!**\n\`\`\`${e.message}\`\`\``)
        .then(() => res.end("Error: " + e.message))
        .catch(() => {
            return res.apiError("Could not fetch server info!");
        })
    })
})

app.post("/api/pruneMembers", async function(req, res) {
    if (typeof req.body != "object") return res.apiError("Invalid data!");
    let num = Number(req.body.amount)

    if (!num || num <= 0) return res.apiError("No amount!")

    let guildID = req.body.guildID
    if (!guildID) return res.apiError("No guild ID!");

    let [user, guilds] = await getDiscordInfo(req)
    if (!user || !guilds) return res.apiError("Not logged in!")

    let foundGuild = guilds.find(x => x.id == guildID)
    if (!foundGuild) return res.apiError("Not in server!")

    let canManage = canManageServer(foundGuild)
    if (!canManage) return res.apiError("Manage server permission required!")

    let users = await client.db.fetch(guildID, ["users"]).then(x => x.users)
    let vals = Object.entries(users || {})
    let toPrune = vals.filter(x => (x[1].xp || 0) < num).length

    if (req.body.confirmPrune != "hell yes") {
        return res.send({ total: vals.length, matches: toPrune })
    }

    else {
        let newUsers = {}
        vals.forEach(x => {
            if ((x[1].xp || 0) >= num) newUsers[x[0]] = x[1]
        })
        client.db.update(guildID, { $set: { users: newUsers } }).exec().then(() => {
            return res.end(`Successfully pruned ${toPrune} user${toPrune == 1 ? "" : "s"}!`)
        }).catch(console.error)
    }

})

const importCooldowns = {}

app.post("/api/importfrombot", async function(req, res) {
    req.clearTimeout()
    req.setTimeout(60000)
    
    if (typeof req.body != "object" || !req.body.import || typeof req.body.import != "object") return res.apiError("Invalid data!");

    let guildID = req.body.guildID
    if (!guildID) return res.apiError("No guild ID!");

    let [user, guilds] = await getDiscordInfo(req)
    if (!user || !guilds) return res.apiError("Not logged in!")

    let isDev = tools.isDev(user)

    let foundGuild = guilds.find(x => x.id == guildID)
    if (!foundGuild && !isDev) return res.apiError("Not in server!")

    let canManage = canManageServer(foundGuild)
    if (!canManage && !isDev) return res.apiError("Manage server permission required!")

    let importSettings = req.body.import || {}
    let bot = importSettings.bot

    if (!Object.keys(importSettings).some(x => x != "bot")) return res.apiError("Invalid import options!")

    if (bot == "json") {
        if (!req.body.jsonData) return res.apiError("No .json data provided!")    
        if (!isDev) importSettings.settings = null;  // only devs can import settings
        else importSettings.isDev = true;
    }

    let importCode = `${guildID}-${bot}`
    if (importCooldowns[importCode] && importCooldowns[importCode] >= Date.now()) return res.apiError(`Please wait ${tools.time(importCooldowns[importCode] - Date.now(), 1)} seconds before the next import!`, "importCooldown")

    let newData;
    if (bot == "polaris") newData = await require("./commands/misc/polaris_transfer.js").run(client, guildID, importSettings, guilds)
    else if (bot == "json") newData = await require("./commands/misc/json_import.js").run(client, guildID, importSettings, req.body.jsonData)

    if (newData && newData.error) return res.apiError(newData.error, newData.code)
    else if (!newData || !newData.data || !Object.keys(newData.data).length) return res.apiError("No data!", "noData")

    else {
        client.db.update(guildID, { $set: newData.data }).exec()
        .then(() => {
            importCooldowns[importCode] = Date.now() + 60000
            res.end("Successfully imported!\n" + (newData.details || []).map(x => "- " + x).join("\n"))
        })
        .catch((e) => {
            console.error(e)
            if (bot == "json") return res.apiError(`The database rejected your json! Are the settings you provided valid? (Error: ${e.message})`)
            else return res.apiError(`Database error: ${e.message}`)
        })
    }


})

// Vistas de la clasificación al estilo de /top en el bot: cada clave ordena
// por un dato que ya vive en la DB. Mensuales/diarios usan el "reset lógico"
// (marcador por usuario manda, fallback el marcador global del server).
const { TOP_VIEWS, periodContext, effectiveMessages, rankedRows } = require('./classes/WebLeaderboard')

// ---- Caché de la clasificación ----
// El documento de un servidor grande pesa ~1 MB y la BD remota tarda ~9 s en enviarlo.
// Guardamos una copia en memoria y la refrescamos en segundo plano (como mucho cada 60 s),
// así las páginas de clasificación cargan al instante con datos de hace menos de un minuto.
const lbCache = require('./classes/LeaderboardCache')({
    load: guildID => client.db.fetch(guildID).then(doc => doc ? doc.toObject() : null),
    onLoad: (guildID, data) => {
        if (guildID == DEFAULT_EASTEREGG_GUILD_ID && data) setTimeout(warmRankings, 200)
    },
})
const loadLbData = guildID => lbCache.refresh(guildID)
const getLbData = (guildID, options) => lbCache.get(guildID, options)

// Tras cada refresco de datos se calculan en segundo plano todos los órdenes de la clasificación
// (y las fichas de sus miembros), para que ningún visitante pague ese primer cálculo.
let warmingRankings = false
async function warmRankings() {
    if (warmingRankings) return
    warmingRankings = true
    try {
        for (const key of Object.keys(TOP_VIEWS)) {
            await fetch(`http://127.0.0.1:${auth.serverPort}/api/leaderboard?page=1&sort=${key}`, { signal: AbortSignal.timeout(10000) }).catch(() => {})
        }
    } finally { warmingRankings = false }
}

setTimeout(() => loadLbData(DEFAULT_EASTEREGG_GUILD_ID).catch(() => {}), 15000) // precarga del servidor principal

const getWebDirectory = require('./classes/PublicDirectory')(client)
require('./app/public-resources').registerPublicResources(app, {
    tools,
    getSnapshot: async () => {
        const data = await getLbData(DEFAULT_EASTEREGG_GUILD_ID, { fresh: true })
        return { data, updatedAt: lbCache.peek(DEFAULT_EASTEREGG_GUILD_ID)?.at }
    },
    getDirectory: (members, roles) => getWebDirectory(DEFAULT_EASTEREGG_GUILD_ID, members, roles),
})

app.get("/api/leaderboard/:id", cors(), async function(req, res) {
    res.set('Cache-Control', 'no-store') // Includes the signed-in member's own record unlocks.
    let guildID = req.params.id

    let data = await getLbData(guildID)
    if (!data) return res.apiError("Invalid server!", "invalidServer");

    let settings = JSON.parse(JSON.stringify(data.settings)) // copia: más abajo se modifica
    if (!settings.enabled) return res.apiError("XP is disabled in this server!", "xpDisabled")

    let singleUser = (req.query.user && req.query.user.match(/^\d{10,30}$/) ? req.query.user : null)

    let [userInfo, guildInfo] = singleUser ? [null, null] : await getDiscordInfo(req)
    let loggedIn = userInfo && guildInfo && userInfo.id
    let isInGuild = loggedIn && guildInfo.find(x => x.id == guildID)

    let isDev = tools.isDev(userInfo)
    let isMod = loggedIn && canManageServer(guildInfo.find(x => x.id == guildID))

    if (!isMod && settings.leaderboard.disabled) return res.apiError("The leaderboard is disabled in this server!", "leaderboardDisabled")

    // private leaderboard
    if (settings.leaderboard.private && !isInGuild) return res.apiError(loggedIn ? "Only server members can access this leaderboard!" : "This leaderboard is private! Login is required.", "privateLeaderboard")

    let minLeaderboardXP = settings.leaderboard.minLevel > 1 ? tools.xpForLevel(settings.leaderboard.minLevel, settings) : 0

    let rewardList = settings.leaderboard.hideRoles ? [] : settings.rewards.filter(x => x.level <= settings.maxLevel)
    let importantRoles = settings.multipliers.roles.concat(rewardList).map(x => x.id)
    
    // convert xp object to array (+ remove useless info like cooldowns).
    // ?sort= elige la categoría (como las vistas de /top del bot); por
    // defecto XP total. Todas las categorías salen del mismo pool de
    // "clasificados" (XP > 0, sin ocultos) para que los rangos cuadren.
    let sortKey = Object.prototype.hasOwnProperty.call(TOP_VIEWS, req.query.sort) ? req.query.sort : "xp"
    let sortView = TOP_VIEWS[sortKey]
    let pkCtx = { ...periodContext(), info: data.info }

    // El orden de cada categoría se calcula una vez por versión de los datos (antes: en cada
    // petición, llamando a sortView.get miles de veces dentro del sort → ~0,5 s por cambio de orden)
    let ranked = rankedRows(data, sortKey, pkCtx)

    let hiddenMembers = []
    if (isMod || isDev) Object.entries(data.users || {}).forEach(([id, u]) => {
        if (id && u && u.xp > 0 && u.hidden) hiddenMembers.push({ id, xp: u.xp })
    })

    let xpArray = ranked.map(r => ({ ...r }))

    if (hiddenMembers.length) hiddenMembers = hiddenMembers.sort((a, b) => b.xp - a.xp)

    let trueTotalXP = xpArray.length
    let foundUser = xpArray.find(x => x.id == userInfo?.id)
    if (!foundUser) {
        let foundHidden = hiddenMembers.find(x => x.id == userInfo?.id)
        if (foundHidden) {
            foundUser = foundHidden
            foundUser.hidden = true
        }
    }
    if (singleUser) xpArray = xpArray.filter(x => x.id == singleUser)
    if (minLeaderboardXP > 0) xpArray = xpArray.filter(x => x.xp > minLeaderboardXP)
    if (req.query.expand !== "1" && settings.leaderboard.maxEntries > 0) xpArray = xpArray.slice(0, settings.leaderboard.maxEntries)

    const { pageSize, pageCount, page, start, end } = require("./classes/LeaderboardPage")(xpArray.length, req.query)
    let paginated = xpArray.slice(start, end)
    let memberList = paginated.map(x => x.id)
    if (loggedIn && !memberList.includes(userInfo.id)) memberList.push(userInfo.id)
    
    let guildData = structuredClone(await getWebDirectory(guildID, memberList, importantRoles))

    if (!guildData) return res.apiError("Couldn't get server data!")

    let guildMembers = guildData.members

    settings = clearDeletedData(settings, guildData.roles)
    if (rewardList.length) rewardList = settings.rewards

    paginated = paginated.map(raw => {
        let data = raw
        let found = guildMembers.find(g => g.id == data.id)
        if (found) data = Object.assign(data, found)
        else data.missing = true
        return data
    })

    // if logged in, show level info
    let userLevel = { noLogin: true }
    if (loggedIn) {
        let foundInPage = paginated.find(x => x.id == userInfo.id && !x.missing)
        if (foundInPage) userLevel = foundInPage
        else {
            let foundAsMember = guildMembers.find(x => x.id == userInfo.id)
            if (!foundAsMember && isInGuild) foundAsMember = {
                partial: true, id: userInfo.id, username: userInfo.username, displayName: userInfo.global_name,
                discriminator: userInfo.discriminator || "0", color: "#" + (userInfo.accent_color || 0xffffff).toString(16),
                avatar: `https://cdn.discordapp.com/avatars/${userInfo.id}/${userInfo.avatar}`, roles: []
            }
            if (foundUser && foundAsMember) userLevel = Object.assign(foundUser, foundAsMember)
            else userLevel = { missing: true, debug: { member: guildMembers.find(x => x.id == userInfo.id)?.id || "-", user: foundUser?.id || "-", info: userInfo?.id || "-" } }
        }

        userLevel.banner = userInfo.banner ? `https://cdn.discordapp.com/banners/${userInfo.id}/${userInfo.banner}.${userInfo.banner.startsWith("a_") ? "gif" : "png"}?size=600` : null
        userLevel.accentColor = userInfo.accent_color != null ? `#${userInfo.accent_color.toString(16).padStart(6, "0")}` : null
    }
    if (userLevel.partial) delete userLevel.missing

    // *almost* all settings
    let importantSettings = {
        enabled: settings.enabled,
        gain: settings.gain,
        curve: settings.curve, rounding: settings.rounding,
        multipliers: { roles: settings.multipliers.roles, rolePriority: settings.multipliers.rolePriority },
        leaderboard: settings.leaderboard,
        rewards: rewardList,
        rankCard: settings.rankCard,
        maxLevel: settings.maxLevel
    }

    if (settings.hideMultipliers) {
        importantSettings.hideMultipliers = true
        importantSettings.multipliers.roles = []
    }

    guildData.server.totalRanked = xpArray.length
    guildData.server.totalMessages = Object.values(data.users || {}).reduce((sum, user) => sum + (Number(user?.messages) || 0), 0)
    if (xpArray.length < trueTotalXP) guildData.server.totalPartial = true

    if (loggedIn && userLevel && !userLevel.noLogin) {
        const storedUser = data.users?.[userInfo.id] || {}
        // Reset lógico: marcador por usuario manda, de fallback el global.
        // Así se muestra 0 aunque el scheduler/lazy aún no haya flipeado.
        // Misma lógica que effectiveMessages() de las vistas del top.
        userLevel.records = storedUser.records || {}
        userLevel.messages = Number(storedUser.messages) || 0
        userLevel.monthlyMessages = effectiveMessages(storedUser, "monthly", pkCtx)
        userLevel.dailyMessages = effectiveMessages(storedUser, "daily", pkCtx)
        userLevel.reactionsSent = Number(storedUser.reactionsSent) || 0
        userLevel.reactionsReceived = Number(storedUser.reactionsReceived) || 0
        userLevel.countingSent = Number(storedUser.countingSent) || 0
        userLevel.pokemonCaught = Number(storedUser.pokemonCaught) || 0
        userLevel.coinsMax = Number(storedUser.coinsMax) || 0
        userLevel.voiceMinutes = Number(storedUser.voiceMinutes) || 0
        userLevel.streak = storedUser.streak || 0
    }

    return res.send({
        guild: guildData.server,
        user: userLevel,
        leaderboard: paginated,
        settings: importantSettings,
        roles: guildData.roles,
        records: webRecords(userLevel.records),
        moderator: isMod,
        hiddenMembers,
        pageInfo: { page, pageCount, pageSize },
        sort: { key: sortKey, label: sortView.label, unit: sortView.unit || "" },
    })
})

const rankStyleRoute = require('./routes/rank_style')(client, getDiscordInfo)
app.get('/api/rankStyle', rankStyleRoute)
app.post('/api/rankStyle', rankStyleRoute)

app.post("/api/editXP", async function(req, res) {
    if (typeof req.body != "object") return res.apiError("Invalid  data!");

    let guildID = req.body.guildID
    if (!guildID) return res.apiError("No guild ID!");

    let [user, guilds] = await getDiscordInfo(req)
    if (!user || !guilds) return res.apiError("Not logged in!")

    let foundGuild = guilds.find(x => x.id == guildID)
    if (!foundGuild) return res.apiError("Not in server!")

    let canManage = canManageServer(foundGuild)
    if (!canManage) return res.apiError("Manage server permission required!")

    let newXP = Math.round(req.body.xp)
    if (!newXP && newXP !== 0) return res.apiError("Invalid XP amount!")
    newXP = tools.clamp(newXP, 0, (1e16 - 1))

    let foundXP = await client.db.fetch(guildID, [`users.${req.body.user}`])
    if (!foundXP?.users || !foundXP.users[req.body.user]) return res.apiError("This user isn't ranked!")

    client.db.update(guildID, { $set: { [`users.${req.body.user}.xp`]: newXP } }).exec().then(() => res.end("cool and good"))
    .catch(() => res.apiError("Unknown error!"));
})

app.post("/api/leaderboardHide", async function(req, res) {
    if (typeof req.body != "object") return res.apiError("Invalid  data!");

    let guildID = req.body.guildID
    if (!guildID) return res.apiError("No guild ID!");

    let [user, guilds] = await getDiscordInfo(req)
    if (!user || !guilds) return res.apiError("Not logged in!")

    let foundGuild = guilds.find(x => x.id == guildID)
    if (!foundGuild) return res.apiError("Not in server!")

    let canManage = canManageServer(foundGuild)
    if (!canManage) return res.apiError("Manage server permission required!")

    let setHide = notFalse(req.body.hide)

    let foundXP = await client.db.fetch(guildID, [`users.${req.body.user}`])
    if (!foundXP?.users || !foundXP.users[req.body.user]) return res.apiError("This user isn't ranked!")

    client.db.update(guildID, { $set: { [`users.${req.body.user}.hidden`]: setHide } }).exec().then(() => res.end("cool and good"))
    .catch(() => res.apiError("Unknown error!"));
})

app.get("/api/xp/:id", cors(), async function(req, res) {
    let guildID = req.params.id
    let data = await client.db.fetch(guildID)
    if (!data) return res.apiError("Invalid server!");

    let [user, guilds] = await getDiscordInfo(req)
    if (!user || !guilds) return res.apiError("Not logged in!")

    let force = tools.isDev(user)

    let foundGuild = guilds.find(x => x.id == guildID)
    if (!foundGuild && !force) return res.apiError("Not in server!")

    let canManage = canManageServer(foundGuild)
    if (!canManage && !force) return res.apiError("Manage server permission required!")

    let xpList = tools.xpObjToArray(data.users || []).sort((a, b) => b.xp - a.xp)
    
    let format = (req.query.format || "").toLowerCase()

    switch (format) {

        case "txt": // plain text
            return res.send(xpList.map(x => `${x.id} - ${x.xp}`).join("\n"))

        case "csv": // spreadsheet
            let header = "ID,Total XP\n"
            return res.send(header + xpList.map(x => `${x.id},${x.xp}`).join("\n"))
        
        case "everything": // full data
            return res.send({ settings: data.settings, users: data.users })
            
        default: // xp json
            return res.send(`[\n${xpList.map(x => `\t{ "id": "${x.id}", "xp": ${x.xp} },`).join("\n").slice(0, -1)}\n]`)
    }
})



// ========================================================================= \\
// ======= WELCOME TO THE DISCORD AUTHORIZATION SECTION OF THE CODE! ======= \\
// ========================================================================= \\

/* STEP 1
The client visits this URL, which takes them to a Discord authorization page
By authorizing, they give permission for us to view basic info and see what servers they're in (identify + guilds) */
// Destino tras el login (p. ej. el drop que se iba a reclamar). Solo rutas
// relativas internas, para que no sea un open redirect.
function safeNext(value) {
    value = String(value || "")
    if (!/^\/(?!\/)[\w\-\/?=&.%]*$/.test(value) || value.length > 200) return ""
    return value
}

// Dominio padre compartido entre la web y el subdominio de drops, para que
// la cookie de sesión valga en ambos.
function sharedCookieDomain() {
    const dropsHost = Drops.dropsHostname()
    if (!dropsHost) return undefined
    let siteHost
    try { siteHost = new URL(siteURL).hostname } catch { return undefined }
    const a = siteHost.split(".").reverse(), b = dropsHost.split(".").reverse()
    const common = []
    for (let i = 0; i < Math.min(a.length, b.length) && a[i] === b[i]; i++) common.push(a[i])
    return common.length >= 2 ? "." + common.reverse().join(".") : undefined
}

app.get("/discord", function(req, res) {
    const next = safeNext(req.query.next)
    if (!next) return res.redirect(discord_auth)
    return res.redirect(discord_auth + "&state=" + Buffer.from(next).toString("base64url"))
})

/* STEP 2
After authorizing, Discord redirects them to /auth over on our end, with a few secret codes that we can use
Think of these codes as a parent signed permission slip for us to get the data they authorized for */ 
app.get("/auth", async function(req, res) {

    // if they actually authorized, there will be a code here
    if (req.query.code && req.query.code.length > 10) { 

        // prove we're allowed to do this
        let authCreds = Buffer.from(`${process.env.DISCORD_ID}:${process.env.DISCORD_SECRET}`).toString('base64');

        // make a request to the discord token endpoint, to show that the code is in the right hands
        // tried using rest for this but ran into issues, oh well
        fetch(discordAPI + "oauth2/token", {
            method: "POST",
            headers: {
                "Authorization": `Basic ${authCreds}`,
                "Content-type": "application/x-www-form-urlencoded"
            },
            body: new URLSearchParams({
                grant_type: 'authorization_code',
                code: req.query.code,
                redirect_uri: siteURL + "/auth"
            })
        }).then(x => x.json()).then(data => {
            if (data["error"]) return sendRedirect(res, "/"); // if discord sends an error (fake code, etc)
            else return storeAuthToken(res, data, decodeNext(req.query.state)) // if we reach here, it means the code was valid! on to step 3!
        }).catch(e => { console.error(e); sendRedirect(res, "/?authorized") })
    }
    
    // if there's no code, do nothing
    else sendRedirect(res, "/?authorized");
})

/* STEP 3
Discord gave us the codes we need to get their private information, let's goooo!
Now it gets stored in the database for a week, and we give the client our own made up token so we know when it's them */ 
function decodeNext(state) {
    try { return safeNext(Buffer.from(String(state || ""), "base64url").toString()) } catch { return "" }
}

function storeAuthToken(res, tokens, next) {
    // id de sesión aleatorio criptográfico (antes se armaba con Math.random + la hora)
    let randomID = require("crypto").randomBytes(32).toString("hex")
    let expiration = Date.now() + (1000 * tokens.expires_in) // when the token expires (one week)
    authDB.delete({ expires: { $lt: Date.now() } }).then(() => {}) // clear expired tokens
    authDB.create({ _id: randomID, access_token: tokens.access_token, refresh_token: tokens.refresh_token, expires: expiration }).then((data) => {
        // Evita que una cookie host-only antigua de niveles.tscommunity.es
        // prevalezca sobre la cookie compartida al volver desde drops.
        res.clearCookie("polaris")
        res.cookie("polaris", randomID, {
            expires: new Date(expiration),
            domain: sharedCookieDomain(),
            httpOnly: true,
            sameSite: "lax",
            secure: String(siteURL).startsWith("https://"),
        });
        if (next) { // vuelve a donde estaba (p. ej. el drop), en el subdominio de drops si es una ruta de drop
            const dropsHost = Drops.dropsHostname()
            // Ruta completa o corta del subdominio. Así el login vuelve al
            // drop en el dominio correcto y sí se reclama.
            if (next.startsWith(Christmas.path + "?dia=") && /^(?:[1-9]|1[0-4])$/.test(next.slice(Christmas.path.length + 5))) {
                return sendRedirect(res, Christmas.base + next.slice(Christmas.path.length))
            }
            if (next === Christmas.path) return sendRedirect(res, Christmas.base)
            return sendRedirect(res, Drops.isDropWebPath(next) && dropsHost ? `https://${dropsHost}${next}` : next)
        }
        sendRedirect(res, "/?authorized") // sweet, back to the homepage
    }).catch((e) => { console.error(e); sendRedirect(res, "/") })
}

/* STEP 4
Everything's in place, so now we can make requests using the token!
But first we need a way to check if the client's token matches up with the one on our server
Also, "token" no longer sounds like a word to me */
let tokenCache = {} // cache tokens to speed things up a little
async function getDiscordToken(token) {
    if (!token) return null
    let foundCache = tokenCache[token] // check the cache for the token stuff
    if (foundCache && foundCache.expires > Date.now()) return foundCache // if it exists, send that instead of checking the database
    return await authDB.fetch(token).then(data => { // otherwise, check the database
        if (data && data.access_token && data.expires > Date.now()) { // if a token was found, cache and return it
            tokenCache[token] = data
            return data
        }
        else return null // if no token was found, return nothing
    }).catch(e => null)
}

/* STEP 5
Now we can make requests to Discord to get the client's stuff! */
let discordCache = {} // cache data to prevent rate limits
const discordUserCache = require('./classes/AsyncCache')({ ttl: 60000 })
let discordPending = {} // sesión -> consulta a Discord en curso

// Limpieza: ninguna de las dos cachés se vaciaba nunca y crecían sin parar.
setInterval(() => {
    const now = Date.now()
    for (const k of Object.keys(discordCache)) if (discordCache[k].expires < now) delete discordCache[k]
    for (const k of Object.keys(tokenCache)) if (tokenCache[k].expires < now) delete tokenCache[k]
}, 60 * 1000).unref()

async function getDiscordInfo(req, userOnly, singleGuildLookup = false) {
    let token = await getDiscordToken(sessionId(req)) // get discord's tokens using the token in their cookies
    if (!token) return userOnly ? null : [null, null]

    // La clave tiene que ser un string único por sesión. Antes era el propio objeto
    // `token`, que como clave de un objeto se convierte en texto ("[object Object]").
    let cacheKey = token.access_token
    let foundData = discordCache[cacheKey] // check for cached data
    if (foundData && Date.now() <= foundData.expires) return userOnly ? foundData.data[0] : foundData.data
    // Identity-only requests must not wait for guild pagination.
    if (userOnly) return discordUserCache.get(cacheKey, () => fetchDiscordInfo(token, false, true))
    // Si ya hay una consulta a Discord en marcha para esta sesión, se espera a esa en vez de repetirla
    if (!singleGuildLookup && discordPending[cacheKey]) {
        let shared = await discordPending[cacheKey]
        return userOnly ? (shared && shared[0]) || null : shared
    }
    if (!singleGuildLookup && !userOnly) {
        let resolveShared
        discordPending[cacheKey] = new Promise(r => { resolveShared = r })
        try {
            let result = await fetchDiscordInfo(token, false)
            resolveShared(result)
            return result
        } finally { delete discordPending[cacheKey] }
    }
    return fetchDiscordInfo(token, singleGuildLookup, userOnly)
}

async function fetchDiscordInfo(token, singleGuildLookup, userOnly) {
    let cacheKey = token.access_token

    // the two things the client authorized - user data and guilds. this is all we need
    let options = { auth: false, headers: { authorization: `Bearer ${token.access_token}` } };
    let userPromise = rest.get("/users/@me", options).catch(e => null)
    if (userOnly) return await userPromise || null

    // /users/@me/guilds is paginated (200 max per request), so keep paging until we run out
    // otherwise users in 200+ servers can be missing from this list, breaking their mod/owner status
    let guilds = []
    let guildLimit = singleGuildLookup ? 2 : 200
    let pagePromise = rest.get(`/users/@me/guilds?limit=${guildLimit}`, options).catch(e => null)
    let [userData, page] = await Promise.all([userPromise, pagePromise])
    let after = null
    while (true) {
        if (!page || page.message || !Array.isArray(page)) { guilds = page; break } // propagate error as-is
        guilds = guilds.concat(page)
        if (singleGuildLookup || page.length < 200 || guilds.length >= 2000) break // one page is enough to know whether there is exactly one guild
        after = page[page.length - 1].id
        page = await rest.get(`/users/@me/guilds?limit=200&after=${after}`, options).catch(e => null)
    }

    if (!userData || !guilds || userData.message || guilds.message || !userData.id) return [null, null] // if discord sends error
    let discordRes = [userData, guilds] // return this as an array, so we can do "let [userData, guilds]"
    // 5 min: tus servidores y permisos casi nunca cambian, y cada consulta a Discord tarda 300-700 ms
    if (!singleGuildLookup) discordCache[cacheKey] = {data: discordRes, expires: Date.now() + 5 * 60 * 1000}
    return discordRes
}

/* STEP 6
If the client wants to log out, we should probably respect that and delete their stuff */
async function endSession(req, res) {
    const sessionID = sessionId(req)
    const token = await getDiscordToken(sessionID)

    // La cookie es de .tscommunity.es: para borrarla hay que repetir el dominio.
    res.clearCookie("polaris", { domain: sharedCookieDomain() })
    res.clearCookie("polaris") // por si quedó alguna antigua sin dominio
    if (!sessionID || !token) return

    // La sesión deja de valer también en el servidor, no solo en el navegador.
    delete tokenCache[sessionID]
    delete discordCache[token.access_token]
    discordUserCache.delete(token.access_token)
    await authDB.delete({ _id: sessionID })

    fetch(discordAPI + "oauth2/token/revoke", {
        method: "POST",
        headers: { "Content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            client_id: process.env.DISCORD_ID,
            client_secret: process.env.DISCORD_SECRET,
            token: token.access_token
        })
    }).catch(console.error)

}

app.get("/logout", async function(req, res) {
    await endSession(req, res)
    return sendRedirect(res, "/") // return home
})

// ========================================================================= \\
// ===== OK BYE THAT'S ALL THE AUTHORIZATION CODE HOPE IT DOESN'T SUCK ===== \\
// ========================================================================= \\

app.get("/api", function(req, res) { res.send("ඞ") })

// Un /CODE suelto (6-12 alfanuméricos): drop del servidor principal. Se
// acepta tanto en el subdominio de drops como en la web principal (si un
// enlace corto acaba aquí, igualmente se reclama en vez de dar 404). Va al
// final para no pisar ninguna ruta fija (/rank, /logout…).
app.get("/:code([A-Za-z0-9]{6,12})", function(req, res, next) {
    // Rutas fijas que pueden no existir según config (support/changelog) no
    // son códigos de drop aunque tengan la misma longitud.
    if (/^(support|changelog|servers|logout|discord|auth|easteregg|api)$/i.test(req.params.code)) return next()
    req.params.guild = Drops.MAIN_GUILD_ID
    return dropRateLimit(req, res, () => handleDropClaim(req, res))
})

app.get("*", function(req, res) { res.status(404); sendPage(res, "404", "/404") })

app.use(function (err, req, res, next) {
    if (err && err.message == "Response timeout") res.status(500).send({ apiError: true, internalError: true, message: 'Internal server error! (Timed out)'})
    else {
        console.warn(err)
        res.status(500).send({ apiError: true, internalError: true, message: `Internal server error! (${err.message})`})
    }
})

process.on('uncaughtException', (e) => { console.warn(e) });
process.on('unhandledRejection', (e, p) => { console.warn(e) });

// Solo en local: nginx es el único que debe poder hablar con el bot.
// (Si el bot corre en Docker, quita "127.0.0.1" y cierra el puerto en el firewall.)
app.listen(auth.serverPort, "127.0.0.1", () => setTimeout(refreshHomeTop, 16000) && console.log(`Web server online at http://127.0.0.1:${auth.serverPort} (${+process.uptime().toFixed(2)} secs)`));

}
