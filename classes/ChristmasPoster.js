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
// Sample the rendered icon (works for SVG and PNG). Ignore transparent pixels,
// white highlights and dark outlines. Gold trim shouldn't dominate every gift.
function winterPalette(image, createCanvas) {
    const sample = createCanvas(48, 48).getContext('2d')
    sample.drawImage(image, 0, 0, 48, 48)
    const pixels = sample.getImageData(0, 0, 48, 48).data
    const bands = new Float64Array(24)
    for (let i = 0; i < pixels.length; i += 4) {
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2]
        const max = Math.max(r, g, b)
        const range = max - Math.min(r, g, b)
        if (pixels[i + 3] < 180 || max < 110 || range < 45) continue
        const hue = 60 * (max === r ? (g - b) / range :
            max === g ? 2 + (b - r) / range : 4 + (r - g) / range)
        const band = Math.round((hue + 360) / 15) % 24
        bands[band] += range * (band >= 2 && band <= 4 ? .35 : 1)
    }
    const peak = Math.max(...bands)
    const hue = peak ? bands.indexOf(peak) * 15 : 210
    // Offset towards cooler tones for contrast. Yellow stars get an indigo sky.
    const sky = hue < 30 ? 330 + hue / 2 : hue <= 75 ? 198 + hue :
        hue < 180 ? hue * .65 + 104 : hue > 315 ? hue - 60 : hue * .55 + 112
    const tint = (saturation, lightness) => {
        const c = saturation * Math.min(lightness, 1 - lightness)
        const rgb = [0, 8, 4].map(n => {
            const k = (n + sky / 30) % 12
            const v = lightness - c * Math.max(-1, Math.min(k - 3, 9 - k, 1))
            return Math.round(v * 255).toString(16).padStart(2, '0')
        })
        return '#' + rgb.join('')
    }
    return { base: tint(.67, .13), mid: tint(.65, .28), light: tint(.57, .46), halo: tint(.9, .81) }
}

function backdrop(ctx, day, h, { base, mid, light, halo }, cx, cy) {
    const sky = ctx.createLinearGradient(0, h, 1120, h * .33)
    sky.addColorStop(0, base)
    sky.addColorStop(.58, mid)
    sky.addColorStop(1, light)
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, 1120, h)
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 370)
    glow.addColorStop(0, '#f5fcff')
    glow.addColorStop(.35, halo + '99')
    glow.addColorStop(1, halo + '00')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, 1120, h)
    forest(ctx, h, base)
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
    for (const [x, y, r] of [[793, .2, 13], [1028, .19, 15], [1067, .77, 10], [795, .83, 18]]) {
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
        loadImage(join(assets, 'navidad/moneda.png')), loadImage(join(assets, 'icons/xp.png')),
        ...Object.values(badges).map(body => svg(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 48 48">${body}</svg>`)),
    ])
    const icons = new Map(Object.keys(badges).map((key, i) => [key, symbols[i]]))
    const accent = '#' + color.toString(16).padStart(6, '0')
    const measure = createCanvas(1, 1).getContext('2d')
    const size = 40
    measure.font = `${size}px TSLilita`
    const lines = []
    let y = 212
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
    const palette = winterPalette(gift, createCanvas)
    backdrop(ctx, day, h, palette, cx, cy)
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
    // Reserve room for the date even when a custom title needs to shrink.
    let titleSize = 74
    ctx.font = `${titleSize}px TSLilita`
    const titleWidth = ctx.measureText(day.title).width
    titleSize = Math.min(titleSize, Math.floor(titleSize * 544 / titleWidth))
    ctx.font = `${titleSize}px TSLilita`
    const dateX = 44 + Math.min(ctx.measureText(day.title).width, 544) + 22
    ctx.shadowColor = '#02082499'
    ctx.shadowOffsetY = 4
    text(day.title, 44, 66, titleSize, '#fff', 544)
    ctx.shadowOffsetY = 0
    fill(dateX, 41, 140, 50, 16, accent)
    ctx.textAlign = 'center'
    text(day.date.toUpperCase(), dateX + 70, 67, 32, '#101632', 116)
    ctx.textAlign = 'right'
    text('#' + day.id, 1082, 45, 37, '#ffffffed', 90)
    ctx.textAlign = 'left'
    function section(top, bottom, title) {
        fill(32, top, 720, bottom - top, 25, palette.base + 'dc')
        ctx.strokeStyle = '#ffffff36'
        ctx.lineWidth = 2
        ctx.stroke()
        text(title, 60, top + 36, 28, accent, 650)
    }
    section(126, missionBottom, day.tasks.length > 1 ? 'MISIÓN - COMPLETA LOS DOS OBJETIVOS' : 'MISIÓN')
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
