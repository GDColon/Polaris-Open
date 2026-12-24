// Edita aquí y reinicia el bot. Conserva el orden y las misiones ya publicadas.
// Tipos: mensajes, canales, felicitacion, reacciones, nova, counting, pokemon, ahorro, saldo, regalos.
// «tambien» añade un segundo objetivo obligatorio. «regalos» cuenta canjes anteriores.
// Usa foto: false para omitir el cartel del aviso. Se genera al publicar.
// Festivos con icono propio. El resto usa rareza: verde, azul, morado, rojo, oro.
// En reacciones, emoji es opcional. Para premios de inventario se puede
// fijar objeto.id (cadena) o buscar por nombre único en la tienda.
// Roles: elfo y distintivo. Un comodín permite completar un objetivo pendiente.
module.exports = {
    activo: true,
    avisos: true,
    canal: '1585375388778102904',
    hora: '18:00', // Madrid
    cierre: '2027-01-06T23:59:00+01:00',
    compensacion: { elfo: 10000, distintivo: 10000 },
    // ahorro mide el aumento neto desde el primer saldo comprobado de cada misión.
    // saldo comprueba el importe total, incluidas las monedas anteriores.
    dias: [
        { titulo: 'Nochebuena', icono: 'saco', tipo: 'mensajes', objetivo: 1,
            monedas: 30000, roles: ['elfo'] },
        { titulo: 'Navidad', icono: 'arbol', tipo: 'nova', objetivo: 1,
            tambien: { tipo: 'mensajes', objetivo: 10 },
            monedas: 40000, xp: 3000 },
        { titulo: 'Sobremesa', rareza: 'verde', tipo: 'canales', objetivo: 5,
            monedas: 10000 },
        { titulo: 'De visita', rareza: 'azul', tipo: 'pokemon', objetivo: 1,
            tambien: { tipo: 'reacciones', objetivo: 5 },
            monedas: 15000 },
        { titulo: 'Santos Inocentes', icono: 'inocentes', tipo: 'reacciones', objetivo: 10,
            monedas: 1, comodin: true },
        { titulo: 'Cuenta atrás', rareza: 'azul', tipo: 'counting', objetivo: 10,
            monedas: 15000 },
        { titulo: 'La hucha', rareza: 'rojo', tipo: 'ahorro', objetivo: 50000,
            monedas: 30000, roles: ['distintivo'] },
        { titulo: 'Nochevieja', icono: 'reloj', tipo: 'felicitacion', objetivo: 1,
            tambien: { tipo: 'nova', objetivo: 2 },
            monedas: 45000,
            objeto: { nombre: 'Mensaje Navideño Destacado' } },
        { titulo: 'Año Nuevo', icono: 'fuegos', tipo: 'regalos', objetivo: 5,
            monedas: 45000, xp: 2027,
            objeto: { nombre: 'Emoji Navideño' } },
        { titulo: 'Caza Pokémon', rareza: 'morado', tipo: 'pokemon', objetivo: 3,
            monedas: 25000 },
        { titulo: 'Buenos deseos', rareza: 'verde', tipo: 'reacciones', emoji: '❤️', objetivo: 10,
            tambien: { tipo: 'mensajes', objetivo: 30 },
            monedas: 10000 },
        { titulo: 'Gran ahorrador', rareza: 'oro', tipo: 'ahorro', objetivo: 100000,
            monedas: 35000 },
        { titulo: 'Cabalgata', icono: 'estrella', tipo: 'counting', objetivo: 15,
            tambien: { tipo: 'canales', objetivo: 6 },
            monedas: 40000,
            objeto: { nombre: 'Sticker Navideño' } },
        { titulo: 'Día de Reyes', icono: 'corona', tipo: 'regalos', objetivo: 8,
            tambien: { tipo: 'mensajes', objetivo: 20 },
            monedas: 60000, xp: 6000 },
    ],
}
