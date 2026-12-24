const { join } = require('node:path')
const { readFileSync } = require('node:fs')
const { fmt } = require('./ChristmasMissions')

const festiveGold = 0xffd550
const colors = {
    verde: 0x55df74, azul: 0x469fff, morado: 0xd577ff, rojo: 0xff524b, oro: 0xffbf22,
    saco: festiveGold, arbol: festiveGold, reloj: festiveGold, fuegos: festiveGold,
    estrella: festiveGold, corona: festiveGold, inocentes: 0xaf65ff,
}
const boxes = { verde: 'verde', azul: 'azul', morado: 'rosa', rojo: 'rojo', oro: 'oro' }
const assets = join(__dirname, '../app/assets')
function poster(day) {
    const { coins, xp, roles, joker } = day.prize
    const prizes = day.art === 'inocentes' ? ['???'] : [
        coins && fmt(coins) + (coins === 1 ? ' moneda' : ' monedas'),
        xp && fmt(xp) + ' XP', ...roles.map(r => (r.key === 'elfo' ? '🧝 ' : '❄️ ') + r.name),
        day.prize.item && '😊 ' + day.prize.item.name, joker && '🃏 Comodín de Navidad',
    ].filter(Boolean)
    const goals = day.tasks.map(t => t.label).join('. ')
    const alt = `${day.date} - ${day.title}. ${goals}.` + (prizes.length ? ' Premio: ' + prizes.join(' + ') : '')
    return { alt, prizes, color: colors[day.art], art: day.art }
}

// Vector badges avoid depending on an emoji font on the bot host.
const badges = {
    '🧝': '<path fill="#ffb745" d="M7 25h34v18H7z"/><path fill="#ffcd9b" d="M9 24L1 20q0 12 9 13Q13 46 24 46T38 33q9-2 9-13l-9 4z"/><path fill="#37d890" d="M6 22Q14-1 35 6l9 8-9-1 6 9z"/><rect x="5" y="18" width="38" height="8" rx="4" fill="#ff4b59"/><circle fill="#ffdf4b" cx="43" cy="13" r="4"/><path stroke="#4e221c" stroke-linecap="round" stroke-width="3" d="M17 29v3m14-3v3m-12 5q5 6 10 0" fill="none"/>',
    '❄️': '<g stroke="#91efff" stroke-width="3.5" stroke-linecap="round" fill="none">' +
        Array.from({ length: 6 }, (_, i) => `<path transform="rotate(${60 * i} 24 24)" d="M24 24V3m-6 4 6 6 6-6"/>`).join('') + '</g>',
    '😊': '<circle fill="#ffcf32" cx="24" cy="24" r="22"/><path fill="none" stroke="#572911" stroke-width="4" stroke-linecap="round" d="M10 20q4-8 9 0m10 0q4-8 9 0m-25 8q11 14 22 0"/>',
    '❤️': '<path fill="#ff4467" stroke="#fcbbd2" stroke-width="2" d="M24 44Q-9 18 7 7Q16 1 24 12Q32 1 41 7Q57 18 24 44"/>',
    '🃏': '<rect x="8" y="2" width="32" height="44" rx="5" fill="#ae72ff" stroke="#ffd854" stroke-width="3"/><path fill="#fff" d="M24 9L34 24 24 39 14 24Z"/>',
}
// Background, midtone and spotlight. Decorations follow the selected artwork.
const skies = {
    saco: ['#48162a', '#9c391b', '#f09417'],
    arbol: ['#0c193e', '#183e75', '#3671ac'],
    inocentes: ['#200f46', '#582292', '#a63bec'],
    reloj: ['#25173b', '#783049', '#fa8b23'],
    fuegos: ['#131439', '#40327e', '#e88d37'],
    estrella: ['#10234c', '#404071', '#db8427'],
    corona: ['#390f28', '#8e361e', '#f5a919'],
    azul: ['#0c214f', '#164f98', '#1d99fa'],
    verde: ['#05283a', '#096653', '#36bd61'],
    morado: ['#311650', '#751b89', '#d03fcf'],
    rojo: ['#42132d', '#9b2241', '#fb5033'],
    oro: ['#492309', '#934616', '#e69c04'],
}

