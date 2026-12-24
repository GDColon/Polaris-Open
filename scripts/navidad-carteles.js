// Herramienta opcional de diseño. Ejecutar con Playwright y Chromium en desarrollo.
// Los carteles se distribuyen en el repositorio. El bot no ejecuta un navegador.
const { chromium } = require('playwright')
const { writeFileSync, readFileSync } = require('node:fs')
const { join } = require('node:path')
const { settings } = require('../classes/ChristmasCalendar')
const { poster } = require('../classes/ChristmasReminders')
const { escapeHtml } = require('../app/page-meta')

const output = join(__dirname, '../assets/navidad')
function asset(path) {
    const mime = { woff2: 'font/woff2', svg: 'image/svg+xml', png: 'image/png' }[path.split('.').pop()]
    return `data:${mime};base64,${readFileSync(join(__dirname, '../app/assets', path), 'base64')}`
}

function render(day) {
    const { color, prizes, art } = poster(day)
    const box = { azul: 'azul', verde: 'verde', morado: 'rosa', oro: 'oro', rojo: 'rojo' }[art]
    const icon = asset('navidad/' + (box ? box + '.png' : art + '.svg'))
    const accent = '#' + color.toString(16).padStart(6, '0')
    const rewards = prizes.map(label => {
        const image = / monedas?$/.test(label) ? 'navidad/moneda.png' : label.endsWith(' XP') ? 'icons/xp.png' : ''
        return `<span>${image ? `<img src="${asset(image)}">` : ''}${escapeHtml(label)}</span>`
    }).join('')
    return `<!doctype html><meta charset="utf-8"><style>
    @font-face{font-family:Lilita;src:url(${asset('fonts/lilita-one-latin-400-normal.woff2')})}
    @font-face{font-family:Inter;src:url(${asset('fonts/inter-latin-wght-normal.woff2')})}
    body{margin:0;color:white;background:#091335 url(${asset('navidad/valle.svg')}) center/cover;
        display:flex;align-items:center;height:100vh;overflow:hidden;font-family:Lilita}
    main{isolation:isolate;width:100%;height:100%;display:flex;flex-direction:column;justify-content:center;
        padding-left:52px;background:linear-gradient(100deg,#0b164eef 2%,#102467db 47%,#1224560d 80%)}
    aside{position:absolute;right:4%;top:10%;width:30%;height:80%;display:grid;place-items:center}
    aside:before,aside:after{content:'';position:absolute;inset:-40%;z-index:-1;
        background:radial-gradient(${accent} 4%,${accent}a8 27%,transparent 68%)}
    aside:after{background:repeating-conic-gradient(from 25deg,#fff5 0deg 12deg,transparent 12deg 36deg);
        mask-image:radial-gradient(#000 14%,transparent 67%)}
    aside img{position:absolute;width:92%;height:90%;object-fit:contain;transform:rotate(8deg);filter:drop-shadow(0 11px 1px #0f103651)}
    b{font:900 29px Inter;letter-spacing:3px;text-transform:uppercase;color:#fff;text-shadow:0 2px 3px #0b1339}
    i{display:inline-block;font-style:normal;background:${accent};border-radius:8px;
        padding:5px 13px;color:#0b1339;text-shadow:none;margin-right:12px;letter-spacing:1px}
    h1{font:400 ${day.title.length > 14 ? 78 : 92}px/1 Lilita;letter-spacing:-1px;margin:12px 0 23px;
        -webkit-text-stroke:9px #0a1136;paint-order:stroke fill;text-shadow:0 8px #0a1136}
    footer,span{display:flex;align-items:center;gap:12px}footer{flex-wrap:wrap;width:720px}
    span{background:#071337de;border-radius:17px;border:2px solid #b2d8ff66;padding:9px 18px;font-size:${prizes.length > 2 ? 33 : 42}px}
    span img{width:1.04em;height:1.04em;object-fit:contain}
    </style><main><aside><img src="${icon}"></aside>
    <b><i>${day.date}</i> Regalo del día</b><h1>${escapeHtml(day.title)}</h1>
    <footer>${rewards}</footer></main>`
}

async function generate() {
    const browser = await chromium.launch()
    const files = {}
    try {
        const page = await browser.newPage({ viewport: { width: 1120, height: 396 } })
        for (const day of settings().days) {
            const { alt, art } = poster(day)
            await page.setContent(render(day))
            await page.evaluate(() => document.fonts.ready)
            await page.screenshot({ path: join(output, 'calendario-' + day.id + '.jpg'), quality: 92 })
            files[day.id] = { alt, art }
        }
        writeFileSync(join(output, 'carteles.json'), JSON.stringify(files, null, 2) + '\n')
    } finally { await browser.close() }
}

generate().catch(error => { console.error(error); process.exitCode = 1 })
