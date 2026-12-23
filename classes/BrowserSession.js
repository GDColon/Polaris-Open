const { parse } = require('cookie')
const { createHmac, randomBytes, timingSafeEqual } = require('node:crypto')
const { siteURL, dropsHostname } = require('../config.json')
const secret = randomBytes(32)
const site = new URL(siteURL)
const hosts = new Map([[site.hostname, site.origin]])
if (dropsHostname) hosts.set(dropsHostname, 'https://' + dropsHostname)

function sessionId(req) {
    return parse(req.headers.cookie || '').polaris
}

// Internal staff routes authenticate separately and are mounted before this guard.
// Only same-origin browser requests may change state with a Discord session.
function csrfGuard(req, res, next) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
    const expected = hosts.get(req.hostname)
    const source = req.get('Sec-Fetch-Site')
    if (!expected || req.get('Origin') !== expected || (source && source !== 'same-origin')) {
        return res.status(403).json({ result: 'origin' })
    }
    return next()
}

// The calendar also requires a token bound to the opaque login session.
// Never expose the session ID or the Discord access token to the page.
function calendarToken(req) {
    const id = sessionId(req)
    return id ? createHmac('sha256', secret).update('navidad:' + id).digest('hex') : ''
}
function verifyCalendarToken(req) {
    const expected = calendarToken(req)
    const token = req.get('X-CSRF-Token') || ''
    return !!expected && /^[0-9a-f]{64}$/.test(token) && timingSafeEqual(Buffer.from(token), Buffer.from(expected))
}
module.exports = { csrfGuard, sessionId, calendarToken, verifyCalendarToken }
