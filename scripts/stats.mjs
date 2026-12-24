/** 中位数：个数是奇数取正中间那个，是偶数取中间两个的平均；空数组返回 null。不改动传入的数组。 */
export function median(a) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
