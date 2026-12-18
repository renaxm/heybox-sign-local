// 官方 tools.time() 按本地时区取值，而通知/抢券固定 UTC+8；统一 TZ 后日志与业务时间一致。
process.env.TZ = "Asia/Shanghai";

const $ = require("./frame");
const BasicAccount = require("./basic");
const Cache = require("./cache");
const HttpClient = require("./http");
const tools = require("./tools");
const paths = require("./paths");

module.exports = {
  $,
  BasicAccount,
  Cache,
  HttpClient,
  tools,
  paths,
  // 只有每日任务脚本使用通知，惰性加载避免其余脚本引入整套通知依赖。
  get notify() {
    return require("./notify");
  },
};
