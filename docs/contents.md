# 全书目录与组件清单

> 本文件由 `npm run gen-contents` 生成，不要手工修改。

## Part I 不变的基础

密码学、模运算与群、哈希、椭圆曲线、密钥与签名、比特币、共识理论。这些知识十年后依然成立。

### [第 1 章 为什么需要区块链](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/01-why-blockchain/)

核心问题：没有银行记账时，怎么防止同一笔钱被花两次？

- [1.1 钱就是一本账](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/01-why-blockchain/01-money-is-a-ledger/)
- [1.2 双花问题：数字的钱能被复制](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/01-why-blockchain/02-double-spending/)
- [1.3 没有中心：大家各记一本账](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/01-why-blockchain/03-many-ledgers/)
- [1.4 拜占庭将军问题](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/01-why-blockchain/04-byzantine-generals/)
- [1.5 区块链的答案](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/01-why-blockchain/05-blockchain-answer/)

### [第 2 章 数学工具箱：模运算、群与有限域](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/02-math-toolbox/)

核心问题：为什么密码学里的数字都要“绕圈”计算？

- [2.1 模运算：钟表上的算术](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/02-math-toolbox/01-modular-arithmetic/)
- [2.2 最大公约数与模逆元：模世界里的除法](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/02-math-toolbox/02-gcd-inverse/)
- [2.3 快速幂：几百步算出天文数字次方](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/02-math-toolbox/03-fast-power/)
- [2.4 群：会绕圈的运算](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/02-math-toolbox/04-groups/)
- [2.5 有限域：能加减乘除的有限世界](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/02-math-toolbox/05-finite-fields/)
- [2.6 离散对数：正着几百步，倒着极难](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/02-math-toolbox/06-discrete-log/)

### [第 3 章 哈希函数与 Merkle 树](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/03-hashes-merkle/)

核心问题：怎样给任意数据做一个无法伪造的指纹？

- [3.1 哈希是什么：数据的指纹](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/03-hashes-merkle/01-what-is-a-hash/)
- [3.2 三个安全性质与雪崩效应](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/03-hashes-merkle/02-security-properties/)
- [3.3 生日悖论：为什么碰撞只要约 2¹²⁸ 次](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/03-hashes-merkle/03-birthday-paradox/)
- [3.4 SHA-256 内部与哈希家族](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/03-hashes-merkle/04-inside-sha256/)
- [3.5 哈希在区块链里：用途总览与哈希链](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/03-hashes-merkle/05-hash-chain/)
- [3.6 Merkle 树与 Merkle 证明](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/03-hashes-merkle/06-merkle-tree/)

### [第 4 章 椭圆曲线](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/04-elliptic-curves/)

核心问题：为什么从私钥算公钥很容易，反过来却几乎不可能？

- [4.1 椭圆曲线长什么样](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/04-elliptic-curves/01-curve-shape/)
- [4.2 点加法：连线、交点、翻转](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/04-elliptic-curves/02-point-addition/)
- [4.3 搬到有限域：散点上的群](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/04-elliptic-curves/03-finite-field/)
- [4.4 标量乘法与倍加法](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/04-elliptic-curves/04-scalar-multiplication/)
- [4.5 为什么反过来难：ECDLP](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/04-elliptic-curves/05-ecdlp/)
- [4.6 secp256k1：比特币的曲线](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/04-elliptic-curves/06-secp256k1/)

### [第 5 章 密钥、地址与钱包](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/05-keys-addresses-wallets/)

核心问题：一个私钥为什么能对应好几个地址？

- [5.1 私钥 → 公钥 → 地址](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/05-keys-addresses-wallets/01-key-to-address/)
- [5.2 比特币的四种地址：同一把钥匙，不同的锁](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/05-keys-addresses-wallets/02-bitcoin-address-types/)
- [5.3 以太坊地址与其他链](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/05-keys-addresses-wallets/03-ethereum-and-others/)
- [5.4 输错一个字符会怎样：地址里的校验和](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/05-keys-addresses-wallets/04-checksums/)
- [5.5 助记词：12 个词是怎么来的](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/05-keys-addresses-wallets/05-mnemonic/)
- [5.6 HD 钱包：一个助记词，无数个地址](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/05-keys-addresses-wallets/06-hd-wallet/)
- [5.7 钱包到底是什么](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/05-keys-addresses-wallets/07-what-is-a-wallet/)

### [第 6 章 数字签名](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/06-signatures/)

核心问题：怎样证明“这笔转账是我发的”而不泄露私钥？

- [6.1 签名要解决什么](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/06-signatures/01-what-signatures-solve/)
- [6.2 最简单的思路：Schnorr](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/06-signatures/02-schnorr-idea/)
- [6.3 ECDSA：比特币与以太坊的签名](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/06-signatures/03-ecdsa/)
- [6.4 随机数 k 的生死线](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/06-signatures/04-nonce/)
- [6.5 Schnorr 签名与 Taproot](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/06-signatures/05-schnorr-taproot/)
- [6.6 各条链用什么签名](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/06-signatures/06-across-chains/)

### [第 7 章 比特币 I：交易与 UTXO](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/07-bitcoin-transactions/)

核心问题：比特币里根本没有“余额”，那钱存在哪里？

- [7.1 没有余额，只有一张张“钞票”](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/07-bitcoin-transactions/01-no-balance/)
- [7.2 一笔交易长什么样](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/07-bitcoin-transactions/02-anatomy/)
- [7.3 比特币脚本：锁和钥匙](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/07-bitcoin-transactions/03-script/)
- [7.4 SegWit 与 Taproot 的交易](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/07-bitcoin-transactions/04-segwit-taproot/)
- [7.5 内存池与手续费市场](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/07-bitcoin-transactions/05-mempool-fees/)
- [7.6 双花为什么被拦住](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/07-bitcoin-transactions/06-double-spend/)
- [7.7 UTXO 模型与账户模型](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/07-bitcoin-transactions/07-utxo-vs-account/)

### [第 8 章 比特币 II：区块与挖矿](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/08-bitcoin-blocks-mining/)

核心问题：矿工到底在“挖”什么，为什么历史改不了？

