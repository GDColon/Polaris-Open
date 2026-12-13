const TOP_VIEWS = {
    xp: { label: "XP total", get: user => Number(user?.xp) || 0 },
    monthly: { label: "XP este mes", get: (user, ctx) => ctx.info ? effectiveMessages(user, 'monthly', ctx, 'monthlyXP') : Number(user?.monthlyXP) || 0 },
    daily: { label: "XP de hoy", get: (user, ctx) => ctx.info ? effectiveMessages(user, 'daily', ctx, 'dailyXP') : Number(user?.dailyXP) || 0 },
    messages: { label: "Mensajes", get: user => Number(user?.messages) || 0 },
    monthlyMessages: { label: "Mensajes este mes", get: (user, ctx) => effectiveMessages(user, "monthly", ctx) },
    dailyMessages: { label: "Mensajes de hoy", get: (user, ctx) => effectiveMessages(user, "daily", ctx) },
    voiceMinutes: { label: "Tiempo en voz", unit: "min en voz", get: user => Number(user?.voiceMinutes) || 0 },
    pokemonCaught: { label: "Poketwo", unit: "poketwo", get: user => Number(user?.pokemonCaught) || 0 },
    coinsMax: { label: "Monedas máximas", unit: "monedas", get: user => Number(user?.coinsMax) || 0 },
    reactionsSent: { label: "Reacciones enviadas", unit: "reacciones", get: user => Number(user?.reactionsSent) || 0 },
    reactionsReceived: { label: "Reacciones recibidas", unit: "reacciones", get: user => Number(user?.reactionsReceived) || 0 },
    countingSent: { label: "Números en counting", unit: "números", get: user => Number(user?.countingSent) || 0 },
    streak: { label: "Racha", unit: "días", get: user => typeof user?.streak === "object" ? Number(user?.streak?.current ?? user?.streak?.days) || 0 : Number(user?.streak) || 0 },
}

function periodContext() {
    const now = new Date()
    const today = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Europe/Madrid",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(now)
    const parts = new Intl.DateTimeFormat("en", {
        timeZone: "Europe/Madrid", year: "numeric", month: "2-digit",
    }).formatToParts(now)
    const v = Object.fromEntries(parts.map(p => [p.type, p.value]))
    return { today, month: `${v.year}-${v.month}` }
}

// Mensajes del mes/día "en vigor": 0 si el periodo del usuario ya pasó o si
// el server aún no marcó el suyo. Idéntico a la closure effective() del
// endpoint, pero con las fechas precalculadas para no pagar Intl en orden.
// XP uses the same reset rule; reuse the precomputed Madrid period instead of
// constructing an Intl formatter for every member in a monthly/daily ranking.
function effectiveMessages(userData, kind, ctx, field = kind + 'Messages') {
    try {
        if (kind === "daily") {
            if (userData?.dailyPeriod) {
                if (String(userData.dailyPeriod) !== ctx.today) return 0
            } else if (ctx.info?.dailyMessagesPeriod || ctx.info) {
                return 0
            }
            return Number(userData?.[field]) || 0
        }
        if (userData?.monthlyPeriod) {
            if (String(userData.monthlyPeriod) !== ctx.month) return 0
        } else if (ctx.info?.monthlyMessagesPeriod || ctx.info) {
            return 0
        }
        return Number(userData?.[field]) || 0
    } catch { return 0 }
}


// Shared ordering and rank numbers for all public web resources.
function rankedRows(data, sortKey = 'xp', ctx = { ...periodContext(), info: data.info }) {
    const sortView = TOP_VIEWS[sortKey]
    const statOf = user => Number(sortView.get(user, ctx)) || 0
    let rankCacheKey = `${sortKey}|${ctx.today}|${ctx.month}`
    let ranked = data.__ranked && data.__ranked[rankCacheKey]
    if (!ranked) {
        let rows = []
        Object.entries(data.users || {}).forEach(([id, u]) => {
            if (!id || !u || !u.xp || u.xp <= 0 || u.hidden) return
            rows.push({ id, xp: u.xp, statValue: statOf(u) })
        })
        rows.sort((a, b) => (b.statValue - a.statValue) || (b.xp - a.xp))
        rows.forEach((r, i) => { r.rank = i + 1 })
        ranked = rows
        Object.defineProperty(data, "__ranked", { value: data.__ranked || {}, enumerable: false, configurable: true })
        data.__ranked[rankCacheKey] = ranked
    }

    return ranked
}

module.exports = { TOP_VIEWS, periodContext, effectiveMessages, rankedRows }
