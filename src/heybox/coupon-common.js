const { couponResponseError } = require("./coupon");

const PATH_DETAIL = "/mall/coupon/center/detail/";

// 普通领券与定时抢券共用同一套券条目校验与分页游标规则。
function validateCouponItem(item, payload, path = PATH_DETAIL) {
  if (!item || typeof item !== "object" || Array.isArray(item) ||
      !Number.isSafeInteger(item.id) || item.id <= 0 ||
      !Number.isSafeInteger(item.state) ||
      typeof item.is_get !== "boolean" || typeof item.is_limit !== "boolean") {
    throw couponResponseError(path, "券列表包含无效券条目", payload);
  }
}

function nextCouponCursor(result, payload, { allowMissing = false } = {}) {
  if (allowMissing && result.lastval === undefined) return "";
  if (!Number.isSafeInteger(result.lastval) || result.lastval <= 0) {
    throw couponResponseError(PATH_DETAIL, "券列表返回无效分页游标", payload);
  }
  return String(result.lastval);
}

module.exports = { validateCouponItem, nextCouponCursor };