function backdrop(ctx, day, h, accent, cx, cy) {
    const { art, id } = day
    const [base, mid, light] = skies[art]
    const sky = ctx.createLinearGradient(0, h, 1120, h * .33)
    sky.addColorStop(0, base)
    sky.addColorStop(.58, mid)
    sky.addColorStop(1, light)
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, 1120, h)
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 370)
    const winter = art === 'arbol'
    const halo = winter ? '#a1deff' : accent
    glow.addColorStop(0, winter ? '#f5fcff' : '#fff8cd')
    glow.addColorStop(.35, halo + '99')
    glow.addColorStop(1, halo + '00')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, 1120, h)
    if (winter) {
        forest(ctx, h, base)
        snow(ctx, h, cx, day)
        return
    }
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(id * .73)
    const rays = ctx.createRadialGradient(0, 0, 40, 0, 0, 455)
    rays.addColorStop(0, '#ffffff40')
    rays.addColorStop(1, '#ffffff00')
    ctx.fillStyle = rays
    for (let i = 0; i < 16; i++) {
        ctx.rotate(Math.PI / 8)
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.lineTo(-34, -458)
        ctx.lineTo(34, -458)
        ctx.fill()
    }
    ctx.restore()
    if (['reloj', 'fuegos'].includes(art)) {
        for (const [x, y, radius] of [[789, 77, 65], [1042, 114, 88], [1050, h - 56, 70]]) {
            ctx.save()
            ctx.translate(x, y)
            ctx.lineWidth = 4
            ctx.lineCap = 'round'
            for (let i = 0; i < 16; i++) {
                ctx.rotate(Math.PI / 8)
                ctx.strokeStyle = i % 2 ? '#ffefaab0' : '#fff8'
                ctx.beginPath()
                ctx.moveTo(radius * .32, 0)
                ctx.lineTo(i % 2 ? radius : radius * .72, 0)
                ctx.stroke()
            }
            ctx.restore()
        }
    }
    if (['verde', 'azul', 'estrella'].includes(art)) forest(ctx, h, base)
    snow(ctx, h, cx, day)
}

function forest(ctx, h, base) {
    // Snow banks and fir trees sit behind the present, outside the reading area.
    for (let layer = 0; layer < 2; layer++) {
        const color = base + (layer ? '88' : '50')
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.moveTo(500, h + 8)
        ctx.quadraticCurveTo(900, h - 15, 1120, h - 115 + layer * 50)
        ctx.lineTo(1120, h)
        ctx.fill()
        for (const [x, size] of [[748, 39], [798, 70], [1016, 70], [1078, 140], [1127, 91]]) {
            const y = h - ((x - 500) / 620) ** 2 * (104 - layer * 45) + 10
            ctx.save()
            ctx.translate(x - layer * 31, y)
            ctx.scale(size / 100, size / 100)
            ctx.beginPath()
            for (let i = 0; i < 3; i++) {
                ctx.moveTo(0, -100 + i * 22)
                ctx.lineTo(22 + i * 6, -52 + i * 26)
                ctx.lineTo(-22 - i * 6, -52 + i * 26)
            }
            ctx.fill()
            ctx.restore()
        }
    }
}

function snow(ctx, h, cx, { art, id }) {
    for (let i = 0; i < 52; i++) {
        const x = 755 + (i * 193 + id * 33) % 365
        const y = (i * 83 + i * i * 5 + 15) % h
        ctx.fillStyle = i % 4 ? '#ffffff55' : '#ffffffaa'
        ctx.beginPath()
        ctx.arc(x, y, 1 + i % 3, 0, Math.PI * 2)
        ctx.fill()
    }
    for (const [x, y, r] of [[793, .2, 13], [1067, .15, 18], [1067, .77, 10], [795, .83, 18]]) {
        ctx.save()
        ctx.translate(x, h * y)
        if (art === 'inocentes') {
            ctx.rotate(x < cx ? -.32 : .32)
            ctx.fillStyle = '#ffffff73'
            ctx.font = '74px TSLilita'
            ctx.fillText('?', -17, 15)
        } else {
            ctx.fillStyle = '#fffbee'
            ctx.beginPath()
            ctx.moveTo(0, -r)
            ctx.quadraticCurveTo(1, -1, r, 0)
            ctx.quadraticCurveTo(1, 1, 0, r)
            ctx.quadraticCurveTo(-1, 1, -r, 0)
            ctx.quadraticCurveTo(-1, -1, 0, -r)
            ctx.fill()
        }
        ctx.restore()
    }
}

