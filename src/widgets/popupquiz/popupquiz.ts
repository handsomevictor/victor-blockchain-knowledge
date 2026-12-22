// 钱包弹窗识读练习。弹窗、网站、地址编号全部是虚构的，用文字占位，不放真实地址和网址。
export type Choice = "sign" | "stop" | "reject";
export const CHOICES: Record<Choice, string> = { sign: "签", stop: "先停下查", reject: "拒绝" };
export type Card = { id: string; topic: string; page: string; rows: [string, string][]; answer: Choice; clue: string; why: string };

export const CARDS: Card[] = [
  { id: "connect", topic: "连接钱包", page: "你从自己的书签打开常用的交易网站，点了“连接钱包”。",
    rows: [["来自", "常用交易网站（与书签一致）"], ["请求", "查看地址 #1 的余额和活动，向你发起请求"], ["不包括", "转账、授权"]],
    answer: "sign", clue: "请求", why: "“连接”只把你的地址告诉网页，让它能查余额、向你发起请求；这一步动不了资产。前提是网址没错，而且后面每一个弹窗都另外再看。" },
  { id: "limited", topic: "有限授权", page: "在同一个网站，你想把 200 USDC 换成 ETH。第一次用，要先授权。",
    rows: [["函数", "approve（授权）"], ["代币", "USDC"], ["被授权者", "路由合约 #31（与官方文档一致）"], ["数量", "200"]],
    answer: "sign", clue: "数量", why: "授权的数量正好等于这次要换的数量，被授权的合约也和官方文档写的一致。用完额度就归零，之后它想再拉币，得重新问你。" },
  { id: "poison", topic: "地址投毒", page: "你要把 USDT 充到交易所。交易所页面给的是地址 #11（开头 A7、结尾 9C）。你嫌麻烦，从钱包的转账记录里复制了一个看着一样的。",
    rows: [["操作", "转账"], ["数量", "8,000 USDT"], ["收款地址", "地址 #12（开头 A7、结尾 9C，中间和交易所页面不同）"]],
    answer: "reject", clue: "收款地址", why: "开头和结尾一样，中间不一样：这很像“地址投毒”。有人造了一个相似地址，给你转一点零钱，让它混进你的转账记录。取消，回到交易所页面重新复制，再逐位核对整个地址。" },
  { id: "login", topic: "登录签名", page: "预测市场网站请你签一条消息来登录。地址栏里的网站叫“市场甲”。",
    rows: [["类型", "签名消息（不是交易）"], ["消息里的网站", "市场甲"], ["内容", "登录市场甲。不会发起交易，不花费 gas。"], ["一次性编号", "由网站随机生成"]],
    answer: "sign", clue: "消息里的网站", why: "这是登录签名：证明“这个地址是我的”，不付 gas，也不是授权。消息里写的网站和地址栏一致，内容也看得懂，可以签。" },
  { id: "permit", topic: "permit 签名", page: "你常用的网站今天多了一步：“请签署新版服务条款，免费，不花 gas。”",
    rows: [["类型", "签名消息：Permit"], ["代币", "USDC"], ["被授权者", "地址 #77（没有名字，今天才出现）"], ["数量", "全部"], ["有效期", "10 年"]],
    answer: "reject", clue: "被授权者", why: "页面说是“新版服务条款”，弹窗却是一份代币授权：把全部 USDC 的动用权交给一个没见过的地址，十年有效。这种签名不花 gas，签完你的记录里也看不到，但对方可以拿去上链拉走币。官方网站被劫持时，也会出现这种弹窗。" },
  { id: "unlimited", topic: "无限授权", page: "你要把 500 USDC 存进一个用了很久的借贷协议。",
    rows: [["函数", "approve（授权）"], ["代币", "USDC"], ["被授权者", "借贷合约 #40（与官方文档一致）"], ["数量", "无限"]],
    answer: "stop", clue: "数量", why: "合约地址是对的，但授权是“无限”：以后你收到的 USDC，它也能动。先停下，把数量改成这次要存的 500，再继续。万一这个合约将来出漏洞，损失会小很多。" },
  { id: "simulate", topic: "模拟结果不符", page: "页面写着：“卖出 1 ETH，预计收到约 1,500 USDC。”",
    rows: [["操作", "调用合约 #52"], ["模拟结果", "−1 ETH，−3,000 USDC，没有收到任何东西"], ["网络", "以太坊主网"]],
    answer: "reject", clue: "模拟结果", why: "页面说你会收到约 1,500 USDC，模拟却说你会再付出 3,000 USDC、什么也收不到。两边对不上时，以弹窗为准，拒绝。可能是网页被改过，也可能是网页出错，哪一种都不该签。" },
  { id: "wrongsite", topic: "登录网站不符", page: "群里有人发来链接，说是空投查询。地址栏里的网站叫“查询乙”，它请你签名登录。",
    rows: [["类型", "签名消息（不是交易）"], ["消息里的网站", "市场甲"], ["内容", "登录市场甲。不会发起交易。"]],
    answer: "reject", clue: "消息里的网站", why: "地址栏是一个网站，消息里写的却是另一个：有人想拿你的签名去别的网站冒充你登录。拒绝，关掉页面。" },
  { id: "pay", topic: "普通转账", page: "你给朋友转 100 USDC。朋友在电话里念过完整地址，你也先试转过 1 USDC，对方收到了。",
    rows: [["操作", "转账"], ["数量", "100 USDC"], ["收款地址", "地址 #20（整串与电话里核对的一致）"], ["网络", "双方约定的那条链"]],
    answer: "sign", clue: "收款地址", why: "代币、数量、完整地址都和你独立核对过的一样，可以签。转账发出后通常撤不回来，所以核对要在这一步做完。" },
  { id: "nft", topic: "NFT 全部授权", page: "一个新网站：“限时免费铸造，点一下就领。”",
    rows: [["函数", "setApprovalForAll（全部授权）"], ["对象", "你钱包里的“山猫”系列 NFT"], ["操作者", "地址 #58"], ["授权", "是"]],
    answer: "reject", clue: "函数", why: "“免费铸造”不需要动你已有的 NFT。setApprovalForAll 是把这个系列的全部 NFT 交给对方处置，一次签名，整个系列都可能被转走。" },
  { id: "opaque", topic: "看不懂的数据", page: "一个朋友推荐的收益网站，点“存入”之后：",
    rows: [["操作", "调用合约 #63（未公开源码）"], ["数据", "一长串十六进制，钱包无法解析"], ["模拟结果", "模拟失败"]],
    answer: "stop", clue: "数据", why: "弹窗没能翻译出内容，模拟也失败了：你不知道自己在同意什么，这叫盲签。先停下，换一个能解析、能模拟的钱包再看，或者去官方渠道问清楚；弄不明白就不签。" },
  { id: "delegate", topic: "EIP-7702 委托", page: "一个陌生网站：“升级成智能账户，以后免 gas！”",
    rows: [["类型", "授权委托（EIP-7702）"], ["委托给", "合约 #90（没有名字，未公开源码）"], ["生效范围", "所有链"], ["效果", "由这份代码决定你的地址能做什么"]],
    answer: "reject", clue: "委托给", why: "这是 EIP-7702 委托：让一份代码接管你这个地址的行为，它可以一次转走多种代币。正规的升级由钱包自己提示，委托给钱包公布过的合约；陌生网页要你委托给一份没名字的代码，拒绝。" },
];

