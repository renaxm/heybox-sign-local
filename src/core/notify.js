const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { URLSearchParams } = require("url");
const HttpClient = require("./http");
const tools = require("./tools");

const NOTIFY_TITLE = "小黑盒每日任务";
const DIVIDER = "━━━━━━━━━━━━━━━━━━━━━━";

// 通知变量统一使用 HEYBOX_ 前缀，避免与 WorkBuddy-Daily 的同名变量冲突。
const ENV_KEYS = Object.freeze([
  "HEYBOX_PUSHPLUS_TOKEN",
  "HEYBOX_BARK_URL",
  "HEYBOX_WXPUSHER_APP_TOKEN",
  "HEYBOX_WXPUSHER_UID",
  "HEYBOX_SERVERCHAN_SENDKEY",
  "HEYBOX_WECOM_WEBHOOK",
  "HEYBOX_DINGTALK_WEBHOOK",
  "HEYBOX_DINGTALK_SECRET",
  "HEYBOX_QL_CLIENT_ID",
  "HEYBOX_QL_CLIENT_SECRET",
  "HEYBOX_QL_URL",
  "HEYBOX_QL_DIR",
  "HEYBOX_QL_TOKEN",
]);

const http = new HttpClient({ timeoutMs: 20000, retries: 0 });

function env(name) {
  return tools.toText(process.env[name]);
}

function hasAnyConfig() {
  return ENV_KEYS.some((key) => Boolean(env(key)));
}

function truncateUtf8(text, maxBytes) {
  const buffer = Buffer.from(String(text || ""), "utf8");
  if (buffer.length <= maxBytes) return String(text || "");
  return buffer.subarray(0, maxBytes).toString("utf8").replace(/[\uD800-\uDBFF]$/, "") + "\n...(内容过长已截断)";
}

async function request(options) {
  const response = await http.request(options);
  return { statusCode: response.statusCode, payload: response.result };
}

async function postJson(url, payload, headers = {}) {
  return request({
    method: "POST",
    url,
    headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
    body: JSON.stringify(payload),
  });
}

async function postForm(url, payload, headers = {}) {
  return request({
    method: "POST",
    url,
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", ...headers },
    body: new URLSearchParams(payload).toString(),
  });
}

async function putJson(url, payload, headers = {}) {
  return request({
    method: "PUT",
    url,
    headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
    body: JSON.stringify(payload),
  });
}

async function getJson(url, headers = {}) {
  return request({ method: "GET", url, headers: { Accept: "application/json", ...headers } });
}

async function pushplusNotify(title, content) {
  const token = env("HEYBOX_PUSHPLUS_TOKEN");
  if (!token) return false;
  const { payload } = await postJson("https://www.pushplus.plus/send", {
    token,
    title,
    content: content.length > 18000 ? `${content.slice(0, 18000)}\n...(内容过长已截断)` : content,
    template: "markdown",
  });
  if (payload?.code === 200) {
    tools.log("📢 PushPlus 推送成功");
    return true;
  }
  tools.log(`📢 PushPlus 推送失败: ${tools.toText(payload?.msg).slice(0, 80)}`);
  return false;
}

async function barkNotify(title, content) {
  const url = env("HEYBOX_BARK_URL").replace(/\/+$/, "");
  if (!url) return false;
  const { payload } = await postJson(url, { title, body: content, group: "小黑盒" });
  if (payload?.code === 200) {
    tools.log("📢 Bark 推送成功");
    return true;
  }
  tools.log(`📢 Bark 推送失败: ${tools.toText(payload?.message).slice(0, 80)}`);
  return false;
}

