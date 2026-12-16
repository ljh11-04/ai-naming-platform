/**
 * 零依赖本地预览服务器（仅用于本地开发/自检，不是 Vercel 运行时）。
 *
 * 作用：
 *   - 托管项目根目录的静态文件（index.html 等）；
 *   - 把 /api/<name> 请求转发给 api/<name>.js 导出的 Vercel 风格 handler。
 *
 * 这样即使没有安装 Vercel CLI，也能用 `npm run dev` 在本地完整跑通：
 *   打开 http://localhost:3000
 *
 * 生产环境部署到 Vercel 时，Vercel 会自动识别根目录 index.html 与 api/ 目录，
 * 不需要运行本文件。
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

require('dotenv').config();

const ROOT = path.resolve(__dirname, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/') rel = '/index.html';

  const filePath = path.normalize(path.join(ROOT, rel));
  // 防止路径穿越
  if (!filePath.startsWith(ROOT)) {
    res.statusCode = 403;
    return res.end('Forbidden');
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.end('404 Not Found: ' + rel);
    }
    res.setHeader('Content-Type', MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream');
    fs.createReadStream(filePath).pipe(res);
  });
}

function createServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;

    if (pathname.startsWith('/api/')) {
      const name = pathname.slice('/api/'.length).replace(/\.js$/, '');
      const handlerPath = path.join(ROOT, 'api', name + '.js');

      if (!fs.existsSync(handlerPath)) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify({ error: '接口不存在：' + pathname }));
      }

      let handler;
      try {
        handler = require(handlerPath);
      } catch (e) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify({ error: '接口加载失败：' + e.message }));
      }

      Promise.resolve(handler(req, res)).catch((e) => {
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: e.message || String(e) }));
        } else {
          try { res.end(); } catch (_) { /* ignore */ }
        }
      });
      return;
    }

    serveStatic(req, res, pathname);
  });

  return server;
}

if (require.main === module) {
  const port = process.env.PORT || 3000;
  const server = createServer();
  server.listen(port, () => {
    console.log('');
    console.log('  AI 起名平台已在本地启动');
    console.log('  浏览器打开： http://localhost:' + port);
    console.log('  停止服务：   Ctrl + C');
    console.log('');
  });
}

module.exports = { createServer, ROOT };