- [8.1 区块长什么样](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/08-bitcoin-blocks-mining/01-block-anatomy/)
- [8.2 工作量证明：一场哈希彩票](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/08-bitcoin-blocks-mining/02-proof-of-work/)
- [8.3 难度调整：为什么总是约 10 分钟](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/08-bitcoin-blocks-mining/03-difficulty/)
- [8.4 矿工的收入与 2100 万上限](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/08-bitcoin-blocks-mining/04-reward-supply/)
- [8.5 矿机、矿池与能耗](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/08-bitcoin-blocks-mining/05-miners-pools/)
- [8.6 最长链、分叉与确认](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/08-bitcoin-blocks-mining/06-longest-chain/)
- [8.7 51% 攻击能做什么、不能做什么](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/08-bitcoin-blocks-mining/07-51-percent/)

### [第 9 章 共识理论](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/09-consensus-theory/)

核心问题：一群互不信任的机器，怎样对同一份历史达成一致？

- [9.1 共识到底要解决什么](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/09-consensus-theory/01-what-consensus-solves/)
- [9.2 故障模型与网络模型](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/09-consensus-theory/02-faults-and-networks/)
- [9.3 拜占庭将军问题与 OM(1)](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/09-consensus-theory/03-byzantine-generals/)
- [9.4 法定人数与 1/3 界限](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/09-consensus-theory/04-quorum/)
- [9.5 中本聪共识：不知道有多少人也能一致](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/09-consensus-theory/05-nakamoto-consensus/)
- [9.6 抗女巫机制 ≠ 共识协议](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/09-consensus-theory/06-sybil-vs-consensus/)
- [9.7 阈值表：1/3、1/2、2/3 分别能做什么](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/09-consensus-theory/07-thresholds/)

## Part II 链的演化

以太坊与 PoS、MEV、L2，深入 Solana 与 Hyperliquid，以及其他主要公链。

### [第 10 章 以太坊：世界计算机](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/10-ethereum/)

核心问题：如果账本上不只记账，还能跑程序，会发生什么？

- [10.1 从“账本”到“计算机”](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/10-ethereum/01-world-computer/)
- [10.2 账户与世界状态](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/10-ethereum/02-accounts-state/)
- [10.3 EVM：以太坊虚拟机](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/10-ethereum/03-evm/)
- [10.4 Gas 与手续费](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/10-ethereum/04-gas/)
- [10.5 一笔交易的一生](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/10-ethereum/05-transaction-lifecycle/)
- [10.6 ERC 标准：代币背后的接口约定](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/10-ethereum/06-erc-standards/)
- [10.7 以太坊的升级史](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/10-ethereum/07-upgrades/)

### [第 11 章 以太坊 PoS](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/11-ethereum-pos/)

核心问题：质押的利息从哪来，新的 ETH 又从哪来？

- [11.1 为什么要质押](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/11-ethereum-pos/01-why-stake/)
- [11.2 时间的切法：slot 与 epoch](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/11-ethereum-pos/02-slots-epochs/)
- [11.3 怎样达成一致：Gasper](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/11-ethereum-pos/03-gasper/)
- [11.4 利息从哪来①：共识层奖励](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/11-ethereum-pos/04-consensus-rewards/)
- [11.5 利息从哪来②：执行层奖励](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/11-ethereum-pos/05-execution-rewards/)
- [11.6 新的 ETH 从哪来，怎样控制通胀](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/11-ethereum-pos/06-issuance-burn/)
- [11.7 存入、退出与排队](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/11-ethereum-pos/07-deposits-exits/)

### [第 12 章 MEV 与 PBS](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/12-mev-pbs/)

核心问题：谁决定交易的顺序，这个权力值多少钱？

- [12.1 排序就是权力](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/12-mev-pbs/01-ordering-power/)
- [12.2 MEV 的几种类型](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/12-mev-pbs/02-mev-types/)
- [12.3 MEV 供应链](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/12-mev-pbs/03-supply-chain/)
- [12.4 PBS 与 MEV-Boost](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/12-mev-pbs/04-pbs-mevboost/)
- [12.5 中心化与审查](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/12-mev-pbs/05-centralization-censorship/)
- [12.6 普通用户怎样自保](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/12-mev-pbs/06-protect-yourself/)
- [12.7 其他链上的 MEV](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/12-mev-pbs/07-other-chains/)

### [第 13 章 扩容与 L2](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/13-scaling-l2/)

核心问题：怎样在不牺牲安全的前提下让链跑得更快更便宜？

- [13.1 L1 为什么慢又贵](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/13-scaling-l2/01-why-slow/)
- [13.2 Rollup 的核心思想](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/13-scaling-l2/02-rollup-idea/)
- [13.3 乐观 Rollup 与欺诈证明](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/13-scaling-l2/03-optimistic/)
- [13.4 ZK Rollup 与有效性证明](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/13-scaling-l2/04-zk-rollup/)
- [13.5 数据放哪：calldata、blob 与 DA](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/13-scaling-l2/05-data-blobs/)
- [13.6 排序器、升级权限与安全阶段](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/13-scaling-l2/06-sequencer-stages/)
- [13.7 L2 地图](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/13-scaling-l2/07-l2-map/)
- [13.8 用户视角：存入、使用、提款](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/13-scaling-l2/08-user-view/)

### [第 14 章 Solana 深入](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/14-solana/)

核心问题：Solana 凭什么能做到亚秒级出块和高吞吐？

- [14.1 设计哲学：把一条链做成一台快机器](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/14-solana/01-design/)
- [14.2 账户模型：一切都是账户](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/14-solana/02-accounts/)
- [14.3 交易与并行执行：Sealevel](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/14-solana/03-sealevel/)
- [14.4 时间与出块：PoH、领导者、Gulf Stream、Turbine](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/14-solana/04-poh-leaders/)
- [14.5 共识与确认：从 TowerBFT 到 Alpenglow](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/14-solana/05-consensus/)
- [14.6 手续费、计算单元与本地费用市场](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/14-solana/06-fees/)
- [14.7 SOL 的发行与质押](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/14-solana/07-sol-staking/)
- [14.8 稳定性、客户端与生态](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/14-solana/08-stability-clients/)