async function wxpusherNotify(title, content) {
  const token = env("HEYBOX_WXPUSHER_APP_TOKEN");
  const uids = env("HEYBOX_WXPUSHER_UID").split(/[,;，\s]+/).filter(Boolean);
  if (!token || !uids.length) return false;
  const { payload } = await postJson("https://wxpusher.zjiecode.com/api/send/message", {
    appToken: token,
    content,
    summary: title.slice(0, 100),
    contentType: 3,
    uids,
    verifyPayType: 0,
  });
  if (payload?.code === 1000) {
    const delivered = (Array.isArray(payload.data) ? payload.data : []).filter((item) => item?.code === 1000);
    if (delivered.length) {
      tools.log(`📢 WxPusher 推送成功（${delivered.length}/${uids.length} 个接收人）`);
      return true;
    }
    tools.log("📢 WxPusher 未送达：没有接收人返回成功状态");
    return false;
  }
  tools.log(`📢 WxPusher 推送失败: ${tools.toText(payload?.msg).slice(0, 80)}`);
  return false;
}

async function serverchanNotify(title, content) {
  const key = env("HEYBOX_SERVERCHAN_SENDKEY");
  if (!key) return false;
  const match = key.match(/^sctp(\d+)t/);
  const url = match
    ? `https://${match[1]}.push.ft07.com/send/${key}.send`
    : `https://sctapi.ftqq.com/${key}.send`;
  const { payload } = await postForm(url, {
    title: title.replace(/[\r\n]+/g, " ").trim(),
    desp: content.length > 30000 ? `${content.slice(0, 30000)}\n...(内容过长已截断)` : content,
  });
  if (payload?.code === 0) {
    tools.log("📢 Server酱 推送成功");
    return true;
  }
  tools.log(`📢 Server酱 推送失败: ${tools.toText(payload?.message).slice(0, 80)}`);
  return false;
}

async function wecomNotify(title, content) {
  const raw = env("HEYBOX_WECOM_WEBHOOK");
  if (!raw) return false;
  const url = raw.startsWith("http")
    ? raw
    : `https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=${raw}`;
  const { payload } = await postJson(url, {
    msgtype: "markdown",
    markdown: { content: truncateUtf8(content, 3800) },
  });
  if (payload?.errcode === 0) {
    tools.log("📢 企业微信推送成功");
    return true;
  }
  tools.log(`📢 企业微信推送失败: ${tools.toText(payload?.errmsg).slice(0, 80)}`);
  return false;
}

async function dingtalkNotify(title, content) {
  let url = env("HEYBOX_DINGTALK_WEBHOOK");
  if (!url) return false;
  const secret = env("HEYBOX_DINGTALK_SECRET");
  if (secret) {
    const timestamp = String(Date.now());
    const sign = crypto.createHmac("sha256", secret).update(`${timestamp}\n${secret}`).digest("base64");
    url += `${url.includes("?") ? "&" : "?"}timestamp=${timestamp}&sign=${encodeURIComponent(sign)}`;
  }
  const { payload } = await postJson(url, {
    msgtype: "markdown",
    markdown: { title, text: truncateUtf8(content, 18000) },
  });
  if (payload?.errcode === 0) {
    tools.log("📢 钉钉推送成功");
    return true;
  }
  tools.log(`📢 钉钉推送失败: ${tools.toText(payload?.errmsg).slice(0, 80)}`);
  return false;
}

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

const CHANNELS = [
  ["PushPlus", pushplusNotify],
  ["Bark", barkNotify],
  ["WxPusher", wxpusherNotify],
  ["Server酱", serverchanNotify],
  ["企业微信", wecomNotify],
  ["钉钉", dingtalkNotify],
  ["青龙默认通知", qinglongNotify],
];

async function sendNotifyAll(title, content) {
  const results = [];
  for (const [name, channel] of CHANNELS) {
    try {
      results.push(Boolean(await channel(title, content)));
    } catch (error) {
      tools.log(`📢 ${name}异常: ${String(error?.message || error).slice(0, 120)}`);
      results.push(false);
    }
  }
  if (!hasAnyConfig()) tools.log("ℹ️ 未配置 HEYBOX_ 推送渠道，跳过通知");
  return results.some(Boolean);
}

