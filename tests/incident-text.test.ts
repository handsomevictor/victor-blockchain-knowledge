// 总表和弹窗题的文字锁定：每一条都已逐条人工对照来源（2026-12-22 第 1 轮验收后）。
// 改 src/data/incidents.ts 或弹窗题时，先核实来源，再改这里。
import { describe, it, expect } from "vitest";
import { INCIDENTS } from "../src/data/incidents";
import { CARDS } from "../src/widgets/popupquiz/popupquiz";

// id: [名称, 错在哪一步, 结果, 金额口径, 本书哪几节, 来源域名]
const TEXT: Record<string, [string, string, string, string, string, string]> = {
  "mtgox": ["Mt. Gox",
    "美国起诉书称，黑客 2011 年就进了存放钱包的服务器，陆续偷到 2014 年；停业时窟窿才公开。",
    "破产；还款期限又推迟到 2027-10-31。",
    "约 4.7 亿美元（DeFiLlama）；美国起诉书称至少约 64.7 万枚 BTC", "29.5", "justice.gov cointelegraph.com"],
  "dao": ["The DAO",
    "先付钱、后记账，付钱途中被重入，同一笔份额领了很多次。",
    "以太坊硬分叉退还；反对者留在原链，成为 Ethereum Classic。",
    "约 360 万 ETH，当时约 5,000 万–6,000 万美元", "10.7 29.2", "blog.ethereum.org theblock.co"],
  "parity": ["Parity 多签钱包",
    "几百个钱包共用一份库合约，而这份库忘了初始化；陌生人把自己设成主人，然后销毁了它。",
    "钱没被偷，但谁也取不出来；社区没有为它硬分叉。",
    "513,774 ETH，当时约 1.5 亿美元", "29.2", "financemagnates.com"],
  "poly": ["Poly Network",
    "跨链消息可以调用一个特权合约，攻击者借它把“见证人公钥”换成了自己的。",
    "黑客两周内几乎全部归还；3,300 万 USDT 曾被发行方冻结。",
    "约 6.1 亿美元", "17.4 29.4", "cnbc.com certik.com"],
  "badger": ["BadgerDAO",
    "有人弄到了网站 Cloudflare 服务的接口密钥，往网页里塞脚本，把普通操作换成对他的授权。",
    "合约没有漏洞；授权攒了约三周后被一次拉走。",
    "约 1.2 亿美元（各家 1.15–1.3 亿）", "28.6 29.5", "coindesk.com halborn.com"],
  "wormhole": ["Wormhole",
    "程序没检查“签名已验证”这张证明是不是真的系统账户开的，收下了一张假的。",
    "背后的 Jump Crypto 第二天补足 12 万 ETH。",
    "约 3.26 亿美元（12 万枚 wETH）", "17.4 29.4", "certik.com theblock.co"],
  "ronin": ["Ronin 桥",
    "9 把钥匙里，一家公司握着 4 把，还能代签第 5 把；攻破这一家就够了。6 天后才有人发现。",
    "FBI 归因于朝鲜的 Lazarus；运营方融资 1.5 亿美元用来赔付。",
    "约 6.24 亿美元（FBI 写约 6.2 亿）", "17.4 29.4", "theblock.co techcrunch.com"],
  "beanstalk": ["Beanstalk",
    "投票权按当下存入的钱算，又允许紧急提案立刻执行；借来的钱几秒内就凑够三分之二。",
    "协议暂停；出事的那部分代码没被审计过。",
    "协议损失约 1.82 亿美元；攻击者净得约 7,600 万", "29.3", "certik.com bleepingcomputer.com"],
  "terra": ["Terra / UST",
    "稳定币的兑现物是自家代币 LUNA；挤兑一开始，越赎回越印币，币价越跌。",
    "归零；创始人认罪，2025-12 被判 15 年。",
    "约 400 亿美元（美国司法部的说法）", "23.5 29.3", "justice.gov nber.org"],
  "nomad": ["Nomad 桥",
    "一次升级把“可信的根”设成了 0，而 0 正好是没见过的消息的默认值，于是假消息都通过。",
    "几百个地址跟着抄；最终归还约 3,600 万（Mandiant）。一名嫌疑人 2025-05 被捕，2026-10 引渡美国，尚无判决。",
    "约 1.9 亿美元", "17.4 29.4", "cloud.google.com justice.gov decrypt.co"],
  "bnb": ["BNB Chain 跨链桥",
    "检查 Merkle 证明的代码有缺陷，伪造的证明也能通过。",
    "验证者协调停链约 8 小时，大部分没能转走。",
    "铸出 200 万枚 BNB，约 5.7 亿美元；真正流出 1 亿多", "16.2 17.4", "theblock.co"],
  "mango": ["Mango Markets",
    "MNGO 的市场很薄，攻击者拉高现货价，预言机如实照搬，再用虚高的仓位作抵押借空协议。",
    "归还约 6,700 万；定罪 2025-05 被法官撤销，检方上诉中（截至 2026-12 未见结果）。",
    "约 1.1 亿美元", "17.6 29.3", "cftc.gov transcripts.nysd.uscourts.gov dlnews.com"],
  "ftx": ["FTX",
    "不是黑客：客户的存款被挪给关联公司和投资、消费，账面余额只是一行数字。",
    "破产；创始人 2023 年被陪审团定罪，2024-03 被判 25 年，2026-06 上诉被驳回，9 月又向最高法院申请复审，没有查到是否受理。",
    "客户损失约 80 亿美元（检方说法）；破产当天另有约 4.77 亿被转走", "29.5", "npr.org elliptic.co aljazeera.com decrypt.co"],
  "euler": ["Euler",
    "后加的“捐款”函数不检查捐完还够不够抵押，可以故意把自己弄成资不抵债，再自己清算自己。",
    "三周内归还全部“可追回”资金（The Block 统计超过 1.77 亿）。",
    "约 1.97 亿美元", "18.3 29.2", "medium.com theblock.co"],
  "multichain": ["Multichain",
    "号称多方共管，服务器和密钥其实都在首席执行官一个人手里；他 5 月被警方带走后，资金异常流出。",
    "停运。",
    "约 1.26 亿美元", "17.4 29.4", "theblock.co chainalysis.com"],
  "vyper": ["Curve / Vyper",
    "源代码写了重入锁，但旧版 Vyper 编译器把锁翻译错了，两个函数各锁各的。",
    "部分归还；CRV 大跌，一度威胁多家借贷协议。",
    "约 7,000 万美元（各家 6,200–7,000 万）", "18.3 29.2", "hackmd.io cointelegraph.com"],
  "ledger-kit": ["Ledger Connect Kit",
    "一名前员工被钓鱼，他的 npm 发布权限还没收回；许多网站自动加载了被投毒的组件。",
    "发现后 40 分钟内替换成干净版本。",
    "约 60 万美元", "29.5", "ledger.com"],
  "pump-staff": ["pump.fun 前员工",
    "入职约六周的开发者利用内部权限转走资金。",
    "认罪，2025-12 在伦敦被判六年。",
    "约 200 万美元", "26.8 29.5", "decrypt.co"],
  "dmm": ["DMM Bitcoin",
    "美日警方称：先攻破替它管钱包的软件公司，再篡改了一笔本来合法的转账请求。",
    "美日警方归因于朝鲜的 TraderTraitor；DMM 借款补足客户资产，随后关门。",
    "4,502.9 BTC，约 3.08 亿美元", "29.4", "therecord.media"],
  "wazirx": ["WazirX",
    "平台称签名界面显示的和实际签下的不一致；托管方否认，称是平台的三台设备中毒。",
    "停摆 15 个月，2025-10 重开；平台称已把剩余可分配资产的约 85% 发给用户，这不等于还了欠款的 85%。美日韩联合声明归因于朝鲜。",
    "约 2.35 亿美元（各家 2.3–2.4 亿）", "29.4", "techcrunch.com cointelegraph.com techcrunch.com outlookmoney.com"],
  "radiant": ["Radiant Capital",
    "三名开发者打开了“前同事”发来的压缩包；中毒后，页面显示正常交易，硬件钱包签的是另一笔。",
    "安全公司 Mandiant 归因于朝鲜团伙，美日韩联合声明也这样说。",
    "约 5,000 万美元", "29.4", "therecord.media techcrunch.com"],
  "bybit": ["Bybit",
    "多签工具的网页被植入代码：签名人看到普通转账，签下的是“更换钱包的程序”。",
    "平台借款补足客户资产；FBI 归因于朝鲜。到 2026-08 追回约 3%。",
    "约 15 亿美元（各家 14–15 亿）", "28.6 29.4", "ic3.gov nccgroup.com financefeeds.com"],
  "cetus": ["Cetus（Sui）",
    "数学库里“会不会溢出”的检查用错了界限，只付极少的币，就记成巨额流动性。",
    "验证者冻结约 1.62 亿，投票后归还；其余由基金会贷款等补上。",
    "约 2.23 亿美元", "29.2", "theblock.co sui.io"],
  "gmx": ["GMX v1",
    "锁只管住了一个合约；从另一个合约绕进来开空，“全局平均空头价格”没更新，GLP 被高估。",
    "留下约 500 万赏金后归还；v1 停用。",
    "约 4,200 万美元", "21.4 29.2", "blocksec.com sherlock.xyz"],
  "balancer": ["Balancer v2",
    "换币时有一步该往上取整却往下取整；在一笔交易里重复几十次，零头变成大钱。",
    "部分追回；波及使用同一份代码的多条链；2026-09 持币人投票清盘。",
    "约 9,480 万美元（官方，只算 Balancer 自己部署的池子；另有报道写总损失约 1.21 亿）", "20.5 29.2", "medium.com research.checkpoint.com ambcrypto.com finance.yahoo.com"],
  "stream": ["Stream Finance",
    "“稳定币收益”背后是链下的外部经理；亏损一公布，xUSD 崩盘，押着它的金库跟着坏账。",
    "Elixir 的 deUSD 清盘；多个策展金库出现坏账；2026-06 起登记债权，诉讼未裁定。",
    "外部经理亏损约 9,300 万美元", "18.3 29.3", "cointelegraph.com dlnews.com blog.rwatimes.io"],
  "poison": ["一笔 5,000 万的地址投毒",
    "先试转 50 美元，成功；再转大额时，从转账记录里复制了攻击者塞进去的相似地址。",
    "受害者悬赏 100 万美元，截至报道时未追回。",
    "约 5,000 万美元（49,999,950 USDT）", "5.4 29.6", "theblock.co cointelegraph.com"],
  "trust": ["Trust Wallet 浏览器扩展",
    "应用商店的发布密钥泄露，攻击者以官方名义推送了一个会偷助记词的更新。",
    "官方宣布自愿赔付。",
    "约 850 万美元，2,520 个钱包", "29.5 29.6", "trustwallet.com"],
  "step": ["Step Finance",
    "高管的电脑被入侵，国库钱包的签名权限跟着丢了。",
    "追回约 470 万；2026-02 宣布关停。",
    "约 4,000 万美元", "22.6 29.5", "therecord.media"],
  "bonkfun": ["Bonk.fun 域名",
    "团队账号被入侵，官方域名指向假网页；弹出的“服务条款签名”其实是授权。",
    "团队提醒停用域名；此前连接过的钱包不受影响（官方说法）。",
    "官方没有公布总额；一名用户称亏了约 27 万美元", "26.8 29.6", "theblock.co"],
  "resolv": ["Resolv（USR）",
    "云服务里的一把铸币签名钥匙被盗，而合约没有设铸造上限：存十几万，铸出 8,000 万。",
    "USR 脱锚；协议暂停。",
    "约 2,500 万美元（各家 2,300–2,700 万）", "29.5", "theblock.co halborn.com"],
  "drift": ["Drift",
    "5 人委员会里有 2 人被骗，预先签了交出管理权的交易；没有时间锁，提交后当场易手。",
    "Mandiant 归因于朝鲜团伙；首批赔付约 1%，后继平台年底关停。",
    "约 2.8 亿美元（各家 2.7–2.95 亿）", "21.4 29.4", "blocksec.com theblock.co theblock.co"],
  "cow": ["CoW Swap 域名",
    "有人拿伪造的身份文件找域名注册局，把官方域名过户走了。",
    "约 26 小时后完全收回；DAO 通过自愿补偿。",
    "约 120 万美元（初步估计）", "27.2 29.5", "domainnamewire.com theblock.co"],
  "kelp": ["Kelp DAO（rsETH）",
    "只有 1 个验证者，它读数据的节点被掉包，于是证明了一件没发生过的事。",
    "LayerZero 初步判断为朝鲜团伙，The Record 转述 FBI 也这样说；rsETH 后来补足，Aave 仍有坏账。",
    "约 2.9 亿美元（116,500 枚 rsETH）", "17.4 24.7 29.4", "layerzero.network therecord.media theblock.co"],
  "poly-jun": ["Polymarket 前端（6 月）",
    "网站引用的第三方供应商被攻破，真网站里跑起了恶意脚本。",
    "官方承诺全额赔付。",
    "约 290–310 万美元，11 个钱包", "25.8 29.5", "coindesk.com"],
  "bonkdao": ["BonkDAO 国库",
    "花约 440 万美元买票，就占了约 99.9% 的投票；门槛只有总量的 1%，通过后立刻执行。",
    "大部分仍在攻击者控制的多签里（事发后分析）。",
    "约 2,000 万美元", "29.3", "halborn.com theblock.co"],
  "ostium": ["Ostium",
    "链下设施被入侵，假报价带着真签名上了链；合约只查“谁签的”，不查价格合不合理。",
    "8 天后恢复交易；官方称合约没有漏洞。",
    "2,375 万美元（初报约 1,800 万）", "21.8 29.5", "theblock.co galaxy.com"],
  "coldcard": ["COLDCARD 弱随机数",
    "2021 年的一次固件改动，让种子没有用上硬件随机数，变得能猜。设备本身没被入侵。",
    "升级固件救不了旧种子，要生成新种子并把钱搬过去。",
    "约 1.16 亿美元（Chainalysis；厂商没有公布）", "5.5 29.6", "blog.coinkite.com chainalysis.com"],
  "tectonic": ["Tectonic（Cronos）",
    "成交很薄的自家代币 TONIC 可以当抵押，价格被拉高后，从九个市场借空。",
    "验证者停链并回滚约 1 小时 54 分钟，挽回约 1.11 亿；约 919 万没追回。",
    "约 1.204 亿美元（早期估计约 7,500 万）", "17.6 29.3", "theblock.co"],
  "liquid": ["Liquid 侧链",
    "侧链软件的 bug 让人凭空铸币，再经一个没有额度限制的赎回通道换走真比特币。",
    "归还约 3,400 BTC；缺口补足后，2026-11 宣布恢复 1:1。",
    "约 3.2 亿美元（约 4,000 BTC）", "16.7 29.4", "theblock.co trmlabs.com"],
  "bitget": ["Bitget 热钱包",
    "第三方安全设备被攻破，后台随之失守；送审的转账内容被改过，审批系统放了行。官方称私钥没丢。",
    "官方称由用户保护基金承担；朝鲜团伙只是官方与安全公司的怀疑，没有定论。",
    "约 3.875 亿美元（官方初报约 3.516 亿）", "29.4", "trmlabs.com bleepingcomputer.com"],
  "ledger-hw": ["被改装的 Ledger",
    "授权经销商卖出的正品设备里被加了小零件，用户第一次设置时，屏幕上的助记词被读走发出。",
    "Ledger 称自家系统没被攻破，要求涉事渠道停售，并建议相关用户换新助记词。",
    "第三方估计 7,200 万–9,300 万美元，Ledger 没有确认总额", "29.6", "bleepingcomputer.com tomshardware.com"],
  "binance": ["Binance 热钱包",
    "员工电脑因假面试等中毒；攻击者一路进到内部签名服务，让系统自己签出转账和 EIP-7702 授权。",
    "平台承担损失，约 28.5 亿被冻结或拦截（官方初步数），公开可见已拿回的约 4,800 万；FBI 归因于朝鲜。",
    "约 63.4 亿美元（官方；TRM 63.6 亿、Chainalysis 约 64 亿）", "23.2 29.4", "binance.com trmlabs.com therecord.media cointelegraph.com financefeeds.com"],
  "poly-oct": ["Polymarket 前端（10 月）",
    "第三方性能监控脚本被攻破，借用户已登录的会话卖出持仓、转走资金。",
    "官方赔付，另补偿停机损失。",
    "270 万美元（官方），约 710 个钱包", "25.8 29.5", "status.polymarket.com"],
  "lighter": ["Lighter 做市商账户",
    "做市商自写的签名代码重用了随机数，两个公开签名就能算出它的 API 密钥。",
    "平台冻结提现，追回并退还约 500 万；协议合约未受影响（官方说法）。",
    "约 1,040 万美元（研究者另估到 1,550 万）", "6.4 21.8 29.5", "unchainedcrypto.com"],
};

