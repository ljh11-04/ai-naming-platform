/**
 * 前端配置接口（Vercel Serverless Function）
 * GET /api/config
 * 只返回“有哪些模型、各自是否已配置密钥、支持哪些风格、Supabase 是否可用”，
 * 绝不返回任何密钥明文。前端据此渲染下拉框与状态提示。
 */

require('dotenv').config();

const nameModule = require('./name');
const modelConfigMap = nameModule.modelConfigMap;
const STYLE_MAP = nameModule.STYLE_MAP;

function sendJson(res, status, obj) {
  if (res.headersSent) {
    try { res.end(); } catch (_) { /* ignore */ }
    return;
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(obj));
}

async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { error: '仅支持 GET 请求' });
  }

  const models = Object.keys(modelConfigMap).map((key) => {
    const c = modelConfigMap[key];
    return {
      key,
      label: c.label,
      model: c.model,
      configured: Boolean(c.apiKey),
    };
  });

  const styles = Object.keys(STYLE_MAP).map((key) => ({
    key,
    label: STYLE_MAP[key].split('（')[0],
  }));

  const supabaseConfigured = Boolean(
    process.env.SUPABASE_URL &&
    (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY)
  );

  return sendJson(res, 200, { models, styles, supabaseConfigured });
}

module.exports = handler;
module.exports.handler = handler;
