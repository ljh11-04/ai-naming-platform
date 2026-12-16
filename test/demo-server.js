/**
 * 免密钥演示服务器（仅用于预览界面与流式效果，返回的是内置假数据，不是真实 AI）。
 *
 * 运行：npm run demo
 * 然后打开 http://localhost:3001
 *
 * 它会：
 *   1. 在本地启动一个 mock 的 OpenAI 兼容上游，按字符块模拟 SSE 流式返回；
 *   2. 用演示密钥和 mock 地址启动真实的 api/name.js 与静态页面。
 * 这样在没有任何真实 API Key 时，也能完整看到“逐字流式生成 + Markdown 排版”的效果。
 * 接入真实模型时请改用 `npm run dev` 并在 .env 填写真实密钥。
 */

const http = require('http');

// 必须在 require api/name.js（经由 local-dev-server）之前设置，模块加载时读取
process.env.DOUBAO_API_KEY = 'demo-key-not-real';

const MOCK_RESULT = [
  '### 方案一：景行',
  '- **读音**：jǐng xíng',
  '- **寓意**：景行大道、光明磊落，寓意品德高尚、行为端正，令人景仰。',
  '- **出处/解释**：出自《诗经·小雅·车舝》“高山仰止，景行行止”，司马迁曾引此句赞美孔子。',
  '- **适合场景**：男孩人名、文化教育类品牌',
  '',
  '---',
  '',
  '### 方案二：清晏',
  '- **读音**：qīng yàn',
  '- **寓意**：河清海晏、岁月安宁，寓意一生顺遂、清朗平和。',
  '- **出处/解释**：“河清海晏”出自郑锡《日中有王子赋》，“清晏”兼具清朗与安和之意。',
  '- **适合场景**：男孩人名、书院或茶社品牌',
  '',
  '---',
  '',
  '### 方案三：知珩',
  '- **读音**：zhī héng',
  '- **寓意**：知书达理，珩为佩玉之上横玉，寓意温润而有担当。',
  '- **出处/解释**：“珩”为古代玉饰，君子佩玉；“知”取知行合一、内外兼修。',
  '- **适合场景**：男孩人名、文化教育类品牌',
].join('\n');

const mockUpstream = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    const chars = Array.from(MOCK_RESULT);
    let i = 0;
    const timer = setInterval(() => {
      const chunk = chars.slice(i, i + 3).join('');
      i += 3;
      if (chunk) {
        res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: chunk } }] }) + '\n\n');
      }
      if (i >= chars.length) {
        clearInterval(timer);
        res.write('data: [DONE]\n\n');
        res.end();
      }
    }, 16);
  });
});

mockUpstream.listen(0, '127.0.0.1', () => {
  process.env.DOUBAO_BASE_URL = 'http://127.0.0.1:' + mockUpstream.address().port;
  const port = process.env.DEMO_PORT || '3001';
  const { createServer } = require('../scripts/local-dev-server');
  const server = createServer();
  server.listen(port, () => {
    console.log('');
    console.log('  [演示模式] 使用内置假数据模拟流式输出，并非真实 AI 生成');
    console.log('  浏览器打开： http://localhost:' + port);
    console.log('  停止服务：   Ctrl + C');
    console.log('');
  });
});