// 页面描述和弹窗每一行：[页面, [行…]]
const POPUPS: Record<string, [string, [string, string][]]> = {
  "connect": ["你从自己的书签打开常用的交易网站，点了“连接钱包”。",
    [["来自","常用交易网站（与书签一致）"],["请求","查看地址 #1 的余额和活动，向你发起请求"],["不包括","转账、授权"]]],
  "limited": ["在同一个网站，你想把 200 USDC 换成 ETH。第一次用，要先授权。",
    [["函数","approve（授权）"],["代币","USDC"],["被授权者","路由合约 #31（与官方文档一致）"],["数量","200"]]],
  "poison": ["你要把 USDT 充到交易所。交易所页面给的是地址 #11（开头 A7、结尾 9C）。你嫌麻烦，从钱包的转账记录里复制了一个看着一样的。",
    [["操作","转账"],["数量","8,000 USDT"],["收款地址","地址 #12（开头 A7、结尾 9C，中间和交易所页面不同）"]]],
  "login": ["预测市场网站请你签一条消息来登录。地址栏里的网站叫“市场甲”。",
    [["类型","签名消息（不是交易）"],["消息里的网站","市场甲"],["内容","登录市场甲。不会发起交易，不花费 gas。"],["一次性编号","由网站随机生成"]]],
  "permit": ["你常用的网站今天多了一步：“请签署新版服务条款，免费，不花 gas。”",
    [["类型","签名消息：Permit"],["代币","USDC"],["被授权者","地址 #77（没有名字，今天才出现）"],["数量","全部"],["有效期","10 年"]]],
  "unlimited": ["你要把 500 USDC 存进一个用了很久的借贷协议。",
    [["函数","approve（授权）"],["代币","USDC"],["被授权者","借贷合约 #40（与官方文档一致）"],["数量","无限"]]],
  "simulate": ["页面写着：“卖出 1 ETH，预计收到约 1,500 USDC。”",
    [["操作","调用合约 #52"],["模拟结果","−1 ETH，−3,000 USDC，没有收到任何东西"],["网络","以太坊主网"]]],
  "wrongsite": ["群里有人发来链接，说是空投查询。地址栏里的网站叫“查询乙”，它请你签名登录。",
    [["类型","签名消息（不是交易）"],["消息里的网站","市场甲"],["内容","登录市场甲。不会发起交易。"]]],
  "pay": ["你给朋友转 100 USDC。朋友在电话里念过完整地址，你也先试转过 1 USDC，对方收到了。",
    [["操作","转账"],["数量","100 USDC"],["收款地址","地址 #20（整串与电话里核对的一致）"],["网络","双方约定的那条链"]]],
  "nft": ["一个新网站：“限时免费铸造，点一下就领。”",
    [["函数","setApprovalForAll（全部授权）"],["对象","你钱包里的“山猫”系列 NFT"],["操作者","地址 #58"],["授权","是"]]],
  "opaque": ["一个朋友推荐的收益网站，点“存入”之后：",
    [["操作","调用合约 #63（未公开源码）"],["数据","一长串十六进制，钱包无法解析"],["模拟结果","模拟失败"]]],
  "delegate": ["一个陌生网站：“升级成智能账户，以后免 gas！”",
    [["类型","授权委托（EIP-7702）"],["委托给","合约 #90（没有名字，未公开源码）"],["生效范围","所有链"],["效果","由这份代码决定你的地址能做什么"]]],
};

