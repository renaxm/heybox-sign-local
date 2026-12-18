const path = require("path");
const tools = require("./tools");

const $ = {
  ...tools,
  name: "",
  startTime: Date.now(),
  env: {},
  args: [],
  userIdx: 0,
  userList: [],
  userCount: 0,
  accountErrorCount: 0,

  parse_env() {
    const scriptName = require.main ? path.basename(require.main.filename, ".js") : "";
    if (scriptName) {
      const prefix = `${scriptName}_`;
      for (const key of Object.keys(process.env)) {
        if (key.startsWith(prefix)) this.env[key.slice(prefix.length)] = process.env[key];
      }
    }
    this.args.push(...process.argv.slice(2));
  },

  print_env() {
    this.log("-------------------------");
    this.log("读取到的脚本变量:");
    const keys = Object.keys(this.env);
    for (const key of keys) {
      this.log(`${key}: ${this.env[key]}`);
    }
    this.log("-------------------------");
  },

  async read_env(AccountClass, dataName = null) {
    this.print_env();
    const keys = Array.isArray(dataName) ? dataName : [dataName].filter(Boolean);
    const values = [];
    for (const key of keys) values.push(...this.splitEnv(process.env[key]));
    if (this.env.data) values.push(...this.splitEnv(this.env.data));
    if (!values.length && this.args.length) values.push(...this.args);

    if (!values.length) throw new Error(`缺少账号配置 ${keys.join(" / ") || "data"}`);
    for (const value of values) {
      const index = ++this.userIdx;
      try {
        const user = new AccountClass(value);
        user.index = index;
        this.userList.push(user);
      } catch (error) {
        this.accountErrorCount += 1;
        process.exitCode = 1;
        this.log(`账号[${index}]初始化失败: ${error.message}`);
      }
    }
    this.userCount = this.userList.length;
    this.log(`共读取到${this.userCount}个账号`);
    this.log("-------------------------");
    return this.userCount > 0;
  },

  start(script) {
    this.name = script.name || "";
    this.log(`[${this.name}]开始运行\n`, { time: true });
    this.parse_env();
    script
      .run()
      .catch((error) => {
        console.log(error);
        process.exitCode = 1;
      })
      .finally(() => this.exitNow());
  },

  async exitNow() {
    const consumeTime = (Date.now() - this.startTime) / 1000;
    this.log(`\n[${this.name}]运行结束，共运行了${consumeTime}秒`, { time: true });
  },
};

module.exports = $;
