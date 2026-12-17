/**
 * AI 起名平台 —— 流式起名接口（Vercel Serverless Function）
 *
 * 一个文件完成三件事：
 *   1. modelConfigMap：把豆包 / DeepSeek / 通义千问 / Kimi 的地址、密钥、模型名集中配置；
 *   2. 一套共用调用代码：四家都提供 OpenAI 兼容网关（/chat/completions + SSE），
 *      循环读取配置即可，不需要为每个模型单独写调用分支；
 *   3. 把“用户需求 + 生成的名字方案 + 使用的模型”写入 Supabase 的 name_history 表。
 *
 * 前端通过 SSE（text/event-stream）逐字接收结果，实现“边生成边显示”。
 */

require('dotenv').config();

// ---------------------------------------------------------------------------
// 1. 模型配置表 modelConfigMap
//    每个配置项包含：label（展示名）、baseURL、apiKey、model、apiKeyEnv（用于报错提示）
//    密钥一律从环境变量读取，绝不写死在代码里。
// ---------------------------------------------------------------------------
const modelConfigMap = {
  doubao: {
    label: '豆包（火山方舟）',
    baseURL: process.env.DOUBAO_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v1',
    apiKey: process.env.DOUBAO_API_KEY || '',
    model: process.env.DOUBAO_MODEL || 'doubao-seed-2-2-turbo-261215',
    apiKeyEnv: 'DOUBAO_API_KEY',
  },
  deepseek: {
    label: 'DeepSeek',
    baseURL: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1',
    apiKey: process.env.DEEPSEEK_API_KEY || '',
    model: process.env.DEEPSEEK_MODEL || 'deepseek-v4-flash',
    apiKeyEnv: 'DEEPSEEK_API_KEY',
  },
  qwen: {
    label: '通义千问（DashScope 兼容模式）',
    baseURL: process.env.QWEN_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKey: process.env.QWEN_API_KEY || '',
    model: process.env.QWEN_MODEL || 'qwen-plus',
    apiKeyEnv: 'QWEN_API_KEY',
  },
  kimi: {
    label: 'Kimi（月之暗面）',
    baseURL: process.env.KIMI_BASE_URL || 'https://api.moonshot.cn/v1',
    apiKey: process.env.KIMI_API_KEY || '',
    model: process.env.KIMI_MODEL || 'moonshot-v1-8k',
    apiKeyEnv: 'KIMI_API_KEY',
  },
};

const STYLE_MAP = {
  guofeng: '国风古典（侧重诗词典故、汉字音韵、寓意典雅）',
  modern: '现代简约（简洁好听、适合当代人名或品牌名）',
  english: '英文名字（地道英文名，附中文音译、含义与发音）',
  general: '不限风格（综合给出多种风格的名字）',
};

const SYSTEM_PROMPT = [
  '你是一位资深起名专家，精通中国诗词典故、汉字音韵、姓名学寓意，也熟悉现代品牌命名与英文命名。',
  '请根据用户的起名需求，给出恰好 3 组名字方案。',
  '每组方案严格使用如下 Markdown 结构：',
  '### 方案一：名字',
  '- **读音**：（拼音或英文发音）',
  '- **寓意**：（名字的含义与寄托）',
  '- **出处/解释**：（典故、字义或命名思路，要有依据）',
  '- **适合场景**：（人名/品牌/网名等）',
  '三组方案之间用一行 --- 分隔。',
  '要求：',
  '1. 贴合用户给出的性别、风格、姓氏、字数等要求；用户未指定姓氏时可给出合适名字并说明。',
  '2. 寓意解释具体、有文化依据，不要空泛堆砌辞藻。',
  '3. 只输出 3 组方案本身，不要输出开场白、结束语或额外说明。',
  '4. 若用户要求英文名，给出地道英文名、中文音译、含义与发音。',
].join('\n');

// ---------------------------------------------------------------------------
// 2. 工具函数
// ---------------------------------------------------------------------------

function sendJson(res, status, obj) {
  if (res.headersSent) {
    try { res.end(); } catch (_) { /* ignore */ }
    return;
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(obj));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk.toString('utf8');
      if (raw.length > 1_000_000) {
        reject(new Error('请求体过大'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

/**
 * 统一的 OpenAI 兼容流式调用。
 * 四家平台的 /chat/completions 入参（messages、stream:true）、
 * SSE 分片格式、delta.content 结构、Authorization: Bearer 鉴权完全对齐。
 *
 * @param {object} opts
 * @param {object} opts.config  modelConfigMap 中的一项
 * @param {Array}  opts.messages OpenAI 格式消息数组
 * @param {AbortSignal} opts.signal 用于客户端断开时中止上游请求
 * @param {(delta:string)=>void} opts.onDelta 每收到一段增量文本时回调
 */
async function streamOpenAICompatible({ config, messages, signal, onDelta }) {
  const url = config.baseURL.replace(/\/+$/, '') + '/chat/completions';

  let resp;
  try {
    resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + config.apiKey,
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        stream: true,
        temperature: 0.8,
      }),
      signal,
    });
  } catch (e) {
    if (e && e.name === 'AbortError') throw e;
    throw new Error('无法连接模型接口 ' + url + '：' + e.message);
  }

  if (!resp.ok || !resp.body) {
    const errText = await resp.text().catch(() => '');
    let detail = errText;
    try {
      const j = JSON.parse(errText);
      detail = (j.error && (j.error.message || j.error.code)) || j.message || errText;
    } catch (_) { /* 保留原始文本 */ }
    const err = new Error('模型接口返回 HTTP ' + resp.status + '：' + (detail || resp.statusText));
    err.status = resp.status;
    throw err;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let gotAny = false;

  const handleLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    let json;
    try {
      json = JSON.parse(payload);
    } catch (_) {
      return; // 忽略心跳/不完整分片
    }
    const delta = json && json.choices && json.choices[0] &&
      json.choices[0].delta && json.choices[0].delta.content;
    if (delta) {
      gotAny = true;
      onDelta(delta);
    }
  };

  // 按行解析 SSE，buffer 处理跨 chunk 的半行
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newlineIndex;
    while ((newlineIndex = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newlineIndex);
      buffer = buffer.slice(newlineIndex + 1);
      handleLine(line);
    }
  }
  if (buffer.trim()) handleLine(buffer);

  if (!gotAny) {
    throw new Error('模型已连接但没有返回任何内容，可能是模型名/接入点 ID 不正确，或该模型不支持流式输出。');
  }
}