describe("incident texts are exactly the reviewed ones", () => {
  it("same ids", () => expect(INCIDENTS.map((x) => x.id)).toEqual(Object.keys(TEXT)));
  it.each(INCIDENTS.map((x) => [x.id, x] as const))("%s", (id, x) => {
    const [name, step, result, amount, see, hosts] = TEXT[id];
    expect(x.name).toBe(name);
    expect(x.step).toBe(step);
    expect(x.result).toBe(result);
    expect(x.amount).toBe(amount);
    expect(x.see.map((s) => s.label.split(" ")[0]).join(" ")).toBe(see);
    expect(x.src.map((s) => new URL(s.url).host.replace(/^www\./, "")).join(" ")).toBe(hosts);
  });
  // 来源名称和域名要对得上：写“FBI”却链到别处，会在这里失败
  it("source labels match their domains", () => {
    const HOST: [RegExp, RegExp][] = [
      [/^FBI$/, /ic3\.gov$/], [/^The Block/, /theblock\.co$/], [/^The Record/, /therecord\.media$/], [/^TechCrunch/, /techcrunch\.com$/], [/^TRM/, /trmlabs\.com$/],
      [/^Chainalysis/, /chainalysis\.com$/], [/^BleepingComputer/, /bleepingcomputer\.com$/], [/^Halborn/, /halborn\.com$/], [/^BlockSec/, /blocksec\.com$/], [/^CertiK/, /certik\.com$/],
      [/^Cointelegraph/, /cointelegraph\.com$/], [/^CoinDesk/, /coindesk\.com$/], [/^Decrypt/, /decrypt\.co$/], [/^美国司法部/, /justice\.gov$/], [/^Binance 官方/, /binance\.com$/], [/^Mandiant/, /cloud\.google\.com$/],
    ];
    let n = 0;
    for (const x of INCIDENTS) for (const s of x.src) { const h = HOST.find(([l]) => l.test(s.label)); if (h) { n++; expect(new URL(s.url).host, `${x.id} ${s.label}`).toMatch(h[1]); } }
    expect(n).toBeGreaterThan(50);
  });
});

