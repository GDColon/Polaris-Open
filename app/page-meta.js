const base = 'https://niveles.tscommunity.es'
const brand = 'TS Community Brawl'
const image = base + '/assets/og-niveles.png?v=1'
const routes = {
    '/': ['Sistema de niveles de Discord', 'Consulta la clasificación de TS Community Brawl y descubre cómo ganar experiencia, subir de nivel y desbloquear roles en Discord.'],
    '/clasificacion': ['Clasificación de XP y actividad', 'Compara experiencia, mensajes y actividad en la clasificación del servidor de Discord de TS Community Brawl.'],
    '/rango': ['Tu rango y tarjeta de nivel', 'Descubre cómo funciona la tarjeta de rango y consulta tu nivel, posición y progreso de XP al iniciar sesión con Discord.'],
    '/recompensas': ['Recompensas por nivel', 'Descubre los roles del servidor de Discord que puedes desbloquear al ganar experiencia en TS Community Brawl.'],
    '/niveles': ['Niveles y experiencia necesaria', 'Consulta los niveles de TS Community Brawl y la experiencia que necesitas para alcanzar el siguiente rango.'],
    '/records': ['Récords y retos del servidor', 'Explora los retos de actividad de la comunidad y consulta tus mejores marcas al acceder con Discord.']
}
const privateRoutes = {
    '/ajustes': ['Ajustes', 'Panel de gestión del sistema de niveles de TS Community Brawl.'],
    '/404': ['Página no encontrada', 'La página solicitada no está disponible.']
}

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[char])
}

function renderPageMeta({ title, description, url, index = false }) {
    const name = escapeHtml(title + ' - ' + brand)
    const summary = escapeHtml(description)
    const canonical = escapeHtml(url)
    return [
        '<title>' + name + '</title>',
        '<meta name="description" content="' + summary + '">',
        '<meta name="robots" content="' + (index ? 'index, follow, max-image-preview:large' : 'noindex, nofollow') + '">',
        index ? '<link rel="canonical" href="' + canonical + '">\n    <link rel="sitemap" type="application/xml" href="/sitemap.xml">\n    <link rel="alternate" type="text/plain" href="' + base + '/llms-full.txt" title="Guía pública de niveles y XP para IA">' : '',
        '<meta property="og:type" content="website">',
        '<meta property="og:locale" content="es_ES">',
        '<meta property="og:site_name" content="Niveles de TS Community Brawl">',
        '<meta property="og:title" content="' + name + '">',
        '<meta property="og:description" content="' + summary + '">',
        '<meta property="og:url" content="' + canonical + '">',
        '<meta property="og:image" content="' + image + '">',
        '<meta property="og:image:width" content="1200">',
        '<meta property="og:image:height" content="630">',
        '<meta property="og:image:alt" content="Sistema de niveles de ' + brand + '">',
        '<meta name="twitter:card" content="summary_large_image">',
        '<meta name="twitter:title" content="' + name + '">',
        '<meta name="twitter:description" content="' + summary + '">',
        '<meta name="twitter:image" content="' + image + '">',
        index ? '<script type="application/ld+json" id="levels-schema">' + JSON.stringify({
            '@context':'https://schema.org','@graph':[
                {'@type':'WebSite','@id':base+'/#website',name:'Niveles de TS Community Brawl',url:base+'/',inLanguage:'es',publisher:{'@id':'https://tscommunity.es/#organization'}},
                {'@type':'WebPage',name:title,url,description,inLanguage:'es',isPartOf:{'@id':base+'/#website'}}
            ]
        }).replace(/</g,'\\u003c') + '</script>' : '',
    ].join('\n    ')
}

function applyPageMeta(html, options) {
    return html.replace(/<title>[^<]*<\/title>|<meta (?:name|property)="(?:description|robots|og:[^"]+|twitter:[^"]+)"[^>]*>|<link rel="canonical"[^>]*>/g, '')
        .replace('</head>', () => renderPageMeta(options) + '\n</head>')
}

function withPageMeta(html, path) {
    const [title,description] = routes[path] || privateRoutes[path]
    const head = applyPageMeta(html,{title,description,url:base+path,index:Object.hasOwn(routes,path)})
    return head.replace('<!--levels-navigation-->', () => '<script type="application/json" id="levels-navigation">'+JSON.stringify(routes).replace(/</g,'\\u003c')+'</script>')
        .replace('<!--levels-heading-->', () => escapeHtml(title))
        .replace('<!--levels-summary-->', () => escapeHtml(description))
}

function registerSearchRoutes(app) {
    app.get('/robots.txt', (_req,res) => res.type('text/plain').send('User-agent: *\nAllow: /\nSitemap: '+base+'/sitemap.xml\n# AI documentation: '+base+'/llms.txt\n'))
    app.get('/sitemap.xml', (_req,res) => res.type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
        Object.keys(routes).map(path=>'<url><loc>'+base+path+'</loc></url>').join('')+'</urlset>\n'))
}
module.exports = { base, escapeHtml, renderPageMeta, applyPageMeta, withPageMeta, registerSearchRoutes, routes }
