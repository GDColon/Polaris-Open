# TS-Levelling

Bot de niveles para Discord desarrollado y adaptado para **TS Community** a partir de [Polaris Open](https://github.com/GDColon/Polaris-Open).

## ✨ Características

* 📈 Sistema de experiencia y niveles basado en la actividad del servidor.
* 🏆 Rangos competitivos inspirados en Brawl Stars mediante roles de Discord.
* 🎨 Tarjetas de `/rank` personalizadas para TS Community.
* 📊 Clasificación del servidor mediante `/top`, con vistas de XP y estadísticas.
* ⭐ Sistema de **Records**: 42 logros con recompensa de XP, incluidos 5 ocultos.
* 🎉 Avisos automáticos de subida de rango, récords y adelantamientos en el top.
* ⚙️ Configuración y gestión del sistema directamente desde Discord.
* 🌐 Leaderboard web con estadísticas y records.
* 🗄️ Persistencia de datos mediante MongoDB.

## Gestión de antigüedad

Con el permiso **Administrador**, usa:

* `/gestion antiguedad miembro:@usuario accion:Consultar` para ver la fecha utilizada.
* `/gestion antiguedad miembro:@usuario accion:Fijar fecha fecha:2020-06-15` para corregirla.
* `/gestion antiguedad miembro:@usuario accion:Restaurar fecha de Discord` para quitar la corrección.

La fecha debe tener formato `AAAA-MM-DD` y no ser futura. La corrección se guarda por servidor y miembro, se conserva aunque vuelva a entrar y se aplica en `/records`, su progreso y `/top`. Las respuestas son privadas. Los nuevos récords se comprueban en el siguiente mensaje del miembro; los ya desbloqueados y su XP se conservan.

Tras actualizar y reiniciar el bot, registra el nuevo comando con `/deploy global:true` desde una cuenta de desarrollador.

## 🏆 Rangos

🥉 **Bronce I, II y III**
🥈 **Plata I, II y III**
🥇 **Oro I, II y III**
💎 **Diamante I, II y III**
🔮 **Mítico I, II y III**
🏆 **Legendario I, II y III**
👑 **Maestro I, II y III**
⭐ **Pro**

Cada rango se obtiene al alcanzar el nivel configurado para su rol dentro del servidor.

## 📇 Comando `/rank`

El comando `/rank` muestra el rango, nivel, experiencia, mensajes, posición en la clasificación, records completados y progreso hacia el siguiente rango.

Mientras el usuario puede seguir progresando, la tarjeta muestra cuánto le falta para alcanzar el siguiente rango.

<div align="center">
  <img src="./assets/showcase/rank-legendary.webp" alt="Rango Legendario" height="500">
  &nbsp;&nbsp;&nbsp;
  <img src="./assets/showcase/rank-pro.webp" alt="Rango Pro" height="500">
</div>

La tarjeta cambia automáticamente al alcanzar **Pro**, el rango máximo. En este caso, en lugar del progreso hacia el siguiente rango, muestra cuánto le falta para adelantar al siguiente usuario de la clasificación.

## 📊 Comando `/top`

El comando `/top` muestra la clasificación del servidor, con paginación y vistas de XP total, XP del mes, XP del día y estadísticas como mensajes, rachas, reacciones, Poketwo, Counting, voz y más.

<div align="center">
  <img src="./assets/showcase/top-xp.webp" alt="Top de XP" height="500">
  &nbsp;&nbsp;&nbsp;
  <img src="./assets/showcase/top-poketwo.webp" alt="Top de Poketwo" height="500">
</div>

Cada estadística tiene su propio ranking, como el de XP total o el de Poketwo mostrado arriba.

## ⭐ Sistema de Records

Los **Records** son logros del servidor que otorgan experiencia al completarlos. El comando `/records` muestra las estadísticas del usuario y su progreso.

<div align="center">
  <img src="./assets/showcase/records-stats.webp" alt="Estadísticas de Records" height="500">
  &nbsp;&nbsp;&nbsp;
  <img src="./assets/showcase/records-categoria.webp" alt="Records de Actividad" height="500">
</div>

Los Records están organizados por categorías, cada una con diferentes tiers, requisitos y recompensas.

Además, existen **5 records ocultos**. Su condición no se muestra hasta que el usuario consigue descubrirlos.

<div align="center">
  <img src="./assets/showcase/records-ocultos.webp" alt="Records ocultos" height="500">
</div>

Al completar un Record, el bot muestra un aviso en el canal de Records. Si se trata de un Record oculto, también se informa al usuario por MD.

<div align="center">
  <img src="./assets/showcase/records-unlock.webp" alt="Record cumplido" height="500">
</div>

## 🎉 Avisos automáticos

El bot genera avisos durante la progresión del usuario.

<div align="center">
  <img src="./assets/showcase/levelup.webp" alt="Subida de rango" height="500">
  &nbsp;&nbsp;&nbsp;
  <img src="./assets/showcase/overtake.webp" alt="Adelantamiento" height="500">
</div>

Al alcanzar un nuevo rango, el bot felicita al usuario mostrando su nueva tarjeta.

Cuando un usuario adelanta a otro en la clasificación, se genera un aviso de **adelantamiento**.

## 🛠️ Tecnologías

* JavaScript
* Node.js
* Discord.js
* MongoDB
* Mongoose

## Recursos públicos para IA

La plataforma `https://niveles.tscommunity.es` dispone de recursos de lectura
servidos por Express en texto UTF-8 y JSON, sin ejecutar JavaScript ni iniciar
sesión. Complementan los documentos de `tscommunity.es` con enlaces absolutos al
sitio principal y a sus recursos `llms.txt` y `llms-full.txt`; no dependen de que
el otro sitio esté disponible para generar el contenido de niveles.

| URL | Contenido |
| --- | --- |
| `/llms.txt` | Preguntas de miembros enlazadas al top específico: Pokémon capturados, XP, mensajes, voz, etc.; enlaces a rangos y fichas. No necesita MongoDB ni Discord. |
| `/llms-full.txt` | Guía para responder a los miembros: qué top consultar, qué rangos dan multiplicador, requisitos y recompensas, progreso personal y comandos de uso diario. No contiene miembros ni una clasificación. |
| `/ai/ranks.txt` o `/ai/ranks.json` | Rangos con su nivel, XP necesaria y multiplicador de su rol, más otros roles con multiplicador visible. |
| `/ai/leaderboard.txt?sort=xp&page=1&limit=10` | Clasificación pública en texto con enlaces a fichas y a la siguiente página. |
| `/ai/leaderboard.json?sort=messages&page=1&limit=10` | La misma consulta en JSON. |
| `/ai/members/{discord_id}.txt` | Estadísticas públicas de un miembro concreto. Sustituir `{discord_id}` por su ID numérico. |
| `/ai/members/{discord_id}.json` | Ficha individual estructurada: nombre público, XP, nivel, posición, rango derivado del nivel, progreso, métricas y fases públicas completadas. |

Las métricas disponibles son las mismas que en la API web: `xp`, `monthly`,
`daily`, `messages`, `monthlyMessages`, `dailyMessages`, `voiceMinutes`,
`pokemonCaught`, `coinsMax`, `reactionsSent`, `reactionsReceived`, `countingSent`
y `streak`. Los periodos se evalúan en `Europe/Madrid`, con el reset lógico
existente. Las guías públicas usan preguntas, nombres y opciones legibles para
miembros; los detalles del contrato y de la implementación se documentan aquí.
Las consultas no incluyen otras estadísticas
disponibles únicamente en Discord, como fechas de antigüedad o máximos históricos
de mensajes.

`page` admite enteros entre 1 y 1000000; `limit`, entre 1 y 25, con 10 por defecto.
Los recursos `/llms.txt`, `/llms-full.txt` y `/ai/` ignoran los parámetros de
seguimiento `utm_*` (por ejemplo, `?utm_source=chatgpt.com`), sin distinguir
mayúsculas. Se admiten valores de texto, incluso vacíos o repetidos; los valores
estructurados como `utm_source[sort]=xp` se rechazan. El seguimiento se descarta
antes de leer los parámetros funcionales y no se incorpora al contenido, a los
enlaces ni a las claves de caché internas. Las cabeceras de caché y el ETag son
los mismos para una consulta equivalente con o sin UTM. Las cachés externas que
usen la URL completa pueden almacenar variantes; su configuración es ajena al proceso.

No se aceptan parámetros funcionales desconocidos, repetidos u objetos de consulta,
exportaciones, filtros por otro servidor ni un equivalente de `expand=1`, tampoco
al acompañarlos de UTM. No hay búsqueda por
apodo: el ID puede obtenerse de una página pública o ser aportado por el usuario.
La paginación no garantiza una instantánea consistente entre peticiones.

### Arquitectura y fuentes

* `app/public-resources.js`: registro de rutas, validación y errores HTTP sin detalles internos.
* `app/public-data.js`: política de acceso anónimo y proyecciones explícitas de campos públicos.
* `app/public-html.js`: top 5 de la portada y primeras 10 entradas de la clasificación renderizados en HTML, reutilizando la consulta pública y su política de privacidad. Respeta `sort` para vistas como capturas de Pokémon. Los enlaces a las consultas de texto también están presentes en el cuerpo de la página.
* `app/llms-document.js`: índice, guía y representaciones de texto generadas en el servidor.
* `classes/WebLeaderboard.js`: métricas, periodos y ordenación extraídos de la API anterior y compartidos con ella; no cambia el cálculo del bot.
* `classes/LeaderboardCache.js`: la misma lectura de MongoDB para la API web y los nuevos recursos, con TTL de 60 segundos y agrupación de peticiones concurrentes. La web conserva su actualización en segundo plano. Los nuevos recursos esperan la actualización al caducar y devuelven 503 si falla, sin servir la copia antigua.
* `classes/PublicDirectory.js`: resolución por lotes de los miembros de la página solicitada y de los roles necesarios, con caché compartida de 60 segundos y un máximo de 256 claves. Conserva el tratamiento de miembros no resueltos de la API anterior.
* `classes/PublicRecords.js`: catálogo filtrado por lista de campos permitidos. Reutiliza `config/records.js`; no publica mecanismos internos. La API web recibe el tipo de los records públicos para conservar sus barras de progreso. Las condiciones ocultas se devuelven únicamente al usuario autenticado que ya las desbloqueó; los demás reciben tarjetas bloqueadas genéricas.

Los requisitos de XP usan `Tools.xpForLevel` y `Tools.getLevel`. Los rangos combinan
los niveles configurados en MongoDB con `consts/ranks.js` y los roles que todavía
existen en Discord. Su multiplicador procede de `Tools.getIndividualRoleMultiplier`:
×1 sin bonificación configurada, ×0 si bloquea la ganancia y `null` si se oculta.
Este valor corresponde al rol del rango, no al multiplicador final de un miembro
con otros roles o en un canal determinado. Las recompensas de records proceden
de `config/records.js`. La ayuda de comandos utiliza una selección explícita de
metadatos de comandos de miembros; no publica comandos de gestión, desarrollador
ni secretos.
`app/page-meta.js` añade un enlace alternativo a la guía en las páginas públicas
y anuncia el índice en `robots.txt`, sin cambiar el diseño ni ampliar el sitemap
con miles de fichas.

### Privacidad, caché y limitaciones

El acceso se evalúa siempre como visitante anónimo, ignorando cualquier cookie.
El XP y la clasificación deben estar activados y esta debe ser pública. Se excluyen
miembros ocultos y usuarios sin XP positivo, se respeta el nivel mínimo y se limita
la clasificación al máximo de entradas configurado. La ficha individual exige
estar dentro de ese conjunto público de XP total. `rank` conserva la posición
global de la API web antes del filtro de nivel mínimo, por lo que puede haber
huecos. Una posición `null` en otra métrica indica que queda fuera de su límite
público. `hideRoles` y `hideMultipliers` también se respetan.

Las fichas solo cuentan fases públicas de records, incluso si el miembro ha
desbloqueado fases ocultas. No se exponen condiciones, pistas, nombres o estado
individual de los records ocultos en los nuevos recursos. Tampoco se publican
tokens, sesiones, contenido de mensajes, canales visitados, balances actuales,
correcciones de antigüedad ni roles personales. Los multiplicadores por canal
y sus identificadores no forman parte de la documentación; las descripciones
de records públicos conservan sus referencias públicas de Discord.

`updatedAt` identifica la lectura de MongoDB. Los cambios de privacidad o estadísticas
pueden tardar hasta 60 segundos en reflejarse, más la latencia de actualización.
El índice se puede guardar una hora; la guía completa, las consultas dinámicas
y la API web de clasificación llevan `Cache-Control: no-store`. La caché de datos
es interna al proceso y no requiere Redis ni infraestructura nueva. Los nombres
de Discord pueden no estar disponibles (`missing: true`); se conserva la caché
negativa anterior de hasta 10 minutos para evitar consultar repetidamente miembros
que ya salieron. No se garantiza la presencia actual en Discord a partir de una ficha.
Los apodos se escapan en el texto y deben tratarse como datos aportados por usuarios.

Respuestas: 400 para parámetros inválidos; 403 si la clasificación no es pública
o está desactivada; 404 para ficha pública no disponible; 503 para fallos de
dependencias, con `Retry-After: 30`. Los errores JSON usan
`{ "error": { "code": "...", "message": "..." } }`. Los recursos `.txt` devuelven
errores en texto. `/llms.txt` sigue disponible cuando los datos no son públicos;
`/llms-full.txt` responde 403 en ese caso.

### Despliegue y comprobación

No requiere migraciones, nuevas dependencias, cambios de comandos de Discord ni
modificaciones de nginx: el proxy existente ya envía estas rutas a Express.
Se publica con el despliegue habitual de este repositorio y el reinicio del proceso
del bot/web. Hasta ese despliegue, las nuevas URLs no están disponibles en producción.
No se han modificado otros repositorios. El enlace de vuelta desde el índice de
`tscommunity.es` a este subdominio debe incorporarse en aquel proyecto si se desea.

Ejecutar `npm test` (o `node --test`). Las pruebas nuevas de
`tests/public_resources.test.js` usan un servidor HTTP local con MongoDB y Discord
simulados para comprobar formatos sin JavaScript, privacidad, límites, errores,
periodos y coherencia de las métricas. `tests/leaderboard_cache.test.js` cubre
concurrencia, caducidad, actualización estricta, reintentos y caché del directorio.
No necesitan credenciales ni escriben en la base de datos real.

Las pruebas HTTP también comparan las ocho rutas públicas TXT/JSON con y sin UTM,
comprueban que se reutilicen las cachés, preservan el rechazo de consultas inválidas
y verifican GET, HEAD, UTF-8 y compresión gzip sin cookies ni redirecciones.
`robots.txt` permite la lectura pública; `noindex, follow` en las clasificaciones y
fichas controla su indexación en buscadores y se conserva. El proxy nginx del
repositorio no exige autenticación ni introduce desafíos JavaScript en estas rutas.
Las pruebas locales no verifican la configuración real de DNS, TLS, proxies, CDN o
WAF, ni las políticas de cada herramienta de navegación. Tras desplegar, comprobar
las URLs con y sin `utm_source=chatgpt.com` mediante GET y HEAD desde Internet y
desde el lector web objetivo, incluidos sus tiempos de respuesta con caché fría.

La portada y `/clasificacion` incluyen nombres y cantidades reales en el HTML
inicial, sin requerir JavaScript para leerlos. Se elimina la antigua caché adicional
de la portada y su consulta HTTP al propio proceso: todas las páginas reutilizan
el mismo servicio público que `/ai/`. El HTML con datos dinámicos se sirve con
`Cache-Control: no-store`. Si los datos no son públicos o falla su lectura, se
informa de ello sin afirmar que el servidor no tenga XP. No se sirve una copia
antigua de la portada al cambiar la privacidad.
Las tarjetas de ejemplo y los mensajes de estado vacío del cliente se montan por
JavaScript y quedan fuera del contenido legible inicial. La vista interactiva
mantiene sus tarjetas, diseño y actualización habitual. Las pruebas HTTP también
comprueban el contenido HTML sin scripts, límites, privacidad, escapado de nombres
y orden por Pokémon, además de la sintaxis y montaje de la vista previa del cliente.

## 📚 Origen

Proyecto basado en [Polaris Open](https://github.com/GDColon/Polaris-Open) por Colon (GDColon), posteriormente adaptado y personalizado para TS Community Brawl.

## 📜 Licencia

Este proyecto tiene licencia dual:

* **Código base (Polaris Open):** ver fichero `LICENSE`. Uso, modificación y distribución libres para fines no comerciales, con crédito a Colon.
* **Modificaciones de TS Community (rangos, tarjetas `/rank`, `/top`, configs, assets, docs, etc.):** todos los derechos reservados, ver fichero `LICENSE-TS`. Se permite ver y estudiar el código, pero no reutilizarlo, desplegarlo ni redistribuirlo sin permiso escrito, salvo el uso autorizado en producción por TS Community.