### [第 15 章 Hyperliquid 深入](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/15-hyperliquid/)

核心问题：一条链怎样把整个订单簿交易所搬到链上？

- [15.1 设计思路：把交易所搬上链](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/15-hyperliquid/01-design/)
- [15.2 HyperBFT：共识与验证者](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/15-hyperliquid/02-hyperbft/)
- [15.3 HyperCore 订单簿：撮合、排序与手续费](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/15-hyperliquid/03-orderbook/)
- [15.4 价格与资金费：预言机价、标记价、每小时结算](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/15-hyperliquid/04-funding/)
- [15.5 保证金与清算：从强平价到自动减仓](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/15-hyperliquid/05-liquidation/)
- [15.6 HLP 与金库：谁在做你的对手盘](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/15-hyperliquid/06-hlp-vaults/)
- [15.7 HyperEVM 与 HIP：一条链上的两台机器](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/15-hyperliquid/07-hyperevm-hips/)
- [15.8 HYPE 代币：空投、回购与质押](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/15-hyperliquid/08-hype/)
- [15.9 风险、现状与对比](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/15-hyperliquid/09-risks/)

### [第 16 章 其他链速览](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/16-other-chains/)

核心问题：各条主要公链分别做了什么取舍？

- [16.1 比较框架：用同一把尺子量所有链](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/16-other-chains/01-framework/)
- [16.2 BNB Chain：少数验证者换来的速度](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/16-other-chains/02-bnb-chain/)
- [16.3 Move 系：Sui 与 Aptos](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/16-other-chains/03-move-chains/)
- [16.4 Cosmos 与模块化：一个应用一条链](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/16-other-chains/04-cosmos-modular/)
- [16.5 新一代高性能 EVM 链：Monad、Berachain、Sei](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/16-other-chains/05-new-evm-l1s/)
- [16.6 老牌与不同思路：TRON、TON、Avalanche、Cardano、Polkadot、NEAR](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/16-other-chains/06-other-l1s/)
- [16.7 比特币生态的扩展：闪电网络、侧链、Stacks、Babylon](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/16-other-chains/07-bitcoin-ecosystem/)
- [16.8 怎样评估一条链：一张检查清单](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/16-other-chains/08-evaluate/)

### [第 17 章 跨链与预言机](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/17-bridges-oracles/)

核心问题：链与链之间、链与现实世界之间，怎样传递可信的信息？

- [17.1 根本问题：链看不见外面](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/17-bridges-oracles/01-the-problem/)
- [17.2 资产怎么“过去”：四种跨链方式](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/17-bridges-oracles/02-asset-transfer/)
- [17.3 消息协议：跨链的“邮局”](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/17-bridges-oracles/03-messaging/)
- [17.4 桥为什么老被盗](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/17-bridges-oracles/04-bridge-hacks/)
- [17.5 预言机：把现实世界的数据搬上链](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/17-bridges-oracles/05-oracles/)
- [17.6 预言机操纵与防御](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/17-bridges-oracles/06-oracle-manipulation/)
- [17.7 其他链外信息：随机数、储备证明、事件结果](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/17-bridges-oracles/07-other-data/)
- [17.8 用户视角：跨链前的检查清单](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/17-bridges-oracles/08-user-checklist/)

## Part III 协议与应用

链与协议的关系，DEX、永续、借贷、稳定币、质押、预测市场、meme 发射台，头部项目图鉴、行业全景与两年大事记。

### [第 18 章 链与协议](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/18-chains-and-protocols/)

核心问题：“协议”和“链”到底是什么关系？

- [18.1 协议是什么：链上的一组合约加一套规则](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/18-chains-and-protocols/01-what-is-a-protocol/)
- [18.2 点一下“Swap”，背后发生了什么](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/18-chains-and-protocols/02-click-swap/)
- [18.3 可组合性：协议像乐高一样拼起来](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/18-chains-and-protocols/03-composability/)
- [18.4 同一个协议，为什么能在多条链上](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/18-chains-and-protocols/04-multichain/)
- [18.5 谁能改规则：可升级性、权限与前端](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/18-chains-and-protocols/05-upgrades-permissions/)
- [18.6 协议怎么赚钱](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/18-chains-and-protocols/06-revenue/)
- [18.7 协议分类地图：第三部分的目录](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/18-chains-and-protocols/07-protocol-map/)

### [第 19 章 代币与代币经济](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/19-tokens-tokenomics/)

核心问题：一个代币从发行、解锁到空投，背后是什么机制？

- [19.1 代币是什么：一张余额表](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/19-tokens-tokenomics/01-what-is-a-token/)
- [19.2 供应的几个数：总量、流通量、市值与 FDV](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/19-tokens-tokenomics/02-supply-fdv/)
- [19.3 分配与解锁：团队和投资人的币怎么锁](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/19-tokens-tokenomics/03-allocation-unlocks/)
- [19.4 空投：规则怎么定，怎么防女巫](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/19-tokens-tokenomics/04-airdrops/)
- [19.5 代币的价值从哪来](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/19-tokens-tokenomics/05-value-accrual/)
- [19.6 ve 模型：锁得越久，票越多](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/19-tokens-tokenomics/06-ve-model/)
- [19.7 发行方式与上市](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/19-tokens-tokenomics/07-launch-listing/)
- [19.8 风险、检查清单与监管](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/19-tokens-tokenomics/08-risks-checklist/)

### [第 20 章 DEX：去中心化交易所](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/20-dex/)

核心问题：没有做市商，价格是怎么来的？

- [20.1 没有做市商，怎么报价：订单簿与 AMM](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/20-dex/01-orderbook-vs-amm/)
- [20.2 x·y = k：一个公式怎样定价](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/20-dex/02-constant-product/)
- [20.3 做 LP：赚手续费，亏在哪里](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/20-dex/03-lp-impermanent-loss/)
- [20.4 集中流动性：Uniswap v3 的价格区间](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/20-dex/04-concentrated-liquidity/)
- [20.5 稳定币兑换：Curve 的 StableSwap 与其他曲线](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/20-dex/05-stableswap/)
- [20.6 Uniswap v4 与 Ekubo：单例合约、闪电记账、hooks 与扩展](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/20-dex/06-v4-ekubo/)
- [20.7 聚合器与路由：Jupiter 和 Solana 的 DEX](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/20-dex/07-aggregators-solana/)
- [20.8 意图、RFQ 与 MEV 防护](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/20-dex/08-intents-mev/)
- [20.9 现状地图：谁在成交，钱在哪里](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/20-dex/09-landscape/)

