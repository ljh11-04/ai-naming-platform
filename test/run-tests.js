/**
 * 本地端到端自检（无需任何真实密钥 / 数据库）。
 *
 * 做法：
 *   1. 启动一个 mock 的 OpenAI 兼容上游，返回标准 SSE 分片；
 *   2. 启动零依赖本地服务器（scripts/local-dev-server.js）挂载真实 api/*.js；
 *   3. 用 Node 内置 fetch 走完整 HTTP 链路，校验参数校验、密钥校验、
 *      SSE 流式转发、鉴权头、请求体、Supabase 未配置时的降级、静态首页等。
 *
 * 运行：npm test
 */

const http = require('http');
const { createServer } = require('../scripts/local-dev-server');
const nameModule = require('../api/name');

const results = [];
function assert(cond, msg) {
  if (cond) {
    results.push(['PASS', msg]);
  } else {
    results.push(['FAIL', msg]);
    throw new Error('断言失败：' + msg);
  }
}

// 启动 mock 模型上游（OpenAI 兼容 SSE）
function startMockUpstream() {
  return new Promise((resolve) => {
    const received = [];
    const server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        received.push({ url: req.url, auth: req.headers['authorization'], body: raw });
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
        });
        const chunks = [
          'data: ' + JSON.stringify({ choices: [{ delta: { content: '### 方案一：清风' } }] }) + '\n\n',
          'data: ' + JSON.stringify({ choices: [{ delta: { content: '\n- **读音**：qīng fēng' } }] }) + '\n\n',
          'data: ' + JSON.stringify({ choices: [{ delta: { content: '\n- **寓意**：清风徐来，自在从容。' } }] }) + '\n\n',
          'data: [DONE]\n\n',
        ];
        chunks.forEach((c, i) => setTimeout(() => res.write(c), i * 20));
        setTimeout(() => res.end(), chunks.length * 20 + 40);
      });
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port, received });
    });
  });
}

async function readSSE(resp) {
  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let text = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  return text;
}

(async () => {
  const mock = await startMockUpstream();
  const mockUrl = 'http://127.0.0.1:' + mock.port;

  const cfg = nameModule.modelConfigMap;
  const original = {};
  Object.keys(cfg).forEach((k) => {
    original[k] = { apiKey: cfg[k].apiKey, baseURL: cfg[k].baseURL };
    cfg[k].apiKey = ''; // 先模拟“全部未配置密钥”
  });

  const server = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const base = 'http://127.0.0.1:' + port;

  try {
    // 1. modelConfigMap 完整性
    ['doubao', 'deepseek', 'qwen', 'kimi'].forEach((k) => {
      assert(
        cfg[k] && cfg[k].baseURL && typeof cfg[k].apiKey === 'string' && cfg[k].model && cfg[k].apiKeyEnv,
        'modelConfigMap 含 ' + k + ' 的 baseURL/apiKey/model/apiKeyEnv'
      );
    });

    // 2. /api/config 不泄露密钥
    let r = await fetch(base + '/api/config');
    let j = await r.json();
    assert(r.status === 200 && j.models.length === 4, 'GET /api/config 返回 4 个模型');
    assert(
      j.models.every((m) => typeof m.configured === 'boolean' && !('apiKey' in m)),
      '/api/config 只返回 configured 布尔，不泄露密钥'
    );

    // 3. 非法模型
    r = await fetch(base + '/api/name', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requirement: '测试', model: 'xxx' }),
    });
    j = await r.json();
    assert(r.status === 400 && /不支持的模型/.test(j.error), '非法模型返回 400 并提示可选模型');

    // 4. 空需求
    r = await fetch(base + '/api/name', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requirement: '   ', model: 'doubao' }),
    });
    j = await r.json();
    assert(r.status === 400 && /需求/.test(j.error), '空需求返回 400');

    // 5. 未配置密钥（在建立 SSE 之前就返回 JSON 错误）
    r = await fetch(base + '/api/name', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requirement: '男孩', model: 'doubao' }),
    });
    j = await r.json();
    assert(r.status === 500 && /DOUBAO_API_KEY/.test(j.error), '未配置密钥返回 500 并提示环境变量名');

    // 6. mock 上游：完整 SSE 流式链路
    cfg.doubao.apiKey = 'test-key-123';
    cfg.doubao.baseURL = mockUrl;

    r = await fetch(base + '/api/name', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requirement: '男孩，国风', model: 'doubao', style: 'guofeng' }),
    });
    assert(
      r.status === 200 && (r.headers.get('content-type') || '').includes('text/event-stream'),
      '合法请求返回 200 与 text/event-stream'
    );
    const sse = await readSSE(r);
    assert(sse.includes('"type":"meta"') && sse.includes('doubao'), 'SSE 先发送 meta 事件');
    assert(sse.includes('清风') && sse.includes('读音') && sse.includes('寓意'), 'SSE 逐段转发模型增量内容');
    assert(sse.includes('"type":"done"'), 'SSE 以 done 事件正常结束');
    assert(sse.includes('skipped') || sse.includes('saved'), '未配置 Supabase 时发送 saved 跳过/结果事件');

    assert(mock.received.length === 1, 'mock 上游恰好收到 1 次请求');
    const req0 = mock.received[0];
    assert(req0.url === '/chat/completions', '上游请求路径为 /chat/completions');
    assert(req0.auth === 'Bearer test-key-123', '上游鉴权头为 Authorization: Bearer <key>');
    const reqBody = JSON.parse(req0.body);
    assert(reqBody.stream === true, '上游请求体 stream=true');
    assert(reqBody.model === cfg.doubao.model, '上游请求体 model 取自 modelConfigMap');
    assert(Array.isArray(reqBody.messages) && reqBody.messages.length === 2, '上游携带 system + user 两条消息');
    assert(/男孩，国风/.test(reqBody.messages[1].content), '用户需求被正确传入 user 消息');

    // 7. history 接口在未配置 Supabase 时优雅降级
    r = await fetch(base + '/api/history');
    j = await r.json();
    assert(r.status === 503 && Array.isArray(j.items) && j.items.length === 0, '未配置 Supabase 时 /api/history 返回 503 与空列表');

    // 8. 静态首页
    r = await fetch(base + '/');
    const html = await r.text();
    assert(r.status === 200 && html.includes('AI 起名平台') && html.includes('/api/name'), '根路径返回 index.html 且包含前端逻辑');

    // 9. 未知静态路径 404
    r = await fetch(base + '/not-exist-page');
    assert(r.status === 404, '未知静态路径返回 404');

    console.log('\n================ 测试结果 ================');
    results.forEach(([s, m]) => console.log(s === 'PASS' ? '  [PASS] ' : '  [FAIL] ', m));
    const failed = results.filter((x) => x[0] === 'FAIL').length;
    console.log('==========================================');
    console.log('通过 ' + (results.length - failed) + '/' + results.length);
    process.exitCode = failed ? 1 : 0;
  } catch (e) {
    console.error('\n测试异常：', e);
    process.exitCode = 1;
  } finally {
    server.close();
    mock.server.close();
    Object.keys(cfg).forEach((k) => {
      cfg[k].apiKey = original[k].apiKey;
      cfg[k].baseURL = original[k].baseURL;
    });
  }
})();
