# 小黑盒脚本

> 一个与上游 [`yowiv08/heybox_sign`](https://github.com/yowiv08/heybox_sign) 保持接口兼容的本地增强版。接口路径、请求参数、环境变量、脚本文件名、npm scripts 与青龙运行命令均与上游一致。

| 部署方式 | 运行环境 | 依赖 | 账号 | 通知渠道 |
| --- | --- | --- | --- | --- |
| 青龙面板 / npm | Node.js 22+ | `got` | 多账号串行 | 7 种 webhook（含青龙） |

## 📑 目录

- [与上游的差异](#overview)
- [脚本清单](#scripts)
- [安装](#install)
- [账号配置](#account)
- [签名方式](#signature)
- [推送配置](#notify)
- [任务设置](#tasks)
- [输出与退出码](#output)

---

<a id="overview"></a>

## ✨ 与上游的差异

1. **通知**：删除原 `sendNotify.js` 内部通知，改用 `HEYBOX_` 前缀的多渠道通知；区分「新签 / 已签」、追加连签天数；日志统一纯文本，仅 Markdown 渠道在发送端做格式转换。
2. **签名**：App 签名与数据上报加密改为本地计算，不再依赖第三方 `hkey.qcciii.com`。
3. **回查**：签到状态回查由单次 800ms 改为递增轮询，避免服务端结算延迟被误报为失败。

> [!IMPORTANT]
> 所有接口路径、请求参数、任务 ID 与业务字段均与上游一致。
>
> 业务时间统一按北京时间（UTC+8）计算：入口固定 `TZ=Asia/Shanghai`，其余时间计算共用 `src/core/clock.js`；重复的券条目校验与分页游标规则抽为 `src/heybox/coupon-common.js`，未使用导入、不可达分支、重复校验与重复状态查询均已清理。与上游逐字节一致的支撑文件保持不变。

<a id="scripts"></a>

## 📜 脚本清单

| 脚本 | 功能 | 运行命令 |
| --- | --- | --- |
| `heybox_sign.js` | 签到、分享帖子、游戏详情和游戏评价，回查任务状态并输出 H 币 | `npm run heybox_sign` |
| `heybox_claim.js` | 分页读取普通游戏券，刷新会话并领取可领券 | `npm run heybox_claim` |
| `heybox_rush.js` | 发现限时券、解析开抢时间、预热会话和并发抢券 | `npm run heybox_rush` |
| `heybox_roll.js` | 发现抽奖活动、完成关注和分享、参与抽奖并查询盒券 | `npm run heybox_roll` |

<a id="install"></a>

## 📦 安装

需要 Node.js 22 或以上版本。

```bash
npm install
```

<a id="account"></a>

## 🔑 账号配置

环境变量 `heybox_ck` 填入 App 请求中的 Cookie。每日任务和抽奖任务需要 App 请求中的设备字段，直接附加在同一账号配置中。以下为 Android 配置示例：

```text
pkey=xxx;x_xhh_tokenid=xxx;imei=xxx;device_info=xxx;os_version=16;dw=411;channel=heybox_xiaomi;
```

| 配置字段 | Android 来源 | iOS 来源 |
| --- | --- | --- |
| `pkey`、`x_xhh_tokenid` | 请求头 Cookie 中的同名字段 | 请求头 Cookie 中的同名字段 |
| `imei` | 查询参数 `imei` | 查询参数 `device_id` 的原值 |
| `device_info` | 请求中的设备型号 | 请求中的设备型号 |
| `os_version` | 请求中的系统版本 | 请求中的系统版本 |
| `dw` | 请求中的屏幕宽度 | 请求中的屏幕宽度 |
| `channel` | 查询参数 `channel` 的原值 | 请求没有该字段时省略 |

> [!NOTE]
> iOS 将 `device_id` 原值填入配置字段 `imei`。设备型号、系统版本和屏幕宽度均使用实际请求值。`channel` 不参与 `hkey`、`_rnd` 的算法计算，有值时按原值发送，没有时省略。

**获取 Cookie**：使用 Reqable 保持小黑盒已登录，开启抓包后进入 **我 → 我的任务 → 我的钱包 → 明细**，搜索 `api.xiaoheihe.cn`，查看对应请求头的 `Cookie`，复制其中的 `pkey` 和 `x_xhh_tokenid`。

账号 ID 从 `pkey` 解析。多个账号用换行或 `&` 分隔，每个账号配置自己的设备字段。

**PowerShell**

```powershell
$env:heybox_ck = 'pkey=xxx;x_xhh_tokenid=xxx;imei=xxx;device_info=xxx;os_version=16;dw=411;channel=heybox_xiaomi;'
npm run heybox_sign
```

**Linux / macOS**

```bash
export heybox_ck='pkey=xxx;x_xhh_tokenid=xxx;imei=xxx;device_info=xxx;os_version=16;dw=411;channel=heybox_xiaomi;'
npm run heybox_sign
```

**青龙面板**：添加 `heybox_ck` 环境变量后，运行对应脚本：

```bash
task heybox_sign.js
task heybox_claim.js
task heybox_rush.js
task heybox_roll.js
```

<a id="signature"></a>

## 🔐 签名方式

上游 `yowiv08/heybox_sign` 的每个 App 请求都要先向第三方 `hkey.qcciii.com/hkey` 取 `hkey` / `_rnd` / `version` / `build`，`mode=report` 还依赖该服务加密上报数据。本仓库把这两处改为本地计算，**业务接口路径与参数完全不变**：

| 环节 | 上游 | 本仓库 |
| --- | --- | --- |
| App 请求签名 | `hkey.qcciii.com/hkey?mode=request` | 本地原生签名（APP 1.3.398 / build 1142 / shader 14 的 SHA-512 变体） |
| 上报数据加密 | 同一服务的 `mode=report` | 本地 gzip + AES-128-CBC + RSA 公钥加密 |
| 业务接口 | `/task/list_v2/`、`/task/sign_v3/sign`、`/task/sign_v3/get_sign_state`、`/account/data_report/` 等 | 与上游完全一致 |

签名结果字段（`hkey`、`_rnd`、`version`、`build`、`time`、`data`、`key`、`sid`）与第三方服务返回结构兼容，因此 `src/heybox/api.js` 只替换了签名来源，没有改动任何业务请求。

本地签名算法与上报加密参考 MIT 许可的 [`Cansiny0320/heybox-daily`](https://github.com/Cansiny0320/heybox-daily)，实现在 `src/heybox/native-signature.js`。

如需恢复上游行为，指向一个兼容的签名服务即可：

```text
heybox_hkey_api=https://你的兼容签名服务/hkey
```

不设置该变量时默认走本地签名，不需要解析或访问 `hkey.qcciii.com`。

> [!WARNING]
> 本地算法绑定 App 1.3.398 / build 1142 / shader 14。若官方 App 升级后接口不再接受该版本签名，需要同步更新 `src/heybox/native-signature.js` 的版本常量与算法，或用 `heybox_hkey_api` 指向新的兼容签名服务。

<a id="notify"></a>

## 🔔 推送配置

通知渠道与 `L0NE-6/WorkBuddy-Daily` 相同：PushPlus、Bark、WxPusher、Server酱、企业微信、钉钉和青龙面板默认通知。为避免与该项目同名变量冲突，本项目全部使用 `HEYBOX_` 前缀；配了哪个渠道就推哪个，原来的 `sendNotify.js` 内部通知方式已删除。

| 变量 | 说明 |
| --- | --- |
| `HEYBOX_PUSHPLUS_TOKEN` | PushPlus 推送令牌 |
| `HEYBOX_BARK_URL` | Bark 推送地址 |
| `HEYBOX_WXPUSHER_APP_TOKEN` | WxPusher 应用令牌（`AT_` 开头） |
| `HEYBOX_WXPUSHER_UID` | WxPusher 用户 UID，多个用逗号或分号分隔 |
| `HEYBOX_SERVERCHAN_SENDKEY` | Server酱 SendKey，兼容 `sctp` 方糖专属通道 |
| `HEYBOX_WECOM_WEBHOOK` | 企业微信群机器人完整 webhook 或仅 key |
| `HEYBOX_DINGTALK_WEBHOOK` | 钉钉群机器人 webhook |
| `HEYBOX_DINGTALK_SECRET` | 钉钉机器人加签密钥 |
| `HEYBOX_QL_CLIENT_ID` + `HEYBOX_QL_CLIENT_SECRET` | 青龙 2.18+ 应用授权，需勾选 `system` 权限 |
| `HEYBOX_QL_URL` | 青龙面板地址，默认 `http://127.0.0.1:5700` |
| `HEYBOX_QL_DIR` | 青龙旧版数据目录，默认 `/ql` |
| `HEYBOX_QL_TOKEN` | 青龙旧版面板 token |
| `HEYBOX_NOTIFY` | 推送策略：`always`（默认）/ `fail`（仅异常时）/ `0`（关闭） |

### 📊 报告样式

报告统一生成为**纯文本**：日志里打印的、钉钉 / Bark / 青龙默认通知收到的都是下面这份干净文本，没有 `###` 标题标记，也没有 `\/` `\:` `\[` `\-` 这类 Markdown 转义反斜杠，`\n` 就是真实回车。

```text
✅ 小黑盒每日任务完成 · 1/1 账号正常
━━━━━━━━━━━━━━━━━━━━━━
👤 账号1 （黑盒ID: 66713049）
🔔任务 4 ｜ ✅ 新签 0 ｜ 📌 已签 4 ｜ ⏭️ 跳过 0 ｜ ❌ 失败 0
🎖️ 当前H币 8402 ｜ 🔥 连签 91 天
📌 [1/4] 签到 —— 今日已签
📌 [2/4] 分享任意帖子到社交平台 —— 今日已完成
📌 [3/4] 分享游戏详情到社交平台 —— 今日已完成
📌 [4/4] 分享游戏评价到社交平台 —— 今日已完成
━━━━━━━━━━━━━━━━━━━━━━
📊 合计：任务 4 · 新签 0 · 已签 4 · 跳过 0 · 失败 0
🕐 2026-12-19 00:08:28
```

- **新签**：本轮脚本真正执行、并回查确认到 `finish` 的任务，行首为 ✅，详情为 `本轮签到成功` / `本轮已完成`。
- **已签**：本轮开始前服务端就已是 `finish` 的任务，行首为 📌，详情为 `今日已签` / `今日已完成`。两者分开统计，不会混为一谈。
- **连签天数**：读取官方 `/task/sign_v3/get_sign_state` 的 `sign_in_streak`，显示在 H 币后面；读取失败时只显示 H 币。

> [!TIP]
> 只有 PushPlus / WxPusher / Server酱 / 企业微信按 Markdown 渲染，会在**发送端**把上面的纯文本临时转成 Markdown（转义特殊字符、行尾补两个空格做硬换行、首行加 `###`），日志和纯文本渠道看不到这些符号。钉钉使用 `msgtype: text`（与 WorkBuddy-Daily 一致），因此版式不会挤成一行。

<a id="tasks"></a>

## 🎯 任务设置

普通领券每页读取 20 张券，最多读取 500 页，逐张刷新会话并领取。

抢券设置在 `heybox_rush.js` 的 `CONFIG` 中：

| 配置 | 默认值 | 功能 |
| --- | --- | --- |
| `targets` | `[]` | 指定 `act_id:pool_id`；为空时读取当前券列表 |
| `rushAt` | `""` | 指定北京时间，例如 `20:00` 或 `2026-10-27 20:00:00` |
| `prewarmMs` | `1500` | 开抢前刷新会话的提前量 |
| `windowBeforeMs` | `300` | 请求窗口提前量 |
| `windowAfterMs` | `5000` | 开抢后的请求时长 |
| `intervalMs` | `250` | 请求轮次间隔 |
| `maxRounds` | `20` | 最大请求轮数 |
| `parallel` | `6` | 单账号每轮并发数 |

抽奖会根据活动返回的前置任务处理关注和分享，查询实际任务状态后参与。Steam 绑定、拥有游戏、愿望单、游戏关注和好友助力按活动要求由用户完成。

<a id="output"></a>

## 📤 输出与退出码

脚本输出账号任务状态、H 币、优惠券领取结果和抽奖盒券数量。HTTP、JSON、业务状态和响应结构异常会打印完整响应 body，不截断、不脱敏。

存在账号初始化失败、请求失败或可执行任务未完成时退出码为 `1`，全部执行成功时为 `0`。没有可领券或进行中的抽奖活动时正常结束。每日任务完成后按 `HEYBOX_` 前缀的推送变量发送纯文本报告（仅 Markdown 渠道在发送时做格式转换）。

签到提交后服务端结算存在延迟，脚本按 `800 / 2000 / 3000 / 5000 ms` 递增轮询 `/task/sign_v3/get_sign_state` 确认到账；上游只回查一次，容易把已成功的签到误报为失败。轮询只增加同一官方接口的查询次数，不改变任何请求参数。

日志时间戳、推送时间与抢券计划时间统一为北京时间（UTC+8），与容器 TZ 无关：官方 `tools.time()` 按本地时区取值，因此入口 `src/core/index.js` 固定 `process.env.TZ = "Asia/Shanghai"`；通知的 `formatBeijingTime` 与抢券的 `formatDateTime` / `parseStartTime` 共用 `src/core/clock.js` 的 `BEIJING_OFFSET_MS`。
