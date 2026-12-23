const Calendar = require('../classes/ChristmasCalendar')
const Missions = require('../classes/ChristmasMissions')
const { calendarToken, verifyCalendarToken } = require('../classes/BrowserSession')
const { createDropRateLimiter } = require('../app/celebration-page')
const page = require('../app/christmas-page')

module.exports = function register(app, client, getDiscordInfo, options = {}) {
    const cfg = options.config || Calendar.settings()
    const { path, base } = Calendar
    const limit = createDropRateLimiter({ max: 90 })
    const privatePage = (req, res, next) => {
        res.set('Cache-Control', 'private, no-store')
        res.set('X-Robots-Tag', 'noindex, nofollow')
        res.set('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
        next()
    }
    app.get('/navidad', (_, res) => res.redirect(base))
    app.get(path, privatePage, limit, async (req, res) => {
        if (req.hostname !== new URL(base).hostname) return res.redirect(base)
        const user = await getDiscordInfo(req, true)
        const model = await Calendar.state(client, cfg, user?.id, options.now?.())
        res.send(page({ ...model, csrf: user ? calendarToken(req) : '' }))
    })
    app.post([path + '/reclamar', path + '/saldo'], privatePage, limit, async (req, res) => {
        if (req.get('origin') !== new URL(base).origin || !req.is('application/json') || !verifyCalendarToken(req)) {
            return res.status(403).json({ result: 'csrf' })
        }
        const user = await getDiscordInfo(req, true)
        if (!user?.id) return res.status(401).json({ result: 'login' })
        try {
            if (req.path.endsWith('/saldo')) {
                if (!await (options.member || Calendar.member)(client, user.id)) return res.status(403).json({ result: 'member' })
                await Missions.refresh(client, cfg, user.id, (options.now || Date.now)(), options.read)
                return res.json({ result: 'updated' })
            }
            const result = await Calendar.claim(client, cfg, req.body?.day, user.id, options)
            return res.json({ result })
        } catch (error) {
            console.error('[navidad] Regalo', error.message)
            return res.status(503).json({ result: 'offline' })
        }
    })
}
