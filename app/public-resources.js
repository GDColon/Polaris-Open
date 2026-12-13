const { base } = require('./page-meta')
const { TOP_VIEWS } = require('../classes/WebLeaderboard')
const { createPublicData, PublicError } = require('./public-data')
const { indexDocument, fullDocument, ranksText, leaderboardText, memberText } = require('./llms-document')

function validateQuery(query, allowed) {
    const functional = Object.create(null)
    for (const [key, value] of Object.entries(query)) {
        // Tracking is metadata only. Drop it before reading any functional
        // parameters, so it cannot change results, links or data-cache keys.
        const tracking = /^utm_[a-z0-9_]+$/i.test(key)
        if (tracking && (typeof value === 'string' || (Array.isArray(value) && value.every(item => typeof item === 'string')))) continue
        if (!allowed.includes(key) || typeof value !== 'string') {
            throw new PublicError(400, 'invalid_query', 'Parámetros desconocidos, repetidos o no válidos.')
        }
        functional[key] = value
    }
    return functional
}

function integer(value, fallback, max) {
    if (value === undefined) return fallback
    if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) > max) {
        throw new PublicError(400, 'invalid_query', `Se requiere un entero entre 1 y ${max}.`)
    }
    return Number(value)
}

function registerPublicResources(app, dependencies) {
    const data = createPublicData(dependencies)
    const index = indexDocument()
    const headers = res => res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Link: `<${base}/llms.txt>; rel="describedby"` })
    const handle = action => async (req, res) => {
        headers(res)
        try { await action(req, res) }
        catch (error) {
            // Do not leak driver errors, connection strings or stack traces.
            const known = error instanceof PublicError
            const status = known ? error.status : 503
            const payload = { code: known ? error.code : 'unavailable', message: known ? error.message : 'Datos temporalmente no disponibles.' }
            if (status === 503) res.set('Retry-After', '30')
            res.status(status)
            if (req.path.endsWith('.txt')) res.type('text/plain').send(`${payload.code}: ${payload.message}\n`)
            else res.json({ error: payload })
        }
    }

    app.get('/llms.txt', handle(async (req, res) => {
        validateQuery(req.query, [])
        res.set('Cache-Control', 'public, max-age=3600').type('text/plain').send(index)
    }))
    app.get('/llms-full.txt', handle(async (req, res) => {
        validateQuery(req.query, [])
        res.type('text/plain').send(fullDocument(await data.documentation()))
    }))

    app.get('/ai/ranks.:format(json|txt)', handle(async (req, res) => {
        validateQuery(req.query, [])
        const result = await data.rankGuide()
        if (req.params.format === 'txt') res.type('text/plain').send(ranksText(result))
        else res.json(result)
    }))

    app.get('/ai/leaderboard.:format(json|txt)', handle(async (req, res) => {
        const query = validateQuery(req.query, ['sort', 'page', 'limit'])
        const sort = query.sort ?? 'xp'
        if (!Object.hasOwn(TOP_VIEWS, sort)) throw new PublicError(400, 'invalid_sort', 'Métrica desconocida. Consulta /llms-full.txt.')
        const result = await data.leaderboard({ sort, page: integer(query.page, 1, 1000000), limit: integer(query.limit, 10, 25) })
        res.set('X-Robots-Tag', 'noindex, follow')
        if (req.params.format === 'txt') res.type('text/plain').send(leaderboardText(result))
        else res.json(result)
    }))

    app.get('/ai/members/:id.:format(json|txt)', handle(async (req, res) => {
        validateQuery(req.query, [])
        if (!/^\d{10,30}$/.test(req.params.id)) throw new PublicError(400, 'invalid_id', 'Se requiere un ID numérico de Discord (10–30 dígitos).')
        const result = await data.member(req.params.id)
        res.set('X-Robots-Tag', 'noindex, follow')
        if (req.params.format === 'txt') res.type('text/plain').send(memberText(result))
        else res.json(result)
    }))

    app.use('/ai', (req, res) => {
        headers(res)
        res.status(req.method === 'GET' || req.method === 'HEAD' ? 404 : 405)
        if (res.statusCode === 405) res.set('Allow', 'GET, HEAD')
        res.json({ error: { code: 'not_found', message: 'Recurso público no disponible. Consulta /llms.txt.' } })
    })

    return data // Reuse the same privacy policy and caches when rendering HTML.
}

module.exports = { registerPublicResources }
