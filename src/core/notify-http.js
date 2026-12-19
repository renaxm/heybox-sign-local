const { URLSearchParams } = require("url");
const HttpClient = require("./http");
const tools = require("./tools");

const http = new HttpClient({ timeoutMs: 20000, retries: 0 });

function env(name) {
  return tools.toText(process.env[name]);
}

function truncateUtf8(text, maxBytes) {
  const buffer = Buffer.from(String(text || ""), "utf8");
  if (buffer.length <= maxBytes) return String(text || "");
  return buffer.subarray(0, maxBytes).toString("utf8").replace(/[\uD800-\uDBFF]$/, "") + "\n...(内容过长已截断)";
}

async function request(options) {
  const response = await http.request(options);
  // headers.date 是服务端标准时间，钉钉加签时钟校准要用，不能丢。
  return { statusCode: response.statusCode, headers: response.headers, payload: response.result };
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

module.exports = { tools, env, truncateUtf8, postJson, postForm, putJson, getJson };
