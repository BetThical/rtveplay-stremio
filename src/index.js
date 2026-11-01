'use strict';

const http = require('http');
const { getRouter } = require('stremio-addon-sdk');
const builder = require('./addon');

const port = Number.parseInt(process.env.PORT || '7001', 10);

if (!Number.isFinite(port) || port <= 0 || port > 65535) {
  console.error(`PORT inválido: ${process.env.PORT}`);
  process.exit(1);
}

const addonInterface = builder.getInterface();
const addonRouter = getRouter(addonInterface);

process.on('unhandledRejection', (reason) => {
  console.error('[rtveplay] promesa rechazada sin capturar:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('[rtveplay] excepción no capturada:', error);
});

function landingPage(req, res) {
  const host =
    req.headers['x-forwarded-host'] || req.headers.host || `127.0.0.1:${port}`;
  const installUrl = `stremio://${host}/manifest.json`;

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>RTVE Play para Stremio</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 46rem; margin: 4rem auto; padding: 0 1.25rem; line-height: 1.55; color: #1d2433; }
    a { color: #0b6bcb; }
    code { background: #f2f4f7; padding: .15rem .35rem; border-radius: .25rem; }
    .note { color: #5b6474; font-size: .95rem; }
  </style>
</head>
<body>
  <h1>RTVE Play para Stremio</h1>
  <p>Addon no oficial para ver los directos y el catálogo público de RTVE Play en Stremio.</p>
  <p><a href="${installUrl}">Instalar en Stremio</a></p>
  <p>Manifest: <a href="/manifest.json"><code>/manifest.json</code></a></p>
  <p>Si el enlace no funciona, añade esta URL manualmente en Stremio:</p>
  <p><code>http://${host}/manifest.json</code></p>
  <p class="note">No está afiliado a RTVE. No aloja contenido: solo enlaza streams públicos de RTVE Play.</p>
</body>
</html>`);
}

const server = http.createServer((req, res) => {
  if (req.url === '/' || req.url.startsWith('/?')) {
    landingPage(req, res);
    return;
  }

  if (req.url === '/healthz') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('ok');
    return;
  }

  addonRouter(req, res, (error) => {
    if (error) {
      console.error('[rtveplay] error en el router del addon:', error);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end('Error interno');
      }
      return;
    }

    if (!res.headersSent) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('No encontrado');
    }
  });
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`El puerto ${port} ya está en uso.`);
  } else {
    console.error('No se pudo arrancar el servidor:', error);
  }
  process.exit(1);
});

server.listen(port, () => {
  console.log('');
  console.log('RTVE Play para Stremio');
  console.log(`Manifest: http://127.0.0.1:${port}/manifest.json`);
  console.log(`Instalar: stremio://127.0.0.1:${port}/manifest.json`);
  console.log(`DRM fallback: ${process.env.RTVE_DRM_FALLBACK || 'auto'}`);
  console.log('');
});
