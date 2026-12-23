// Edita aquí el evento y reinicia el bot. No cambies el orden ni los
// objetivos ya publicados. Cada número de día identifica un único cobro.
// Tipos: mensajes (con XP), canales (con XP), reacciones (mensajes distintos),
// nova (mención o respuesta), counting, pokemon, saldo (banco + efectivo).
// Una alternativa permite elegir entre dos objetivos. Nunca paga dos veces.
// Dibujos: regalo, saco, arbol, inocentes, moneda, reloj, estrella, corona.
const NAVIDAD = {
    activo: true,
    avisos: false,
    canal: '1585375388778102904',
    hora: '18:00', // Madrid
    cierre: '2027-01-06T23:59:00+01:00',

    // El 24 se publica con /drops. Pega el código para enlazarlo o déjalo
    // vacío para llevar al canal. Los importes de esta fila son informativos.
    apertura: { codigo: '', monedas: 75000, plazas: 30, titulo: 'Nochebuena', dibujo: 'saco' },

    // Desde el 25 todos pueden reclamar cada casilla hasta el cierre.
    dias: [
        { titulo: 'Navidad', dibujo: 'arbol', tipo: 'nova', objetivo: 1, monedas: 35000 }, // 25
        { titulo: 'Sobremesa', dibujo: 'regalo', tipo: 'mensajes', objetivo: 6, monedas: 15000 },
        { titulo: 'De visita', dibujo: 'regalo', tipo: 'canales', objetivo: 2, monedas: 15000 },
        { titulo: 'Santos Inocentes', dibujo: 'inocentes', tipo: 'reacciones', objetivo: 5, monedas: 25000 },
        { titulo: 'Cuenta atrás', dibujo: 'regalo', tipo: 'counting', objetivo: 2, monedas: 15000,
            alternativa: { tipo: 'mensajes', objetivo: 10 } },
        { titulo: 'La hucha', dibujo: 'moneda', tipo: 'saldo', objetivo: 50000, monedas: 20000 },
        { titulo: 'Nochevieja', dibujo: 'reloj', tipo: 'mensajes', objetivo: 12, monedas: 30000 },
        { titulo: 'Año Nuevo', dibujo: 'estrella', tipo: 'nova', objetivo: 1, monedas: 30000 }, // 1
        { titulo: 'De caza', dibujo: 'regalo', tipo: 'pokemon', objetivo: 1, monedas: 15000,
            alternativa: { tipo: 'canales', objetivo: 3 } },
        { titulo: 'Buenos deseos', dibujo: 'regalo', tipo: 'reacciones', objetivo: 6, monedas: 15000 },
        { titulo: 'El tesoro', dibujo: 'moneda', tipo: 'saldo', objetivo: 100000, monedas: 20000,
            alternativa: { tipo: 'mensajes', objetivo: 12 } },
        { titulo: 'Cabalgata', dibujo: 'estrella', tipo: 'canales', objetivo: 3, monedas: 25000 },
        { titulo: 'Día de Reyes', dibujo: 'corona', tipo: 'mensajes', objetivo: 3, monedas: 40000 },
    ],
}
module.exports = NAVIDAD
