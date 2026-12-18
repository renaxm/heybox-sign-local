const { env, tools } = require("./notify-http");
const channels = require("./notify-channels");
const { qinglongNotify } = require("./notify-qinglong");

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

function hasAnyConfig() {
  return ENV_KEYS.some((key) => Boolean(env(key)));
}

// 报告统一为纯文本；只有 md 渠道在发送端临时转换，text 渠道直接发原文。
const CHANNELS = [
  ["PushPlus", channels.pushplusNotify, "md"],
  ["Bark", channels.barkNotify, "text"],
  ["WxPusher", channels.wxpusherNotify, "md"],
  ["Server酱", channels.serverchanNotify, "md"],
  ["企业微信", channels.wecomNotify, "md"],
  ["钉钉", channels.dingtalkNotify, "text"],
  ["青龙默认通知", qinglongNotify, "text"],
];

// Markdown 里单个 \n 只是软换行，行尾两个空格才是硬换行（<br>）。
// 只有 PushPlus / WxPusher / Server酱 / 企业微信这些按 Markdown 渲染的渠道才需要转义与硬换行，
// 转换只发生在发送端，日志与纯文本渠道拿到的始终是不带反斜杠的干净文本。
function toMarkdown(report) {
  return String(report ?? "")
    .split("\n")
    .map((line, index) => `${index === 0 ? "### " : ""}${md(line)}`)
    .join("  \n");
}

// 兼容旧调用：把可能带 Markdown 转义的文本还原成纯文本（幂等，纯文本报告过一遍不变）。
function toPlainText(report) {
  return String(report ?? "")
    .replace(/\\(.)/g, "$1")
    .split("\n")
    .map((line) => line.replace(/^#{1,6}\s+/, "").replace(/[ \t]+$/, ""))
    .join("\n");
}

async function sendNotifyAll(title, report) {
  const mdText = toMarkdown(report);
  const plainText = toPlainText(report);
  const results = [];
  for (const [name, channel, mode] of CHANNELS) {
    try {
      results.push(Boolean(await channel(title, mode === "md" ? mdText : plainText)));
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
  // fresh=本轮实际执行并回查确认完成；否则是本轮开始前服务端已完成，两者不能混为一谈。
  if (task?.fresh) {
    return { symbol: "✅", state: "fresh", detail: task?.taskType === "sign" ? "本轮签到成功" : "本轮已完成" };
  }
  return { symbol: "📌", state: "done", detail: task?.taskType === "sign" ? "今日已签" : "今日已完成" };
}

function buildHeyboxReport(summaries = [], options = {}) {
  const accounts = Array.isArray(summaries) ? summaries : [];
  const accountErrorCount = Number(options.accountErrorCount) || 0;
  const totalAccounts = accounts.length + accountErrorCount;
  const okAccounts = accounts.filter((item) => item?.ok && !item?.error).length;
  const normal = okAccounts === totalAccounts;
  const heading = normal ? "✅ 小黑盒每日任务完成" : "⚠️ 小黑盒每日任务存在异常";

  const lines = [
    `${heading} · ${okAccounts}/${totalAccounts} 账号正常`,
    DIVIDER,
  ];
  const totals = { tasks: 0, fresh: 0, done: 0, skipped: 0, failed: 0 };

  accounts.forEach((summary, index) => {
    const tasks = Array.isArray(summary?.tasks) ? summary.tasks : [];
    const stats = { fresh: 0, done: 0, skipped: 0, failed: 0 };
    const taskLines = tasks.map((task, taskIndex) => {
      const classified = classifyTask(task);
      stats[classified.state] += 1;
      return `${classified.symbol} [${taskIndex + 1}/${tasks.length}] ` +
        `${task?.title || "未命名任务"} —— ${classified.detail}`;
    });
    const streak = tools.toText(summary?.signStreak);

    lines.push(`👤 账号${index + 1} （黑盒ID: ${summary?.heyboxId || "未知"}）`);
    lines.push(`🔔任务 ${tasks.length} ｜ ✅ 新签 ${stats.fresh} ｜ 📌 已签 ${stats.done} ｜ ⏭️ 跳过 ${stats.skipped} ｜ ❌ 失败 ${stats.failed}`);
    lines.push(`🎖️ 当前H币 ${summary?.coin || "未知"}${streak ? ` ｜ 🔥 连签 ${streak} 天` : ""}`);
    if (summary?.error) lines.push(`❌ 账号执行异常 —— ${summary.error}`);
    lines.push(...taskLines);

    totals.tasks += tasks.length;
    totals.fresh += stats.fresh;
    totals.done += stats.done;
    totals.skipped += stats.skipped;
    totals.failed += stats.failed;
  });

  lines.push(DIVIDER);
  lines.push(`📊 合计：任务 ${totals.tasks} · 新签 ${totals.fresh} · 已签 ${totals.done} · 跳过 ${totals.skipped} · 失败 ${totals.failed}`);
  lines.push(`🕐 ${formatBeijingTime(options.now)}`);
  return lines.join("\n");
}

module.exports = {
  NOTIFY_TITLE,
  ENV_KEYS,
  md,
  formatBeijingTime,
  buildHeyboxReport,
  toMarkdown,
  toPlainText,
  sendNotifyAll,
  sendReport,
};