### [第 21 章 永续合约](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/21-perpetuals/)

核心问题：没有到期日的合约，怎样让价格贴住现货？

- [21.1 从期货到永续](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/21-perpetuals/01-futures-to-perps/)
- [21.2 资金费：把价格拉回现货的那只手](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/21-perpetuals/02-funding/)
- [21.3 杠杆与保证金的通用数学](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/21-perpetuals/03-leverage-margin/)
- [21.4 链上永续的三种架构](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/21-perpetuals/04-architectures/)
- [21.5 清算、保险基金与 ADL](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/21-perpetuals/05-liquidation-adl/)
- [21.6 LP 当对手方：赚谁的钱，亏在哪里](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/21-perpetuals/06-lp-counterparty/)
- [21.7 基差交易与资金费套利](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/21-perpetuals/07-basis-trade/)
- [21.8 现状与风险：2026-12 的链上永续](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/21-perpetuals/08-landscape-risks/)

### [第 22 章 借贷](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/22-lending/)

核心问题：没有信用审查，借贷协议怎样保证借出去的钱收得回来？

- [22.1 为什么链上借贷要超额抵押](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/22-lending/01-why-overcollateral/)
- [22.2 利率模型：利用率曲线与拐点](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/22-lending/02-interest-rates/)
- [22.3 LTV、清算阈值与健康因子](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/22-lending/03-health-factor/)
- [22.4 清算：谁来清算、赚多少、坏账从哪来](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/22-lending/04-liquidation/)
- [22.5 共享池、隔离市场与策展金库](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/22-lending/05-pools-vs-markets/)
- [22.6 Kamino 深入：Solana 上的借贷是怎么做的](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/22-lending/06-kamino/)
- [22.7 闪电贷与循环借贷](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/22-lending/07-flash-loop/)
- [22.8 现状与风险：2026-12 的链上借贷](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/22-lending/08-landscape-risks/)

### [第 23 章 稳定币](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/23-stablecoins/)

核心问题：一个代币怎样稳定地值 1 美元？

- [23.1 稳定币是什么：链上的美元与“能换回 1 美元”的承诺](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/23-stablecoins/01-what-and-why/)
- [23.2 法币储备型：USDT、USDC 怎样铸造、赎回和赚钱](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/23-stablecoins/02-fiat-backed/)
- [23.3 超额抵押型：DAI / USDS 与 Liquity](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/23-stablecoins/03-cdp/)
- [23.4 对冲型：Ethena USDe](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/23-stablecoins/04-synthetic/)
- [23.5 算法型与失败：Terra 的死亡螺旋](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/23-stablecoins/05-algorithmic/)
- [23.6 为什么会脱锚、怎样恢复](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/23-stablecoins/06-depeg/)
- [23.7 收益型稳定币：利息归谁](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/23-stablecoins/07-yield/)
- [23.8 现状、监管与风险：2026-12 的稳定币](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/23-stablecoins/08-landscape/)

### [第 24 章 质押与再质押](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/24-staking-restaking/)

核心问题：质押的代币还能再拿去用吗，风险叠在哪里？

- [24.1 从质押到流动性质押](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/24-staking-restaking/01-why-liquid/)
- [24.2 LST 怎么生息：rebase 与汇率](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/24-staking-restaking/02-rebase-vs-rate/)
- [24.3 LST 为什么会折价：退出队列与无套利区间](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/24-staking-restaking/03-discount-queue/)
- [24.4 Lido 与以太坊 LST 格局](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/24-staking-restaking/04-lido-eth-lst/)
- [24.5 Solana 与其他链的 LST](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/24-staking-restaking/05-solana-other-lst/)
- [24.6 再质押：同一份押金担保多个服务](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/24-staking-restaking/06-restaking/)
- [24.7 LRT 与积分经济](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/24-staking-restaking/07-lrt-points/)
- [24.8 风险怎么叠加：一张堆叠图与 2026 年的格局](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/24-staking-restaking/08-risk-stack/)

### [第 25 章 预测市场](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/25-prediction-markets/)

核心问题：Polymarket 上一个“是/否”的价格是怎么形成和结算的？

- [25.1 预测市场是什么：价格为什么像概率](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/25-prediction-markets/01-what-is/)
- [25.2 是 ＋ 否 ＝ 1：拆分、合并与套利](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/25-prediction-markets/02-yes-plus-no/)
- [25.3 订单簿：价格怎么碰出来](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/25-prediction-markets/03-order-book/)
- [25.4 没有对手也能成交：LMSR 与自动做市](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/25-prediction-markets/04-lmsr/)
- [25.5 谁来判定结果：规则、预言机与争议](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/25-prediction-markets/05-resolution/)
- [25.6 价格有多准：校准与 Brier 分数](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/25-prediction-markets/06-accuracy/)
- [25.7 平台与规模：Polymarket、Kalshi 与其他](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/25-prediction-markets/07-platforms/)
- [25.8 风险与监管](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/25-prediction-markets/08-risks-regulation/)

### [第 26 章 Meme 发射台](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/26-meme-launchpads/)

核心问题：pump.fun 上一个新币的价格曲线是怎么设计的？

- [26.1 发射台解决了什么](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/26-meme-launchpads/01-what-is-a-launchpad/)
- [26.2 联合曲线：价格怎样自己往上走](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/26-meme-launchpads/02-bonding-curve/)
- [26.3 毕业：从曲线搬到外盘](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/26-meme-launchpads/03-graduation/)
- [26.4 谁赚谁亏：钱只是换了口袋](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/26-meme-launchpads/04-who-wins/)
- [26.5 长尾与幸存者偏差：怎样读 meme 币的统计](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/26-meme-launchpads/05-long-tail/)
- [26.6 机器人、捆绑与假热度：怎样看懂公开数据](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/26-meme-launchpads/06-bots-red-flags/)
- [26.7 竞争与现状：谁在做发射台](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/26-meme-launchpads/07-landscape/)
- [26.8 风险、诉讼与监管](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/26-meme-launchpads/08-risks-regulation/)

