# RTVE Play para Stremio

Addon **no oficial** de [Stremio](https://www.stremio.com/) para ver los directos y el catálogo público de [RTVE Play](https://www.rtve.es/play/) dentro de Stremio.

No aloja contenido: solo consulta la API pública de RTVE y entrega a Stremio las URLs HLS que la propia plataforma sirve.

## Estado

Probado contra la API de RTVE el **1/11/2026**:

- Catálogos de cine, series, documentales, infantil, informativos, programas, música, filmoteca, deportes y directos.
- Fichas con sinopsis, géneros, reparto, dirección, carátulas y duración.
- Temporadas y episodios de las series y programas.
- Búsqueda de películas y series.
- Directos HLS de La 1, La 2, 24 horas, Teledeporte y Clan.
- Mapeo desde IMDb/Cinemeta para películas y series.

RTVE puede cambiar su API en cualquier momento. Si algo deja de funcionar, revisa la sección de solución de problemas.

## Requisitos

- Node.js 18 o superior.
- `pnpm` (recomendado) o `npm`.

## Instalación

```bash
cd rtveplay
pnpm install
pnpm start
```

El servidor arranca en `http://127.0.0.1:7001`:

```text
Manifest: http://127.0.0.1:7001/manifest.json
```

Para usar otro puerto:

```bash
PORT=7010 pnpm start
```

El puerto por defecto es `7001` para no chocar con el addon de AGalega, que usa `7000`.

## Instalar en Stremio

### Stremio Desktop

1. Arranca el addon.
2. Abre Stremio.
3. Ve a **Addons → Install from URL**.
4. Pega:

```text
http://127.0.0.1:7001/manifest.json
```

También puedes abrir directamente:

```text
stremio://127.0.0.1:7001/manifest.json
```

### Otros dispositivos de la red local

El servidor escucha en todas las interfaces. Usa la IP local del ordenador donde corre el addon:

```text
http://192.168.1.50:7001/manifest.json
```

En Android/iOS, Stremio puede rechazar addons por HTTP que no sean `localhost`; en ese caso usa el addon desde el ordenador o publícalo con HTTPS (por ejemplo, detrás de un proxy inverso).

## Catálogos incluidos

| Catálogo | Tipo | Fuente |
| --- | --- | --- |
| RTVE Play · Cine | Películas | Agrupador 42173 |
| RTVE Play · Series | Series | Agrupador 42170 |
| RTVE Play · Documentales | Películas | Agrupador 42171 |
| RTVE Play · Infantil | Series | Agrupador 42431 |
| RTVE Play · Informativos | Películas | Agrupador 39814 |
| RTVE Play · Programas | Películas | Magacín, cultura, ciencia, viajes y humor |
| RTVE Play · Música | Películas | Agrupador 42192 |
| RTVE Play · Filmoteca | Películas | Agrupador 60570 |
| RTVE Play · Deportes | Películas | Agrupador 42191 |
| RTVE Play · Directos | Canales | La 1, La 2, 24h, Teledeporte y Clan |
| RTVE Play · Buscar películas | Películas | Búsqueda global |
| RTVE Play · Buscar series | Series | Búsqueda global |

Las series y programas se presentan con sus temporadas y episodios. Los agrupadores de RTVE no distinguen siempre entre película y programa; el addon usa el tipo que corresponde a cada catálogo y, cuando un programa no tiene temporadas, lo trata como una colección de episodios.

## Aparecer en el selector normal de Stremio (Cinemeta/IMDb)

El addon acepta IDs de IMDb (`tt...`) en el recurso `stream`. Cuando abres una película o serie desde los resultados normales de Stremio:

1. Consulta Cinemeta para obtener el título y el año.
2. Consulta Wikidata para obtener el título en español si el título de Cinemeta está en otro idioma.
3. Busca ese título en los catálogos de RTVE y en la búsqueda de la API.
4. Si encuentra una coincidencia por `idImdb` o por título y año, devuelve el stream; si no, no aparece en el selector.

Para que Stremio cargue el manifiesto nuevo (`tt` dentro de `idPrefixes`), **recarga o reinstala el addon**:

- Addons → RTVE Play → recargar, o eliminarlo y volver a instalarlo con `http://127.0.0.1:7001/manifest.json`.
- Reinicia Stremio si el cambio no se aplica.

Esto no hace que el addon aparezca en la tienda pública de addons de Stremio. Para eso habría que publicarlo con HTTPS y darlo de alta en el catálogo central (`publishToCentral`). Un addon local solo aparece en tu lista de addons instalados.

## Cómo funciona

RTVE Play no usa un token de usuario para el catálogo público. El addon replica el flujo de la web:

1. Consulta la API pública:

   ```text
   https://api.rtve.es/api/agrupadores/{id}/videos.json
   https://api.rtve.es/api/agrupadores/{id}/programas.json
   https://api.rtve.es/api/videos/{id}.json
   https://api.rtve.es/api/programas/{id}.json
   https://api.rtve.es/api/programas/{id}/temporadas/{seasonId}/videos.json
   https://api.rtve.es/api/search/contents?search=...
   https://api.rtve.es/api/search/programs?search=...
   ```

2. Para reproducir, pide un PNG al resolvedor de RTVE:

   ```text
   https://ztnr.rtve.es/ztnr/movil/thumbnail/rtveplayw/videos/{id}.png?q=v2
   ```

   Ese PNG lleva en sus chunks `tEXt` las URLs de los streams, codificadas con una sustitución simple. El addon las decodifica y se queda con la variante HLS.

3. Para los directos usa las URLs HLS públicas de RTVE:

   ```text
   https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8
   https://rtvelivestream.rtve.es/rtvesec/la2/la2_main.m3u8
   https://rtvelivestream.rtve.es/rtvesec/24h/24h_main.m3u8
   https://rtvelivestream.rtve.es/rtvesec/tdp/tdp_main.m3u8
   https://rtvelivestream.rtve.es/rtvesec/clan/clan_main.m3u8
   ```

No se ha implementado ningún tipo de descifrado de DRM.

## DRM

RTVE marca muchos contenidos con `hasDRM: true`: buena parte del cine, las series de ficción, los documentales y el infantil. Stremio no tiene un campo estándar para pasar la URL de licencia DRM al reproductor, así que no puede reproducir el flujo DRM oficial.

El addon tiene dos modos:

| `RTVE_DRM_FALLBACK` | Comportamiento |
| --- | --- |
| `auto` (por defecto) | Para un vídeo con `hasDRM: true`, intenta resolver la variante HLS pública que RTVE sirve a clientes compatibles. Si no la encuentra, ofrece abrir el contenido en RTVE Play. |
| `never` | Respeta `hasDRM`: los vídeos marcados como DRM solo se ofrecen como enlace externo a RTVE Play. |

Ejemplo:

```bash
RTVE_DRM_FALLBACK=never pnpm start
```

Notas importantes:

- El modo `auto` **no descifra DRM**: usa una variante en claro que RTVE publica por otra vía. Aun así, puede considerarse un acceso alternativo al previsto por la plataforma y puede dejar de funcionar si RTVE la retira.
- Si quieres un comportamiento estrictamente respetuoso con el DRM, usa `never`.
- En ambos modos, el addon no accede a contenido de pago, no salta geobloqueos y no redistribuye vídeo.
- El contenido de RTVE Play+ se muestra solo como enlace externo a RTVE Play.
- Algunos contenidos pueden estar limitados por geolocalización. El addon no lo evita.

## Variables de entorno

| Variable | Valores | Descripción |
| --- | --- | --- |
| `PORT` | `7001` por defecto | Puerto del servidor. |
| `RTVE_DRM_FALLBACK` | `auto` (por defecto), `never` | Política para el contenido marcado como DRM. |

## Estructura

```text
.
├── package.json
├── README.md
└── src
    ├── addon.js   # manifest, catálogos, metadatos, búsqueda y streams
    ├── api.js     # cliente de la API y caché
    ├── png.js     # resolución y decodificación de las URLs de RTVE
    └── index.js   # servidor HTTP del addon
```

## Desarrollo

```bash
pnpm check          # comprobación de sintaxis
pnpm dev            # node --watch
```

Pruebas rápidas con el servidor arrancado:

```bash
curl -s http://127.0.0.1:7001/manifest.json | jq

curl -s http://127.0.0.1:7001/catalog/movie/rtveplay-informativos.json | jq '.metas[0]'

curl -s 'http://127.0.0.1:7001/catalog/series/rtveplay-series.json' | jq '.metas[0]'

curl -s 'http://127.0.0.1:7001/meta/movie/rtveplay:video:17295244.json' | jq

curl -s 'http://127.0.0.1:7001/meta/series/rtveplay:program:1573.json' | jq '.meta.videos[0]'

curl -s 'http://127.0.0.1:7001/stream/movie/rtveplay:video:17295244.json' | jq

curl -s 'http://127.0.0.1:7001/stream/channel/rtveplay:live:la1.json' | jq

curl -s 'http://127.0.0.1:7001/catalog/series/rtveplay-search-series/search=la%20promesa.json' | jq

# Mapeo desde IMDb/Cinemeta
curl -s 'http://127.0.0.1:7001/stream/movie/tt0119738.json' | jq
curl -s 'http://127.0.0.1:7001/stream/series/tt0302447:1:1.json' | jq
```

## Caché

- Catálogos: 10 minutos.
- Metadatos de vídeo y programa: 30 minutos.
- Listas de episodios: 30 minutos.
- Streams resueltos: 5 minutos.
- Búsquedas: 5 minutos.
- Cinemeta: 6 horas.
- Wikidata: 24 horas.

La caché es en memoria: se pierde al reiniciar el proceso.

## Solución de problemas

### No aparecen los catálogos

- Comprueba que el addon está arrancado y que el manifest responde:

  ```bash
  curl -s http://127.0.0.1:7001/manifest.json | jq
  ```

- Recarga el addon en Stremio.
- Revisa la consola del addon por si RTVE devuelve un error.

### El catálogo carga pero no hay streams

- El contenido puede estar geobloqueado fuera de España.
- RTVE puede haber cambiado el endpoint del PNG o de los streams.
- Prueba `RTVE_DRM_FALLBACK=auto` o `never` para descartar el modo de DRM.
- Comprueba el stream directamente:

  ```bash
  curl -s 'http://127.0.0.1:7001/stream/movie/rtveplay:video:17295244.json' | jq
  curl -sI 'https://rtvehlsvodlote7.rtve.es/...'
  ```

### Los directos no se ven

Las URLs de `rtvelivestream.rtve.es` pueden estar limitadas por geolocalización. Prueba desde una conexión española.

### Stremio Web no reproduce

Stremio Desktop y la app móvil manejan mejor HLS. Si usas Stremio Web, comprueba que el navegador no bloquea contenido mixto o peticiones al addon local.

### Una película o serie de IMDb no aparece

- Puede no estar en RTVE Play.
- Puede estar en RTVE con un título muy distinto y no haberse encontrado.
- Stremio puede seguir usando el manifiesto antiguo: recarga o reinstala el addon.

## Aviso legal

Este addon no está afiliado ni respaldado por RTVE.

- El contenido, las marcas y las imágenes pertenecen a sus titulares.
- El addon no aloja, copia ni redistribuye vídeo: solo enlaza streams que la plataforma publica.
- No se descifra DRM ni se accede a contenido de pago.
- En el modo `auto`, el addon usa la variante HLS en claro que RTVE publica para clientes compatibles; si RTVE la retira, el contenido se abrirá en RTVE Play.
- Úsalo únicamente para acceder al catálogo público al que tengas derecho de acceso.
