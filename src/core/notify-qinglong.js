const fs = require("fs");
const path = require("path");
const { URLSearchParams } = require("url");
const { env, postJson, putJson, getJson, tools } = require("./notify-http");

function qlBase() {
  return (env("HEYBOX_QL_URL") || "http://127.0.0.1:5700").replace(/\/+$/, "");
}

async function qlOpenToken() {
  const cid = env("HEYBOX_QL_CLIENT_ID");
  const sec = env("HEYBOX_QL_CLIENT_SECRET");
  if (!cid || !sec) return "";
  const params = new URLSearchParams({ client_id: cid, client_secret: sec });
  const { payload } = await getJson(`${qlBase()}/open/auth/token?${params}`);
  return tools.toText(payload?.data?.token);
}

function qlLegacyToken() {
  const explicit = env("HEYBOX_QL_TOKEN");
  if (explicit) return explicit;
  const qlDir = env("HEYBOX_QL_DIR") || "/ql";
  for (const relative of ["config/auth.json", "data/config/auth.json"]) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(qlDir, relative), "utf8"));
      if (data?.token) return tools.toText(data.token);
    } catch {
      // 非青龙环境或文件不存在时静默跳过。
    }
  }
  return "";
}

async function qinglongNotify(title, content) {
  const base = qlBase();
  const payload = { title, content };
  const openToken = await qlOpenToken();
  if (openToken) {
    const { statusCode, payload: result } = await putJson(
      `${base}/open/system/notify`,
      payload,
      { Authorization: `Bearer ${openToken}` },
    );
    if (statusCode === 200 && ["200", "0"].includes(String(result?.code))) {
      tools.log("📢 青龙通知推送成功（应用授权）");
      return true;
    }
    tools.log(`📢 青龙通知（应用授权）失败: HTTP ${statusCode}`);
  }

  const token = qlLegacyToken();
  if (!token) return false;
  for (const endpoint of ["/api/system/notify", "/api/system/message"]) {
    for (const useQuery of [false, true]) {
      try {
        const { statusCode, payload: result } = await postJson(
          `${base}${endpoint}${useQuery ? `?token=${token}` : ""}`,
          payload,
          useQuery ? {} : { Authorization: `Bearer ${token}` },
        );
        if (statusCode === 200 && ["200", "0"].includes(String(result?.code))) {
          tools.log("📢 青龙通知推送成功");
          return true;
        }
      } catch {
        // 旧版青龙路由与鉴权方式存在差异，逐个尝试。
      }
    }
  }
  tools.log("📢 青龙通知推送失败（检查面板通知渠道或应用授权权限）");
  return false;
}

module.exports = { qinglongNotify };