describe("popups", () => {
  it.each(CARDS.map((c) => [c.id, c] as const))("%s: page and rows are the reviewed ones", (id, c) => expect([c.page, c.rows]).toEqual(POPUPS[id]));
  it("a popup that is fine to sign contains no danger sign; every other popup contains one", () => {
    const danger = /无限|全部|所有链|没有名字|未公开|无法解析|不同|没有收到|失败|今天才出现/;
    for (const c of CARDS) {
      const t = c.rows.map((r) => r.join("：")).join("；");
      if (c.answer === "sign") expect(t, c.id).not.toMatch(danger);
      else if (c.id === "wrongsite") expect(c.page).toContain("地址栏里的网站叫“查询乙”"); // 破绽在页面与消息对不上
      else expect(t, c.id).toMatch(danger);
    }
    const site = (id: string) => CARDS.find((c) => c.id === id)!.rows.find((r) => r[0] === "消息里的网站")![1];
    expect(CARDS.find((c) => c.id === "login")!.page).toContain(`“${site("login")}”`);
    expect(CARDS.find((c) => c.id === "wrongsite")!.page).not.toContain(site("wrongsite"));
  });
  it("the limited approval equals the amount being swapped", () => {
    const c = CARDS.find((x) => x.id === "limited")!;
    expect(c.page).toContain(`${c.rows.find((r) => r[0] === "数量")![1]} USDC`);
  });
});
