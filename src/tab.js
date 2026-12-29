// Receives the sound of one browser tab from the EQ Pop browser extension, on this computer only
const http = require('http');

function listenTab(port, onChunk, log) {
  let heard = false;
  const server = http.createServer((req, res) => {
    // web pages send their own origin, only an extension may feed the widget
    const ours = req.method === 'POST' && req.url === '/pcm?rate=48000' &&
      /^(chrome-)?extension:\/\//.test(req.headers.origin || '');
    if (!ours) return res.writeHead(403).end();
    const parts = [];
    let size = 0;
    req.on('data', (d) => {
      size += d.length;
      if (size > 65536) req.destroy();
      else parts.push(d);
    });
    req.on('end', () => {
      res.writeHead(204).end();
      if (!size || size % 4) return;
      if (!heard) { heard = true; log('получаю звук вкладки'); }
      onChunk(0, 48000, new Uint8Array(Buffer.concat(parts)));
    });
  });
  server.on('error', (e) => log(`не могу принимать звук вкладки (порт ${port}): ${e.message}`));
  server.listen(port, '127.0.0.1');
  return () => {
    server.closeAllConnections();
    server.close();
  };
}

module.exports = { listenTab };
