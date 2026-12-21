// 以太坊升级时间线的数据（截至 2026-12）。
// 日期来自 ethereum.org 的 “Ethereum forks” 页面与以太坊基金会博客；Glamsterdam 尚未在主网激活。

export type TagId = "fee" | "evm" | "scaling" | "consensus" | "account" | "security" | "issuance";
export const TAGS: { id: TagId; label: string }[] = [
  { id: "fee", label: "手续费" },
  { id: "evm", label: "EVM 与合约" },
  { id: "scaling", label: "扩容 / L2" },
  { id: "consensus", label: "共识与质押" },
  { id: "account", label: "账户与钱包" },
  { id: "security", label: "安全事件" },
  { id: "issuance", label: "发行量" },
];

export type Upgrade = {
  name: string;
  date: string | null; // 主网激活日期（UTC）
  status: "done" | "planned";
  tags: TagId[];
  what: string[];
  why: string;
  eips: string[];
  note?: string;
};

export const UPGRADES: Upgrade[] = [
  {
    name: "Frontier", date: "2015-07-30", status: "done", tags: [],
    what: ["主网上线：可以转 ETH、部署和调用合约", "刚开始每个区块的 gas 上限只有 5000，几乎什么都做不了；9 月 7 日的 Frontier Thawing 才放开"],
    why: "先让网络跑起来，给开发者和矿工试水。界面全是命令行，官方提醒只适合技术用户。",
    eips: [],
  },
  {
    name: "Homestead", date: "2016-03-14", status: "done", tags: ["evm"],
    what: ["第一个“正式版”：修补协议细节", "新增 DELEGATECALL 指令（EIP-7），后来的“代理合约”“可升级合约”都靠它", "高 s 值的签名作废（EIP-2，第 6 章讲过的签名可塑性）"],
    why: "Frontier 是测试性质的上线，Homestead 宣告以太坊可以正常使用了。",
    eips: ["EIP-2", "EIP-7", "EIP-8"],
  },
  {
    name: "DAO 分叉", date: "2016-07-20", status: "done", tags: ["security"],
    what: ["The DAO 是当时最大的众筹合约，2016 年 6 月被利用“重入”漏洞转走约 360 万 ETH", "社区投票后硬分叉：把 The DAO 及其子合约里的 ETH 直接搬进一个只能退款的合约，投资人按比例取回", "不同意改写结果的人继续运行原来的链，就是今天的 Ethereum Classic（ETC）"],
    why: "这是以太坊唯一一次为挽回某个合约的损失而改动账本，争议至今仍在：代码即法律，还是社会共识优先？",
    eips: [],
    note: "重入漏洞的原理见第 29 章。",
  },
  {
    name: "Tangerine Whistle / Spurious Dragon", date: "2016-10-18", status: "done", tags: ["security", "evm"],
    what: ["2016 年秋有人反复调用“很便宜但很耗时”的指令，让节点卡死（拒绝服务攻击）", "Tangerine Whistle（10-18）：调高读取状态类指令的 gas（EIP-150）", "Spurious Dragon（11-22）：清理攻击制造的大量空账户（EIP-161）、链 ID 防重放（EIP-155）、合约代码上限 24 KB（EIP-170）"],
    why: "gas 价格必须反映真实成本，定价偏低的指令就是攻击入口。",
    eips: ["EIP-150", "EIP-155", "EIP-161", "EIP-170"],
  },
  {
    name: "Byzantium", date: "2017-10-16", status: "done", tags: ["evm", "issuance"],
    what: ["新增 REVERT 指令（EIP-140）：失败时退还剩余 gas，还能带上失败原因", "交易回执里加上成功/失败状态码（EIP-658）", "加入零知识证明要用的椭圆曲线运算（EIP-196/197）", "区块奖励 5 → 3 ETH，并推迟“难度炸弹”"],
    why: "让合约更好写、更好调试；为隐私和扩容技术打基础。",
    eips: ["EIP-140", "EIP-658", "EIP-196", "EIP-197", "EIP-214", "EIP-649"],
  },
  {
    name: "Constantinople", date: "2019-02-28", status: "done", tags: ["evm", "issuance"],
    what: ["新增 CREATE2（EIP-1014）：部署前就能算出合约地址", "位移指令 SHL/SHR（EIP-145）、EXTCODEHASH（EIP-1052）", "区块奖励 3 → 2 ETH"],
    why: "CREATE2 让“先给地址、需要时再部署”成为可能，后来的合约钱包、L2 通道都大量使用。",
    eips: ["EIP-145", "EIP-1014", "EIP-1052", "EIP-1234"],
    note: "同一天还激活了 Petersburg，撤掉了一项测试中发现有安全隐患的改动（EIP-1283）。",
  },
  {
    name: "Istanbul", date: "2019-12-08", status: "done", tags: ["fee", "scaling", "evm"],
    what: ["调用数据变便宜：每个非零字节 68 → 16 gas（EIP-2028），为 L2 把数据放上链铺路", "重新定价读状态的指令（EIP-1884）", "合约可以读到链 ID（EIP-1344）", "SSTORE 新的计价规则（EIP-2200）"],
    why: "继续让 gas 价格贴近真实成本，同时让扩容方案更便宜。",
    eips: ["EIP-152", "EIP-1108", "EIP-1344", "EIP-1884", "EIP-2028", "EIP-2200"],
  },
  {
    name: "Muir / Arrow / Gray Glacier", date: "2020-01-02", status: "done", tags: [],
    what: ["三次“冰河”升级只做一件事：推迟难度炸弹", "Muir Glacier（2020-01-02，EIP-2384）、Arrow Glacier（2021-12-09，EIP-4345）、Gray Glacier（2022-06-30，EIP-5133）"],
    why: "难度炸弹本是为了逼大家迟早转向 PoS；PoS 还没准备好时，不推迟它，PoW 出块就会越来越慢。",
    eips: ["EIP-2384", "EIP-4345", "EIP-5133"],
    note: "The Merge 之后炸弹失去意义。日期排在第一次（Muir Glacier）的位置。",
  },
  {
    name: "信标链上线", date: "2020-12-01", status: "done", tags: ["consensus"],
    what: ["一条独立的 PoS 链开始运行：任何人存 32 ETH 就能成为验证者", "这时它还不处理交易，只练习“怎样用质押达成共识”", "存进去的 ETH 暂时取不出来（要等 2023 年的 Shapella）"],
    why: "先让 PoS 共识在真实环境里跑近两年，再把主网“嫁接”过来。",
    eips: [],
    note: "这不是硬分叉，而是一条新链的创世。PoS 细节见第 11 章。",
  },
  {
    name: "Berlin", date: "2021-04-15", status: "done", tags: ["evm", "fee"],
    what: ["“交易类型信封”（EIP-2718）：交易前面加一个类型号，以后加新交易格式不用再改老格式", "第一种新类型 type 1：可选的访问列表（EIP-2930）", "冷/热访问计价（EIP-2929）：一笔交易里第一次读某个账户或存储槽要多付钱"],
    why: "冷读要去硬盘找数据，热读在内存里，价格应当不同；也为后续各种新交易类型打基础。",
    eips: ["EIP-2565", "EIP-2718", "EIP-2929", "EIP-2930"],
  },
  {
    name: "London", date: "2021-08-05", status: "done", tags: ["fee"],
    what: ["EIP-1559：每块有一个自动调整的 base fee，被销毁；另给出块者小费（priority fee）", "区块大小可伸缩：目标是上限的一半，最多可装满到上限", "新交易类型 type 2，就是今天钱包里的“Max fee / Priority fee”", "减少 gas 退款（EIP-3529），让“gas 代币”失效"],
    why: "让手续费可预测、减少乱出价；销毁让 ETH 的发行和使用量挂钩。",
    eips: ["EIP-1559", "EIP-3198", "EIP-3529", "EIP-3541", "EIP-3554"],
  },
  {
    name: "Altair", date: "2021-10-27", status: "done", tags: ["consensus"],
    what: ["信标链的第一次升级", "加入同步委员会：让轻客户端（例如手机钱包）也能便宜地跟上链", "调整不活跃和罚没的惩罚"],
    why: "为合并做准备，并让 PoS 的经济参数逐步到位。",
    eips: [],
  },
  {
    name: "The Merge（Paris + Bellatrix）", date: "2022-09-15", status: "done", tags: ["consensus", "issuance"],
    what: ["以太坊从工作量证明（PoW）切换到权益证明（PoS）：矿工退场，验证者接手出块", "出块变成每 12 秒一个“时隙”", "能耗下降约 99.95%", "新发行的 ETH 大幅减少", "DIFFICULTY 指令改名 PREVRANDAO，返回 PoS 提供的随机数（EIP-4399）"],
    why: "降低能耗、降低发行量，并为后续扩容路线（数据分片等）铺路。",
    eips: ["EIP-3675", "EIP-4399"],
    note: "Bellatrix（信标链侧）在 2022-09-06 先激活，Paris（执行层侧）在 9 月 15 日完成合并。细节见第 11 章。",
  },
  {
    name: "Shapella（Shanghai + Capella）", date: "2023-04-12", status: "done", tags: ["consensus", "evm"],
    what: ["质押的 ETH 终于可以提取（EIP-4895）", "新指令 PUSH0（EIP-3855）：把 0 压栈更便宜", "限制合约初始化代码的大小（EIP-3860）"],
    why: "补上 PoS 的最后一块：能进能出，质押才算完整。",
    eips: ["EIP-3651", "EIP-3855", "EIP-3860", "EIP-4895", "EIP-6049"],
  },
  {
    name: "Dencun（Cancun + Deneb）", date: "2024-03-13", status: "done", tags: ["scaling", "evm"],
    what: ["blob（EIP-4844，“原型数据分片”）：新增 type 3 交易，给 L2 一种便宜的、约 18 天后可删除的数据空间，L2 手续费大幅下降", "瞬时存储 TSTORE/TLOAD（EIP-1153）：只在一笔交易内有效的便宜存储", "SELFDESTRUCT 基本作废（EIP-6780）"],
    why: "以太坊的扩容路线是“让 L2 执行、让主网保管数据”，blob 是这条路线的第一步。",
    eips: ["EIP-1153", "EIP-4788", "EIP-4844", "EIP-5656", "EIP-6780", "EIP-7516"],
    note: "blob 与 L2 的关系见第 13 章。",
  },
  {
    name: "Pectra（Prague + Electra）", date: "2025-05-07", status: "done", tags: ["account", "consensus", "scaling"],
    what: ["EIP-7702：普通账户（EOA）可以签名授权，把自己的地址“挂上”一段合约代码，实现批量操作、代付 gas 等；新增 type 4 交易", "单个验证者的最大有效余额 32 → 2048 ETH（EIP-7251），大户不必拆成很多个验证者", "可以从执行层触发验证者退出（EIP-7002）", "blob 目标/上限 3/6 → 6/9（EIP-7691），同时提高大量调用数据交易的费用（EIP-7623）"],
    why: "改善钱包体验（账户抽象），改善质押运营，继续扩容 L2 数据空间。",
    eips: ["EIP-7702", "EIP-7251", "EIP-7002", "EIP-6110", "EIP-7691", "EIP-7623", "EIP-2537", "EIP-2935", "EIP-7549"],
    note: "EIP-7702 带来的便利与钓鱼风险见 10.6 节和第 30 章。",
  },
  {
    name: "Fusaka（Fulu + Osaka）", date: "2025-12-03", status: "done", tags: ["scaling", "evm", "account"],
    what: ["PeerDAS（EIP-7594）：节点不必下载全部 blob 数据，只抽查一部分，就能确信数据已经公开", "之后的两次“只改 blob 参数”的小分叉（BPO，EIP-7892）：2025-12-09 把 blob 目标/上限提到 10/15，2026-01-07 再提到 14/21", "默认区块 gas 上限 6000 万（EIP-7935）；单笔交易 gas 上限 2²⁴ = 16,777,216（EIP-7825）", "支持手机安全芯片、通行密钥常用的 secp256r1 曲线签名（EIP-7951）"],
    why: "在不加重节点负担的前提下，再把 L2 的数据空间扩大几倍。",
    eips: ["EIP-7594", "EIP-7823", "EIP-7825", "EIP-7883", "EIP-7892", "EIP-7917", "EIP-7918", "EIP-7934", "EIP-7935", "EIP-7939", "EIP-7951"],
  },
  {
    name: "Glamsterdam（Amsterdam + Gloas）", date: null, status: "planned", tags: ["scaling", "fee", "consensus", "evm"],
    what: ["ePBS（EIP-7732）：把“出块者”和“建块者”的分工写进协议（第 12 章）", "区块级访问列表 BAL（EIP-7928）：每个区块附上“碰了哪些账户和存储槽”，让节点可以并行执行", "重新定价：新建状态（新账户、新存储槽）按字节收费（EIP-8037），读状态的指令变贵（EIP-8038）", "合约代码上限 24 KB → 64 KB（EIP-7954）；ETH 转账也发出日志（EIP-7708）", "客户端团队提议：之后验证者默认投票的 gas 上限目标设为 2 亿（每块最多调约 1/1024，逐步上调，不是硬分叉写死；截至 2026-12 Lodestar 已合并，Prysm、Teku 等评审中）"],
    why: "让主网本身也能安全地“变大”：并行执行 + 更准确的状态定价，才敢大幅提高 gas 上限。",
    eips: ["EIP-7732", "EIP-7928", "EIP-8037", "EIP-8038", "EIP-7954", "EIP-2780", "EIP-7708", "EIP-7997", "EIP-8045", "EIP-8061"],
    note: "截至 2026-12：Sepolia 测试网 2026-10-06 已激活，Hoodi 测试网 2026-12-15 已激活；主网暂定 2027-01-26。共识规范 v1.7.0（2026-12-17）已写入主网纪元 505600（2027-01-26），但以太坊基金会的主网公告和客户端主网正式版尚未发布。",
  },
];

export function byTag(tag: TagId | "all"): Upgrade[] {
  return tag === "all" ? UPGRADES : UPGRADES.filter((u) => u.tags.includes(tag));
}