### [第 27 章 项目图鉴](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/27-protocol-atlas/)

核心问题：各条链上最大的协议分别是谁，各自做什么？

- [27.1 怎么读这份图鉴](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/27-protocol-atlas/01-how-to-read/)
- [27.2 图鉴：61 个头部协议](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/27-protocol-atlas/02-atlas/)
- [27.3 按链看：每条链上谁最大](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/27-protocol-atlas/03-by-chain/)
- [27.4 按类别看：每一类在解决什么](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/27-protocol-atlas/04-by-category/)
- [27.5 代币有什么用，谁已经退场](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/27-protocol-atlas/05-token-uses/)
- [27.6 自己查一个陌生协议](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/27-protocol-atlas/06-check-a-protocol/)

### [第 28 章 做一个 dApp](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/28-build-a-dapp/)

核心问题：一个 Web3 应用由哪些部分组成，怎么搭起来？

- [28.1 一个 dApp 由哪几块组成](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/28-build-a-dapp/01-anatomy/)
- [28.2 例子：共享存钱罐](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/28-build-a-dapp/02-shared-jar/)
- [28.3 用 Solidity 写合约](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/28-build-a-dapp/03-solidity/)
- [28.4 编译、部署、升级与价格新鲜度](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/28-build-a-dapp/04-compile-deploy/)
- [28.5 用 Solana Anchor 再写一遍](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/28-build-a-dapp/05-anchor/)
- [28.6 前端与钱包：连接、签名、授权](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/28-build-a-dapp/06-frontend-wallet/)
- [28.7 RPC 与索引：从链上读数据](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/28-build-a-dapp/07-rpc-indexing/)
- [28.8 上线之前：清单、成本与工具](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/28-build-a-dapp/08-launch/)

### [第 29 章 安全与历史教训](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/29-security-lessons/)

核心问题：那些被盗的大案，分别错在哪一步？

- [29.1 全景：钱在哪一层丢的](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/29-security-lessons/01-where-money-is-lost/)
- [29.2 合约逻辑：代码写错了](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/29-security-lessons/02-contract-logic/)
- [29.3 价格、治理与经济设计](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/29-security-lessons/03-price-governance/)
- [29.4 桥与签名流程：签的不是看到的](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/29-security-lessons/04-bridges-signing/)
- [29.5 密钥、内部人与供应链](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/29-security-lessons/05-keys-insiders/)
- [29.6 普通用户最常见的丢法](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/29-security-lessons/06-user-losses/)
- [29.7 怎样防，丢了能不能追回](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/29-security-lessons/07-defence/)
- [29.8 大案总表与五条教训](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/29-security-lessons/08-timeline/)

### [第 30 章 前沿](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/30-frontiers/)

核心问题：量子计算机、账户抽象和 intents 会怎样改变这一切？

- [30.1 前沿怎么看：路线图不是现实](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/30-frontiers/01-how-to-read/)
- [30.2 量子计算机能破什么、不能破什么](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/30-frontiers/02-what-quantum-breaks/)
- [30.3 还有多远：估计、硬件与 2026 年 12 月](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/30-frontiers/03-how-far/)
- [30.4 哪些币更危险：公钥露没露](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/30-frontiers/04-which-coins/)
- [30.5 抗量子的签名：用哈希做锁](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/30-frontiers/05-post-quantum-signatures/)
- [30.6 各条链怎样换锁](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/30-frontiers/06-changing-the-locks/)
- [30.7 账户抽象：把锁变成程序](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/30-frontiers/07-account-abstraction/)
- [30.8 意图与链抽象：只说结果，不管在哪条链](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/30-frontiers/08-intents-chain-abstraction/)
- [30.9 其他前沿：证明、隐私、AI 代理、机构](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/30-frontiers/09-other-frontiers/)
- [30.10 回顾全书](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/30-frontiers/10-looking-back/)

### [第 31 章 行业全景：谁活着，谁死了](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/)

核心问题：和一年前、两年前相比，这个行业变成了什么样？

- [31.1 一页看懂 2026 年底的行业](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/01-now/)
- [31.2 扣掉币价以后，谁真的在增长](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/02-price-vs-quantity/)
- [31.3 排名变迁：两年前的前三十名现在在哪](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/03-rankings/)
- [31.4 一个项目能活多久](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/04-survival/)
- [31.5 牛熊周期，和“四年一轮”靠不靠谱](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/05-cycles/)
- [31.6 ETF 与囤币公司：币价之外的两台机器](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/06-etf-treasuries/)
- [31.7 项目墓地：70 个倒下的名字](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/07-graveyard/)
- [31.8 差点死但活下来的，和新面孔](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/08-survivors-newcomers/)
- [31.9 潮起潮落：NFT、链游、社交、铭文、AI、RWA…](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/09-hype-sectors/)
- [31.10 交易所、融资与监管：三张地图](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/10-exchanges-funding-rules/)
- [31.11 看出来的规律，和以后自己怎么跟踪](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/11-lessons/)

### [第 32 章 两年大事记](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/32-two-years/)

核心问题：2024 年底到 2026 年底，到底发生了哪些事，经过是什么？

- [32.1 大事年表：2024 年 11 月到 2026 年 12 月](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/32-two-years/01-timeline/)
- [32.2 价格与爆仓：七次大跌和一次暴涨的经过](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/32-two-years/02-crashes/)
- [32.3 监管转向：两年里规则怎样变的](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/32-two-years/03-policy/)
- [32.4 四起大案的后来](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/32-two-years/04-big-hacks-aftermath/)
- [32.5 其他事故与骗局](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/32-two-years/05-other-incidents/)
- [32.6 热钱与叙事（上）：五个退潮的热潮](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/32-two-years/06-narratives-1/)
- [32.7 热钱与叙事（下）：涨回来的，和留下来的](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/32-two-years/07-narratives-2/)
- [32.8 关门与转型：谁走了，怎么走的](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/32-two-years/08-closures/)