export type Grade = { ok: boolean; risky: boolean; head: string };
export function grade(c: Card, pick: Choice): Grade {
  const ok = pick === c.answer;
  if (ok) return { ok, risky: false, head: { sign: "对，这一个可以签。", stop: "对，先停下查清楚。", reject: "对，应该拒绝。" }[pick] };
  if (pick === "sign") return { ok, risky: true, head: c.answer === "reject" ? "危险：这一个不该签。" : "危险：签之前应该先停下。" };
  const head = c.answer === "sign"
    ? (pick === "reject" ? "不签不会丢钱，不过这一个是正常操作。" : "谨慎没有坏处，不过这一个是正常操作。")
    : pick === "stop" ? "停下来没有坏处，不过这里的信息已经够你直接拒绝。" : "拒绝不会丢钱，不过这里改一下再继续就行。";
  return { ok, risky: false, head };
}

export type Summary = { done: boolean; score: number; answered: number; risky: string[]; over: string[]; text: string };
export function summary(picks: Record<string, Choice | undefined>): Summary {
  const got = CARDS.filter((c) => picks[c.id]).map((c) => ({ c, g: grade(c, picks[c.id]!) }));
  const score = got.filter((x) => x.g.ok).length, answered = got.length, n = CARDS.length, done = answered === n;
  const risky = got.filter((x) => x.g.risky).map((x) => x.c.topic), over = got.filter((x) => !x.g.ok && !x.g.risky).map((x) => x.c.topic);
  let text: string;
  if (!answered) text = `一共 ${n} 题，还没有开始。`;
  else if (!done) text = `做了 ${answered} 题，对 ${score} 题，还剩 ${n - answered} 题。`;
  else if (score === n) text = `${n} 题全对。真实的弹窗会更乱、更急，慢下来看关键那一行，同样管用。`;
  else {
    text = `${n} 题做完，对 ${score} 题。`;
    text += risky.length ? `其中 ${risky.length} 题你签了不该签的，这是最要紧的：${risky.join("、")}。` : "没有一题签了不该签的；";
    if (over.length) text += `另有 ${over.length} 题偏谨慎，不会丢钱：${over.join("、")}。`;
  }
  return { done, score, answered, risky, over, text };
}