async function sendReport(report, hasFailure = false) {
  const mode = (env("HEYBOX_NOTIFY") || "always").toLowerCase();
  if (["0", "off", "no", "false", "none"].includes(mode)) return false;
  if (mode === "fail" && !hasFailure) {
    tools.log("ℹ️ 本轮无异常，按 HEYBOX_NOTIFY=fail 跳过推送");
    return false;
  }
  return sendNotifyAll(NOTIFY_TITLE, report);
}

function md(text) {
  return String(text ?? "")
    .replace(/([\\`*_{}\[\]()#+\-.!|>:])/g, "\\$1")
    .replace(/\//g, "\\/");
}

function formatBeijingTime(input = Date.now()) {
  const millis = input instanceof Date ? input.getTime() : Number(input) || Date.now();
  const date = new Date(millis + 8 * 60 * 60 * 1000);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

function classifyTask(task) {
  if (task?.unsupported) return { symbol: "⏭️", state: "skipped", detail: "暂不支持，已跳过" };
  if (task?.failed || task?.state !== "finish") return { symbol: "❌", state: "failed", detail: "未完成" };
  if (task?.taskType === "sign") return { symbol: "📌", state: "done", detail: "今日已签" };
  return { symbol: "✅", state: "done", detail: "已完成" };
}

function buildHeyboxReport(summaries = [], options = {}) {
  const accounts = Array.isArray(summaries) ? summaries : [];
  const accountErrorCount = Number(options.accountErrorCount) || 0;
  const totalAccounts = accounts.length + accountErrorCount;
  const okAccounts = accounts.filter((item) => item?.ok && !item?.error).length;
  const normal = okAccounts === totalAccounts;
  const heading = normal ? "✅ 小黑盒每日任务完成" : "⚠️ 小黑盒每日任务存在异常";

  const lines = [
    `### ${heading} · ${md(`${okAccounts}/${totalAccounts}`)} 账号正常`,
    DIVIDER,
  ];
  const totals = { tasks: 0, done: 0, skipped: 0, failed: 0 };

  accounts.forEach((summary, index) => {
    const tasks = Array.isArray(summary?.tasks) ? summary.tasks : [];
    const stats = { done: 0, skipped: 0, failed: 0 };
    const taskLines = tasks.map((task, taskIndex) => {
      const classified = classifyTask(task);
      stats[classified.state] += 1;
      return `${classified.symbol} ${md(`[${taskIndex + 1}/${tasks.length}]`)} ` +
        `${md(task?.title || "未命名任务")} —— ${md(classified.detail)}`;
    });

    lines.push(`👤 账号${index + 1} （黑盒ID\\: ${md(summary?.heyboxId || "未知")}）`);
    lines.push(`🔔任务 ${tasks.length} ｜ ✅ 完成 ${stats.done} ｜ ⏭️ 跳过 ${stats.skipped} ｜ ❌ 失败 ${stats.failed}`);
    lines.push(`🎖️ 当前H币 ${md(summary?.coin || "未知")}`);
    if (summary?.error) lines.push(`❌ 账号执行异常 —— ${md(summary.error)}`);
    lines.push(...taskLines);

    totals.tasks += tasks.length;
    totals.done += stats.done;
    totals.skipped += stats.skipped;
    totals.failed += stats.failed;
  });

  lines.push(DIVIDER);
  lines.push(`📊 合计：任务 ${totals.tasks} · 完成 ${totals.done} · 跳过 ${totals.skipped} · 失败 ${totals.failed}`);
  lines.push(`🕐 ${md(formatBeijingTime(options.now))}`);
  return lines.join("\n");
}

module.exports = {
  NOTIFY_TITLE,
  ENV_KEYS,
  md,
  formatBeijingTime,
  buildHeyboxReport,
  sendNotifyAll,
  sendReport,
};