async function render(day) {
    const { createCanvas, GlobalFonts, loadImage } = require('@napi-rs/canvas')
    const { prizes, color, art } = poster(day)
    if (!GlobalFonts.has('TSLilita')) GlobalFonts.registerFromPath(join(assets, 'fonts/lilita-one-latin-400-normal.woff2'), 'TSLilita')
    const svg = source => loadImage(Buffer.from(source))
    const [gift, coin, xp, ...symbols] = await Promise.all([
        boxes[art] ? loadImage(join(assets, 'navidad', boxes[art] + '.png')) :
            svg(readFileSync(join(assets, 'navidad', art + '.svg'), 'utf8').replace('<svg ', '<svg width="355" height="342" ')),
        loadImage(join(assets, 'navidad/moneda.svg')), loadImage(join(assets, 'icons/xp.png')),
        ...Object.values(badges).map(body => svg(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 48 48">${body}</svg>`)),
    ])
    const icons = new Map(Object.keys(badges).map((key, i) => [key, symbols[i]]))
    const accent = '#' + color.toString(16).padStart(6, '0')
    const measure = createCanvas(1, 1).getContext('2d')
    const size = 40
    measure.font = `${size}px TSLilita`
    const lines = []
    let y = 246
    for (const task of day.tasks) {
        let line = [], width = 0, first = true
        const words = task.label.split(' ')
        const widths = words.map(word => icons.has(word) ? size : measure.measureText(word).width)
        let split = -1
        const total = widths.reduce((sum, w) => sum + w + 9, -9)
        // Balance a pair of lines instead of leaving a single word on the last one.
        if (total > 630 && total <= 1269) {
            let best = Infinity, firstWidth = -9
            for (const [i, w] of widths.entries()) {
                const remaining = total - firstWidth - 9
                const diff = Math.abs(firstWidth - remaining)
                if (remaining <= 630 && firstWidth <= 630 && diff < best) {
                    best = diff
                    split = i
                }
                firstWidth += w + 9
            }
        }
        for (const [i, word] of words.entries()) {
            const w = widths[i]
            if (width && (width + w > 630 || i === split)) {
                lines.push({ line, first, y })
                y += 46
                first = false
                width = 0
                line = []
            }
            line.push({ word, x: 96 + width })
            width += w + 9
        }
        lines.push({ line, first, y })
        y += 59
    }
    const missionBottom = y - 16
    const rewardsY = missionBottom + 20
    let x = 60
    y = rewardsY + 63
    const chips = prizes.map(text => {
        const prefix = text.split(' ')[0]
        const icon = icons.get(prefix) || (/ monedas?$/.test(text) ? coin : text.endsWith(' XP') ? xp : null)
        const label = icons.has(prefix) ? text.slice(prefix.length + 1) : text
        measure.font = '33px TSLilita'
        const w = Math.min(660, Math.ceil(measure.measureText(label).width) + (icon ? 83 : 53))
        if (x > 60 && x + w > 730) { x = 60; y += 72 }
        const chip = { x, y, w, icon, label }
        x += w + 12
        return chip
    })
    const h = y + 116
    const canvas = createCanvas(1120, h)
    const ctx = canvas.getContext('2d')
    const cx = 930, cy = h * .5
    backdrop(ctx, day, h, accent, cx, cy)
    ctx.save()
    ctx.translate(cx, cy)
    if (boxes[art]) ctx.rotate(day.id % 2 ? -.1 : .1)
    ctx.shadowColor = '#040b4070'
    ctx.shadowOffsetY = 10
    ctx.shadowBlur = 12
    const height = Math.min(h * .65, 318)
    const width = height * gift.width / gift.height
    ctx.drawImage(gift, -width / 2, -height / 2, width, height)
    ctx.restore()
    const fill = (x, y, w, h, r, paint) => {
        ctx.fillStyle = paint
        ctx.beginPath()
        ctx.roundRect(x, y, w, h, r)
        ctx.fill()
    }
    function text(s, x, y, size, color, limit) {
        ctx.font = `${size}px TSLilita`
        ctx.fillStyle = color
        ctx.textBaseline = 'middle'
        ctx.fillText(s, x, y, limit)
    }
    fill(46, 28, 99, 44, 13, accent)
    ctx.textAlign = 'center'
    text('#' + String(day.id).padStart(2, '0'), 95, 51, 32, '#101632', 84)
    ctx.textAlign = 'left'
    text(day.date.toUpperCase(), 163, 51, 33, '#eef4ff', 140)

    ctx.shadowColor = '#020824'
    ctx.shadowOffsetY = 5
    text(day.title, 44, 111, 73, '#fff', 667)
    ctx.shadowOffsetY = 0
    function section(top, bottom, title) {
        fill(32, top, 720, bottom - top, 25, skies[art][0] + 'dc')
        ctx.strokeStyle = '#ffffff36'
        ctx.lineWidth = 2
        ctx.stroke()
        text(title, 60, top + 36, 28, accent, 650)
    }
    section(160, missionBottom, day.tasks.length > 1 ? 'MISIÓN - COMPLETA LOS DOS OBJETIVOS' : 'MISIÓN')
    section(rewardsY, h - 32, prizes.length > 1 ? 'RECOMPENSAS' : 'RECOMPENSA')
    for (const { line, first, y } of lines) {
        if (first) fill(61, y - 7, 15, 15, 8, accent)
        for (const { word, x } of line) {
            if (icons.has(word)) ctx.drawImage(icons.get(word), x, y - size / 2, size, size)
            else text(word, x, y, size, '#ffffff', 630)
        }
    }
    for (const { x, y, w, icon, label } of chips) {
        fill(x, y, w, 58, 15, '#ffffff13')
        ctx.lineWidth = 2
        ctx.strokeStyle = accent + 'aa'
        ctx.stroke()
        if (icon) ctx.drawImage(icon, x + 13, y + 9, 40, 40)
        text(label, x + (icon ? 62 : 26), y + 30, 33, '#ffffff', w - (icon ? 80 : 50))
    }
    return canvas.encode('jpeg', 92)
}

module.exports = { poster, render }
