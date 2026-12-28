'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

module.exports = function publicServer(PUBLIC, policy = null) {
  return http.createServer((request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      let file = path.resolve(PUBLIC, '.' + decodeURIComponent(url.pathname));
      if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) { response.writeHead(403).end(); return; }
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      if (!fs.existsSync(file)) { response.writeHead(404).end(); return; }
      const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
      if (policy) response.setHeader('Content-Security-Policy', policy);
      response.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
      fs.createReadStream(file).pipe(response);
    } catch { response.writeHead(400).end(); }
  });
};
