const Calendar = require('../classes/ChristmasCalendar')
const Missions = require('../classes/ChristmasMissions')
const { calendarToken, verifyCalendarToken } = require('../classes/BrowserSession')
const { createDropRateLimiter } = require('../app/celebration-page')
const page = require('../app/christmas-page')

function viewer(user) {
    if (!/^\d{17,20}$/.test(user?.id)) return null
    const index = /^[0-9]{4}$/.test(user.discriminator) && Number(user.discriminator)
        ? Number(user.discriminator) % 5 : Number((BigInt(user.id) >> 22n) % 6n)
    const avatar = /^(a_)?[a-f0-9]{32}$/.test(user.avatar)
        ? `avatars/${user.id}/${user.avatar}.png?size=128` : `embed/avatars/${index}.png`
    return { name: user.global_name || user.username || 'Discord', avatar: 'https://cdn.discordapp.com/' + avatar }
}

module.exports = function register(app, client, getDiscordInfo, options = {}) {
    const cfg = options.config || Calendar.settings()
    const { path, base } = Calendar
    const limit = createDropRateLimiter({ max: 90 })
    const privatePage = (req, res, next) => {
        res.set('Cache-Control', 'private, no-store')
        res.set('X-Robots-Tag', 'noindex, nofollow')
        res.set('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https://cdn.discordapp.com; frame-ancestors 'none'; base-uri 'none'")
        next()
    }
    app.get(['/navidad', '/calendario-navidad', '/misiones-de-navidad'], (req, res) => {
        const day = req.query.dia
        res.redirect(base + (typeof day === 'string' && /^(?:[1-9]|1[0-4])$/.test(day) ? '?dia=' + day : ''))
    })
    // Keep originals outside /assets. Ownership follows the receipt, even if the schedule changes.
    app.get(path + '/sticker/:day', privatePage, limit, async (req, res) => {
        const user = await getDiscordInfo(req, true)
        const day = cfg.days.find(d => String(d.id) === req.params.day)
        if (!user?.id || !day || (options.now || Date.now)() < day.open) return res.sendStatus(404)
        const receipt = await Missions.store(client).findOne({ _id: Calendar.payKey(day.id, user.id), status: 'paid' })
        const sticker = receipt?.prize?.sticker
        if (!Object.hasOwn(require('../classes/ChristmasRewards').stickers, sticker)) return res.sendStatus(404)
        return res.download(require('node:path').join(__dirname, '../assets/navidad', sticker + '.png'), 'TS-' + sticker + '.png')
    })
    app.get(path, privatePage, limit, async (req, res) => {
        if (req.hostname !== new URL(base).hostname) return res.redirect(base)
        const user = await getDiscordInfo(req, true)
        const model = await Calendar.state(client, cfg, user?.id, options.now?.())
        res.send(page({ ...model, viewer: viewer(user), csrf: user ? calendarToken(req) : '' }))
    })
    app.post([path + '/reclamar', path + '/saldo', path + '/comodin', path + '/logout'], privatePage, limit, async (req, res) => {
        if (req.get('origin') !== new URL(base).origin || !req.is('application/json') || !verifyCalendarToken(req)) {
            return res.status(403).json({ result: 'csrf' })
        }
        if (req.path.endsWith('/logout')) {
            await options.logout(req, res)
            return res.json({ result: 'logout' })
        }
        const user = await getDiscordInfo(req, true)
        if (!user?.id) return res.status(401).json({ result: 'login' })
        try {
            if (req.path.endsWith('/saldo')) {
                if (!await (options.member || Calendar.member)(client, user.id)) return res.status(403).json({ result: 'member' })
                await Missions.refresh(client, cfg, user.id, (options.now || Date.now)(), options.read)
                return res.json({ result: 'updated' })
            }
            const run = req.path.endsWith('/comodin') ? Calendar.useJoker : Calendar.claim
            const result = await run(client, cfg, req.body?.day, user.id, { ...options, task: req.body?.task })
            return res.json({ result })
        } catch (error) {
            console.error('[navidad] Regalo', error.message)
            return res.status(503).json({ result: 'offline' })
        }
    })
}
