const crypto = require("crypto");
const { env, truncateUtf8, postJson, postForm, tools } = require("./notify-http");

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

// webhook 里若已带过 timestamp/sign，先剔除，避免拼出两组参数被服务端取到旧的那组。
function stripSignParams(url) {
  const mark = url.indexOf("?");
  if (mark < 0) return url;
  const kept = url.slice(mark + 1).split("&").filter((part) => !/^(timestamp|sign)=/i.test(part));
  return kept.length ? `${url.slice(0, mark)}?${kept.join("&")}` : url.slice(0, mark);
}

// 与 WorkBuddy-Daily 的 requests.utils.quote(sign) 完全一致：quote 默认 safe='/'，
// base64 里的 "/" 原样保留，"+" 与 "=" 才做 %XX 编码。encodeURIComponent 会把 "/" 编成
// %2F，遇到不解码 %2F 的网关时 sign 就对不上，钉钉报「机器人发送签名不匹配」。
function quoteSign(sign) {
  return encodeURIComponent(sign).replace(/%2F/gi, "/");
}

async function dingtalkNotify(title, content) {
  let url = env("HEYBOX_DINGTALK_WEBHOOK");
  if (!url) return false;
  const secret = env("HEYBOX_DINGTALK_SECRET");
  if (secret) {
    const timestamp = String(Date.now());
    const sign = crypto.createHmac("sha256", secret).update(`${timestamp}\n${secret}`).digest("base64");
    const base = stripSignParams(url);
    url = `${base}${base.includes("?") ? "&" : "?"}timestamp=${timestamp}&sign=${quoteSign(sign)}`;
  }
  // 与 WorkBuddy-Daily 一致走 text 消息：Markdown 消息会把单个 \n 当软换行压成一行，
  // 纯文本消息的 \n 才是真正的回车。关键词/加签校验不受影响。
  const { payload } = await postJson(url, {
    msgtype: "text",
    text: { content: truncateUtf8(content, 18000) },
  });
  if (payload?.errcode === 0) {
    tools.log("📢 钉钉推送成功");
    return true;
  }
  tools.log(`📢 钉钉推送失败: ${tools.toText(payload?.errmsg).slice(0, 80)}`);
  return false;
}

module.exports = {
  pushplusNotify,
  barkNotify,
  wxpusherNotify,
  serverchanNotify,
  wecomNotify,
  dingtalkNotify,
};
