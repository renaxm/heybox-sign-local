// 业务时间统一按北京时间（UTC+8）计算，不依赖容器 TZ。
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function pad(value, size = 2) {
  return String(value).padStart(size, "0");
}

function beijingParts(input = Date.now()) {
  const millis = input instanceof Date ? input.getTime() : Number(input) || Date.now();
  const date = new Date(millis + BEIJING_OFFSET_MS);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
    second: date.getUTCSeconds(),
    millisecond: date.getUTCMilliseconds(),
  };
}

function formatBeijingTime(input = Date.now(), withMillis = false) {
  const p = beijingParts(input);
  const base = `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`;
  return withMillis ? `${base}.${pad(p.millisecond, 3)}` : base;
}

module.exports = { BEIJING_OFFSET_MS, DAY_MS, pad, beijingParts, formatBeijingTime };