## Part IV 问题驱动

从一个具体问题出发，把数量级算清楚，再链接回相关章节。

- [控制比特币 51% 算力，能篡改历史或凭空增加 BTC 吗？](https://handsomevictor.github.io/victor-blockchain-knowledge/qa/02-bitcoin-51-percent/)
- [同样的攻击在以太坊上需要多少 stake？1/3、1/2、2/3 分别能做什么？](https://handsomevictor.github.io/victor-blockchain-knowledge/qa/03-ethereum-pos-attack/)
- [比特币挖矿到底在“挖”什么？](https://handsomevictor.github.io/victor-blockchain-knowledge/qa/04-what-is-mining/)
- [以太坊质押是怎么回事？利息从哪来？](https://handsomevictor.github.io/victor-blockchain-knowledge/qa/05-ethereum-staking-yield/)
- [新增的 ETH 从哪里来？怎么防止过度通胀？](https://handsomevictor.github.io/victor-blockchain-knowledge/qa/06-eth-issuance/)
- [以太坊的各次升级分别在干什么？](https://handsomevictor.github.io/victor-blockchain-knowledge/qa/07-ethereum-upgrades/)
- [ERC-20、ERC-721 这些数字是什么意思？](https://handsomevictor.github.io/victor-blockchain-knowledge/qa/08-erc-numbers/)
- [一个私钥为什么能对应好几个地址？](https://handsomevictor.github.io/victor-blockchain-knowledge/qa/09-one-key-many-addresses/)

## 交互组件

共 101 个。代码在 `src/widgets/<名字>/`，测试在 `tests/<名字>.test.ts`。

| 组件 | 用在哪一页 | 同名测试 |
|---|---|---|
| `abienc` | [28.4 编译、部署、升级与价格新鲜度](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/28-build-a-dapp/04-compile-deploy/) | 有 |
| `addr` | [5.2 比特币的四种地址：同一把钥匙，不同的锁](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/05-keys-addresses-wallets/02-bitcoin-address-types/)<br>[5.4 输错一个字符会怎样：地址里的校验和](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/05-keys-addresses-wallets/04-checksums/)<br>[一个私钥为什么能对应好几个地址？](https://handsomevictor.github.io/victor-blockchain-knowledge/qa/09-one-key-many-addresses/) | 有 |
| `adlsim` | [21.5 清算、保险基金与 ADL](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/21-perpetuals/05-liquidation-adl/) | 有 |
| `airdrop` | [19.4 空投：规则怎么定，怎么防女巫](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/19-tokens-tokenomics/04-airdrops/) | 有 |
| `amm` | [20.2 x·y = k：一个公式怎样定价](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/20-dex/02-constant-product/) | 有 |
| `atlas` | [27.2 图鉴：61 个头部协议](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/27-protocol-atlas/02-atlas/)<br>[27.3 按链看：每条链上谁最大](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/27-protocol-atlas/03-by-chain/)<br>[27.4 按类别看：每一类在解决什么](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/27-protocol-atlas/04-by-category/)<br>[27.5 代币有什么用，谁已经退场](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/27-protocol-atlas/05-token-uses/) | 有 |
| `avalanche` | [3.2 三个安全性质与雪崩效应](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/03-hashes-merkle/02-security-properties/) | 有 |
| `basefee` | [10.4 Gas 与手续费](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/10-ethereum/04-gas/) | 有 |
| `basistrade` | [21.7 基差交易与资金费套利](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/21-perpetuals/07-basis-trade/) | 有 |
| `bisect` | [13.3 乐观 Rollup 与欺诈证明](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/13-scaling-l2/03-optimistic/) | 有 |
| `bridgesim` | [17.2 资产怎么“过去”：四种跨链方式](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/17-bridges-oracles/02-asset-transfer/) | 有 |
| `calibration` | [25.6 价格有多准：校准与 Brier 分数](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/25-prediction-markets/06-accuracy/) | 有 |
| `catchup` | [8.6 最长链、分叉与确认](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/08-bitcoin-blocks-mining/06-longest-chain/)<br>[控制比特币 51% 算力，能篡改历史或凭空增加 BTC 吗？](https://handsomevictor.github.io/victor-blockchain-knowledge/qa/02-bitcoin-51-percent/) | 有 |
| `cdpvault` | [23.3 超额抵押型：DAI / USDS 与 Liquity](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/23-stablecoins/03-cdp/) | 有 |
| `chaincompare` | [16.1 比较框架：用同一把尺子量所有链](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/16-other-chains/01-framework/) | 有 |
| `composer` | [18.3 可组合性：协议像乐高一样拼起来](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/18-chains-and-protocols/03-composability/) | 有 |
| `curvetrade` | [26.2 联合曲线：价格怎样自己往上走](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/26-meme-launchpads/02-bonding-curve/) | 有 |
| `cycleruler` | [31.5 牛熊周期，和“四年一轮”靠不靠谱](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/05-cycles/) | 有 |
| `dappflow` | [28.1 一个 dApp 由哪几块组成](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/28-build-a-dapp/01-anatomy/) | 有 |
| `dlog` | [2.6 离散对数：正着几百步，倒着极难](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/02-math-toolbox/06-discrete-log/) | 有 |
| `doublespend` | [1.3 没有中心：大家各记一本账](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/01-why-blockchain/03-many-ledgers/) | 有 |
| `ecdlp` | [4.5 为什么反过来难：ECDLP](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/04-elliptic-curves/05-ecdlp/) | 有 |
| `ecfield` | [4.3 搬到有限域：散点上的群](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/04-elliptic-curves/03-finite-field/)<br>[4.4 标量乘法与倍加法](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/04-elliptic-curves/04-scalar-multiplication/)<br>[一个私钥为什么能对应好几个地址？](https://handsomevictor.github.io/victor-blockchain-knowledge/qa/09-one-key-many-addresses/) | 有 |
| `ecreal` | [4.1 椭圆曲线长什么样](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/04-elliptic-curves/01-curve-shape/)<br>[4.2 点加法：连线、交点、翻转](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/04-elliptic-curves/02-point-addition/) | 有 |
| `erc20` | [10.6 ERC 标准：代币背后的接口约定](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/10-ethereum/06-erc-standards/)<br>[ERC-20、ERC-721 这些数字是什么意思？](https://handsomevictor.github.io/victor-blockchain-knowledge/qa/08-erc-numbers/) | 有 |
| `euclid` | [2.2 最大公约数与模逆元：模世界里的除法](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/02-math-toolbox/02-gcd-inverse/) | 有 |
| `evm` | [10.3 EVM：以太坊虚拟机](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/10-ethereum/03-evm/) | 有 |
| `exitwindow` | [13.6 排序器、升级权限与安全阶段](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/13-scaling-l2/06-sequencer-stages/) | 有 |
| `feesplit` | [18.6 协议怎么赚钱](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/18-chains-and-protocols/06-revenue/) | 有 |
| `finality` | [11.3 怎样达成一致：Gasper](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/11-ethereum-pos/03-gasper/) | 有 |
| `funding` | [15.4 价格与资金费：预言机价、标记价、每小时结算](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/15-hyperliquid/04-funding/) | 有 |
| `generals` | [9.3 拜占庭将军问题与 OM(1)](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/09-consensus-theory/03-byzantine-generals/) | 有 |
| `graveyard` | [31.7 项目墓地：70 个倒下的名字](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/07-graveyard/) | 有 |
| `hd` | [5.6 HD 钱包：一个助记词，无数个地址](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/05-keys-addresses-wallets/06-hd-wallet/) | 有 |
| `healthliq` | [22.4 清算：谁来清算、赚多少、坏账从哪来](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/22-lending/04-liquidation/) | 有 |
| `incidentlog` | [29.8 大案总表与五条教训](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/29-security-lessons/08-timeline/) | 有 |
| `issuance` | [11.4 利息从哪来①：共识层奖励](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/11-ethereum-pos/04-consensus-rewards/) | 有 |
| `jarsim` | [28.3 用 Solidity 写合约](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/28-build-a-dapp/03-solidity/) | 有 |
| `keyexposure` | [30.4 哪些币更危险：公钥露没露](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/30-frontiers/04-which-coins/) | 有 |
| `lamport` | [30.5 抗量子的签名：用哈希做锁](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/30-frontiers/05-post-quantum-signatures/) | 有 |
| `lmsr` | [25.4 没有对手也能成交：LMSR 与自动做市](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/25-prediction-markets/04-lmsr/) | 有 |
| `longtail` | [26.5 长尾与幸存者偏差：怎样读 meme 币的统计](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/26-meme-launchpads/05-long-tail/) | 有 |
| `loopcalc` | [22.7 闪电贷与循环借贷](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/22-lending/07-flash-loop/) | 有 |
| `losscurve` | [29.1 全景：钱在哪一层丢的](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/29-security-lessons/01-where-money-is-lost/) | 有 |
| `lprange` | [20.3 做 LP：赚手续费，亏在哪里](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/20-dex/03-lp-impermanent-loss/)<br>[20.4 集中流动性：Uniswap v3 的价格区间](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/20-dex/04-concentrated-liquidity/) | 有 |
| `lstdiscount` | [24.3 LST 为什么会折价：退出队列与无套利区间](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/24-staking-restaking/03-discount-queue/) | 有 |
| `lstrate` | [24.2 LST 怎么生息：rebase 与汇率](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/24-staking-restaking/02-rebase-vs-rate/) | 有 |
| `margin` | [15.5 保证金与清算：从强平价到自动减仓](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/15-hyperliquid/05-liquidation/) | 有 |
| `memepnl` | [26.4 谁赚谁亏：钱只是换了口袋](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/26-meme-launchpads/04-who-wins/) | 有 |
| `merkle` | [3.6 Merkle 树与 Merkle 证明](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/03-hashes-merkle/06-merkle-tree/) | 有 |
| `mining` | [8.2 工作量证明：一场哈希彩票](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/08-bitcoin-blocks-mining/02-proof-of-work/)<br>[比特币挖矿到底在“挖”什么？](https://handsomevictor.github.io/victor-blockchain-knowledge/qa/04-what-is-mining/) | 有 |
| `modclock` | [2.1 模运算：钟表上的算术](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/02-math-toolbox/01-modular-arithmetic/) | 有 |
| `multisig` | [17.4 桥为什么老被盗](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/17-bridges-oracles/04-bridge-hacks/) | 有 |
| `nakamoto` | [16.8 怎样评估一条链：一张检查清单](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/16-other-chains/08-evaluate/) | 有 |
| `netissuance` | [11.6 新的 ETH 从哪来，怎样控制通胀](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/11-ethereum-pos/06-issuance-burn/)<br>[新增的 ETH 从哪里来？怎么防止过度通胀？](https://handsomevictor.github.io/victor-blockchain-knowledge/qa/06-eth-issuance/) | 有 |
| `oraclemanip` | [17.6 预言机操纵与防御](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/17-bridges-oracles/06-oracle-manipulation/) | 有 |
| `orderbook` | [15.3 HyperCore 订单簿：撮合、排序与手续费](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/15-hyperliquid/03-orderbook/) | 有 |
| `ordering` | [12.1 排序就是权力](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/12-mev-pbs/01-ordering-power/) | 有 |
| `parallel` | [16.3 Move 系：Sui 与 Aptos](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/16-other-chains/03-move-chains/) | 有 |
| `payoutrun` | [32.8 关门与转型：谁走了，怎么走的](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/32-two-years/08-closures/) | 有 |
| `pbs` | [12.4 PBS 与 MEV-Boost](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/12-mev-pbs/04-pbs-mevboost/) | 有 |
| `pegarb` | [23.6 为什么会脱锚、怎样恢复](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/23-stablecoins/06-depeg/) | 有 |
| `periodgrid` | [30.2 量子计算机能破什么、不能破什么](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/30-frontiers/02-what-quantum-breaks/) | 有 |
| `perparch` | [21.4 链上永续的三种架构](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/21-perpetuals/04-architectures/) | 有 |
| `poh` | [14.4 时间与出块：PoH、领导者、Gulf Stream、Turbine](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/14-solana/04-poh-leaders/) | 有 |
| `popupquiz` | [29.6 普通用户最常见的丢法](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/29-security-lessons/06-user-losses/) | 有 |
| `powercycle` | [2.4 群：会绕圈的运算](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/02-math-toolbox/04-groups/) | 有 |
| `quorum` | [9.4 法定人数与 1/3 界限](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/09-consensus-theory/04-quorum/) | 有 |
| `rankshift` | [31.3 排名变迁：两年前的前三十名现在在哪](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/03-rankings/) | 有 |
| `ratecurve` | [22.2 利率模型：利用率曲线与拐点](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/22-lending/02-interest-rates/) | 有 |
| `realsig` | [6.1 签名要解决什么](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/06-signatures/01-what-signatures-solve/)<br>[6.6 各条链用什么签名](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/06-signatures/06-across-chains/) | 有 |
| `rent` | [14.2 账户模型：一切都是账户](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/14-solana/02-accounts/) | 有 |
| `retarget` | [8.3 难度调整：为什么总是约 10 分钟](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/08-bitcoin-blocks-mining/03-difficulty/) | 有 |
| `riskstack` | [24.8 风险怎么叠加：一张堆叠图与 2026 年的格局](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/24-staking-restaking/08-risk-stack/) | 有 |
| `rollupcost` | [13.5 数据放哪：calldata、blob 与 DA](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/13-scaling-l2/05-data-blobs/) | 有 |
| `router` | [20.7 聚合器与路由：Jupiter 和 Solana 的 DEX](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/20-dex/07-aggregators-solana/) | 有 |
| `sandwich` | [12.2 MEV 的几种类型](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/12-mev-pbs/02-mev-types/) | 有 |
| `script` | [7.3 比特币脚本：锁和钥匙](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/07-bitcoin-transactions/03-script/) | 有 |
| `sealevel` | [14.3 交易与并行执行：Sealevel](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/14-solana/03-sealevel/) | 有 |
| `secp` | [4.6 secp256k1：比特币的曲线](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/04-elliptic-curves/06-secp256k1/) | 有 |
| `sectorwaves` | [31.9 潮起潮落：NFT、链游、社交、铭文、AI、RWA…](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/09-hype-sectors/) | 有 |
| `sigspace` | [30.5 抗量子的签名：用哈希做锁](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/30-frontiers/05-post-quantum-signatures/) | 有 |
| `solfee` | [14.6 手续费、计算单元与本地费用市场](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/14-solana/06-fees/) | 有 |
| `spendrace` | [30.4 哪些币更危险：公钥露没露](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/30-frontiers/04-which-coins/) | 有 |
| `spreadrisk` | [29.8 大案总表与五条教训](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/29-security-lessons/08-timeline/) | 有 |
| `stableswap` | [20.5 稳定币兑换：Curve 的 StableSwap 与其他曲线](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/20-dex/05-stableswap/) | 有 |
| `supply` | [8.4 矿工的收入与 2100 万上限](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/08-bitcoin-blocks-mining/04-reward-supply/) | 有 |
| `survcurve` | [31.4 一个项目能活多久](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/04-survival/) | 有 |
| `swapjourney` | [18.2 点一下“Swap”，背后发生了什么](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/18-chains-and-protocols/02-click-swap/) | 有 |
| `terraspiral` | [23.5 算法型与失败：Terra 的死亡螺旋](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/23-stablecoins/05-algorithmic/) | 有 |
| `thennow` | [31.1 一页看懂 2026 年底的行业](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/01-now/)<br>[31.2 扣掉币价以后，谁真的在增长](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/31-industry-overview/02-price-vs-quantity/) | 有 |
| `thresholds` | [9.7 阈值表：1/3、1/2、2/3 分别能做什么](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/09-consensus-theory/07-thresholds/)<br>[同样的攻击在以太坊上需要多少 stake？1/3、1/2、2/3 分别能做什么？](https://handsomevictor.github.io/victor-blockchain-knowledge/qa/03-ethereum-pos-attack/) | 有 |
| `timeline` | [32.1 大事年表：2024 年 11 月到 2026 年 12 月](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/32-two-years/01-timeline/) | 有 |
| `toysig` | [6.2 最简单的思路：Schnorr](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/06-signatures/02-schnorr-idea/)<br>[6.3 ECDSA：比特币与以太坊的签名](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/06-signatures/03-ecdsa/)<br>[6.4 随机数 k 的生死线](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/06-signatures/04-nonce/) | 有 |
| `txweight` | [7.4 SegWit 与 Taproot 的交易](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/07-bitcoin-transactions/04-segwit-taproot/) | 有 |
| `unlock` | [19.3 分配与解锁：团队和投资人的币怎么锁](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/19-tokens-tokenomics/03-allocation-unlocks/) | 有 |
| `upgrades` | [10.7 以太坊的升级史](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/10-ethereum/07-upgrades/)<br>[以太坊的各次升级分别在干什么？](https://handsomevictor.github.io/victor-blockchain-knowledge/qa/07-ethereum-upgrades/) | 有 |
| `utxo` | [7.1 没有余额，只有一张张“钞票”](https://handsomevictor.github.io/victor-blockchain-knowledge/foundations/07-bitcoin-transactions/01-no-balance/) | 有 |
| `valreward` | [11.4 利息从哪来①：共识层奖励](https://handsomevictor.github.io/victor-blockchain-knowledge/chains/11-ethereum-pos/04-consensus-rewards/)<br>[以太坊质押是怎么回事？利息从哪来？](https://handsomevictor.github.io/victor-blockchain-knowledge/qa/05-ethereum-staking-yield/) | 有 |
| `velock` | [19.6 ve 模型：锁得越久，票越多](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/19-tokens-tokenomics/06-ve-model/) | 有 |
| `yesno` | [25.3 订单簿：价格怎么碰出来](https://handsomevictor.github.io/victor-blockchain-knowledge/protocols/25-prediction-markets/03-order-book/) | 有 |