// ---------------------------------------------------------------------------
// 3. Supabase 历史记录
// ---------------------------------------------------------------------------

function getSupabaseClient() {
  const url = process.env.SUPABASE_URL;
  // 优先使用 service_role（仅在后端，绕过 RLS）；没有则用 anon key（受 RLS 策略约束）
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  const { createClient } = require('@supabase/supabase-js');
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function saveHistory({ userRequirement, nameResult, modelName }) {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { skipped: true, reason: '未配置 SUPABASE_URL / SUPABASE_ANON_KEY，已跳过历史保存' };
  }
  const { data, error } = await supabase
    .from('name_history')
    .insert({
      user_requirement: userRequirement,
      name_result: nameResult,
      model_name: modelName,
    })
    .select('id')
    .single();
  if (error) {
    throw new Error(error.message);
  }
  return { skipped: false, id: data && data.id };
}

// ---------------------------------------------------------------------------
// 4. 主处理函数（Vercel 与本地 http 服务共用同一套 (req, res) 签名）
// ---------------------------------------------------------------------------

async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: '仅支持 POST 请求' });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (e) {
    return sendJson(res, 400, { error: '请求体不是合法 JSON：' + e.message });
  }

  const requirement = String(body.requirement || '').trim();
  const modelKey = String(body.model || 'doubao').trim();
  const styleKey = String(body.style || 'general').trim();

  if (!requirement) {
    return sendJson(res, 400, { error: '请先填写起名需求（例如：男孩、国风、简约）' });
  }
  if (requirement.length > 500) {
    return sendJson(res, 400, { error: '起名需求请控制在 500 字以内' });
  }

  const config = modelConfigMap[modelKey];
  if (!config) {
    return sendJson(res, 400, {
      error: '不支持的模型：' + modelKey + '，可选：' + Object.keys(modelConfigMap).join('、'),
    });
  }
  if (!config.apiKey) {
    return sendJson(res, 500, {
      error: '未配置 ' + config.apiKeyEnv + '。请在项目根目录 .env（本地）或 Vercel 环境变量中填写后重新部署/重启。',
    });
  }

  const styleLabel = STYLE_MAP[styleKey] || STYLE_MAP.general;

  // 建立 SSE 流式响应
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  const send = (obj) => {
    if (!res.writableEnded) res.write('data: ' + JSON.stringify(obj) + '\n\n');
  };

  // 客户端关闭页面/点击停止时，中止上游模型请求，避免继续计费
  const controller = new AbortController();
  req.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  send({ type: 'meta', model: modelKey, label: config.label, style: styleLabel });

  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content:
        '起名需求：' + requirement +
        '\n期望风格：' + styleLabel +
        '\n请严格按系统提示的 Markdown 结构，输出恰好 3 组名字方案。',
    },
  ];

  let fullText = '';
  try {
    await streamOpenAICompatible({
      config,
      messages,
      signal: controller.signal,
      onDelta: (delta) => {
        fullText += delta;
        send({ type: 'delta', content: delta });
      },
    });

    // 流式输出完成后保存历史；保存失败不影响已经生成的内容
    try {
      const saved = await saveHistory({
        userRequirement: '【' + styleLabel.split('（')[0] + '】' + requirement,
        nameResult: fullText,
        modelName: modelKey,
      });
      if (saved.skipped) {
        send({ type: 'saved', skipped: true, reason: saved.reason });
      } else {
        send({ type: 'saved', id: saved.id });
      }
    } catch (e) {
      send({ type: 'saved', error: '历史记录保存失败：' + e.message });
    }

    send({ type: 'done' });
    res.end();
  } catch (e) {
    if (e && e.name === 'AbortError') {
      send({ type: 'aborted' });
      res.end();
      return;
    }
    send({ type: 'error', message: e.message || String(e) });
    res.end();
  }
}

module.exports = handler;
module.exports.handler = handler;
module.exports.modelConfigMap = modelConfigMap;
module.exports.STYLE_MAP = STYLE_MAP;
module.exports.SYSTEM_PROMPT = SYSTEM_PROMPT;
