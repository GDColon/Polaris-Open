const { base, escapeHtml } = require('./page-meta')
const { TOP_VIEWS } = require('../classes/WebLeaderboard')
const { leaderboardText } = require('./llms-document')

const links = `<p><a href="${base}/ai/leaderboard.txt?sort=xp&amp;limit=10">Top de XP en texto</a> · <a href="${base}/ai/leaderboard.txt?sort=pokemonCaught&amp;limit=10">Top de Pokémon capturados</a> · <a href="${base}/ai/ranks.txt">Rangos y multiplicadores</a> · <a href="${base}/llms-full.txt">Guía y records públicos</a></p>`

// Every visitor gets the same public projection, including readers without JS.
// No extra database, full export, user-agent branch or rendered-data cache.
module.exports = function createPublicHtml(data) {
    function unavailable(error) {
        return error?.status === 403 ? 'La clasificación no está disponible públicamente.'
            : 'No se pudo consultar la clasificación en este momento. Esto no significa que el servidor no tenga XP.'
    }

    return async function publicHtml(html, route, query = {}) {
        if (route === '/') {
            let rows
            try {
                const top = await data.leaderboard({ sort: 'xp', page: 1, limit: 5 })
                const maximum = Math.max(...top.members.map(member => member.xp), 1)
                rows = top.members.map((member, index) => `<li class="pos-${index + 1}" style="--p:${Math.round(member.xp / maximum * 100)}%; --i:${index}"><span class="rk">${member.rank}</span><img src="/assets/avatar.png" alt="" width="36" height="36"><span class="nm">${escapeHtml(member.displayName || 'Nombre no disponible')}</span><span class="lv">${member.xp} XP</span></li>`).join('')
                    || '<li class="homeTopEmpty">No hay entradas públicas en la clasificación.</li>'
            } catch (error) { rows = `<li class="homeTopEmpty">${escapeHtml(unavailable(error))}</li>` }
            return html.replace('<!--public-home-top-->', () => rows)
        }

        let content = '<p>Consulta los enlaces de datos públicos para ver cifras reales. Las vistas personales y de ejemplo requieren JavaScript y no describen a ningún miembro en esta página inicial.</p>'
        if (route === '/clasificacion') {
            const sort = typeof query.sort === 'string' && Object.hasOwn(TOP_VIEWS, query.sort) ? query.sort : 'xp'
            try {
                const top = await data.leaderboard({ sort, page: 1, limit: 10 })
                content = `<pre style="white-space:pre-wrap;overflow-wrap:anywhere">${escapeHtml(leaderboardText(top))}</pre><p><a href="${base}/ai/leaderboard.txt?sort=${sort}&amp;limit=10">Esta clasificación en texto</a></p>`
            } catch (error) { content = `<p>${escapeHtml(unavailable(error))}</p>` }
        }
        const section = `<section id="publicData" aria-label="Datos públicos sin JavaScript"><h2>Datos públicos de TS Community Brawl</h2>${content}${links}</section>`
        return html.replace('<!--public-data-->', () => section)
    }
}
