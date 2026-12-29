# 三国杀·群雄逐鹿（Three Kingdoms Card Battle PWA）

一款以三国杀经典身份场为核心的**纯前端离线可玩策略卡牌对战 PWA**。包含独立数据驱动与事件栈驱动的规则引擎、25 位经典标准武将完整实装技能、标准/军争双牌堆、5 档本地博弈 AI 与贝叶斯身份推断、12 课可操作互动教学、全量图鉴、战绩统计与自动存档恢复。

> 本项目为个人娱乐与学习向策略桌游 PWA，全部视觉、SVG 纹章、水墨插画与 Web Audio 合成音效均为原创制作，不依赖任何付费 API、大模型接口或登录注册，首次加载后即可完全离线运行。

---

## 一、功能清单

- **完整经典身份场**：支持 2 人演武练习，以及 4 / 5 / 6 / 7 / 8 人标准身份场（主公 / 忠臣 / 反贼 / 内奸随机分配、主公亮将与 +1 体力上限、阵亡亮身份、反贼击杀摸 3 牌、主公误杀忠臣全弃牌、主忠/反贼/内奸单挑三套胜负判定）。
- **事件栈驱动规则引擎**：支持完整 6 阶段回合流转、多层嵌套【无懈可击】反制、判定与【鬼才】改判/【天妒】收牌、濒死求桃与救援、全部基本牌/锦囊牌/延时锦囊/装备牌结算。
- **25 位经典标准武将**：魏（7）、蜀（7）、吴（8）、群（3），所有技能均已真实编码可发动，并通过自动化测试验证。
- **5 档本地 AI 与独立身份推断**：新手 / 普通 / 进阶 / 高手 / 宗师；AI 严守公平原则，绝不窥视隐藏身份与对手手牌，仅基于公开攻防行为维护身份概率分布。
- **12 课零基础互动教学**：固定牌堆与实战场景，直接可出牌操作，覆盖桌面、身份、基本牌、杀闪、桃、锦囊、装备距离、回合、技能、濒死、身份判断与完整实战。
- **全量图鉴与实战练习**：武将图鉴（按势力/体力/定位/技能类型筛选与收藏，一键带入练习）与卡牌图鉴（与规则引擎共用同一数据源）。
- **本地自动存档与战绩统计**：回合任意时刻自动序列化完整游戏状态与随机数状态，刷新即可恢复；统计总胜率、各身份胜率、常用武将胜率及最近 20 场详细战报。
- **PWA 离线安装与移动优先交互**：完整 `manifest.webmanifest`、`sw.js` 离线缓存、192×192 / 512×512 图标、`100dvh`、`viewport-fit=cover` 与刘海/底栏安全区域适配。

---

## 二、游戏规则说明（经典标准版统一口径）

1. **默认身份配置**：
   - 2 人练习：1 主公 + 1 反贼（无主公额外血量）
   - 4 人场：1 主公 + 1 忠臣 + 1 反贼 + 1 内奸
   - 5 人场：1 主公 + 1 忠臣 + 2 反贼 + 1 内奸
   - 6 人场：1 主公 + 1 忠臣 + 3 反贼 + 1 内奸
   - 7 人场：1 主公 + 2 忠臣 + 3 反贼 + 1 内奸
   - 8 人场：1 主公 + 2 忠臣 + 4 反贼 + 1 内奸
2. **回合阶段**：准备阶段 → 判定阶段（后置先判）→ 摸牌阶段（默认摸 2 张）→ 出牌阶段 → 弃牌阶段（手牌上限等于当前体力）→ 结束阶段。
3. **胜利条件**：
   - **主公与忠臣**：消灭所有反贼与内奸，主公存活。
   - **反贼**：主公阵亡，且不满足内奸单独获胜条件。
   - **内奸**：消灭其他所有角色，最后单挑击败主公。

---

## 三、已实装 25 位经典武将清单

| 势力 | 武将 | 体力 | 已实装技能（经典标准版口径） |
| --- | --- | --- | --- |
| **魏** | 曹操 | 4 | 奸雄、护驾（主公技） |
| **魏** | 司马懿 | 3 | 反馈、鬼才 |
| **魏** | 夏侯惇 | 4 | 刚烈 |
| **魏** | 张辽 | 4 | 突袭 |
| **魏** | 许褚 | 4 | 裸衣 |
| **魏** | 郭嘉 | 3 | 天妒、遗计 |
| **魏** | 甄姬 | 3 | 洛神、倾国 |
| **蜀** | 刘备 | 4 | 仁德、激将（主公技） |
| **蜀** | 关羽 | 4 | 武圣 |
| **蜀** | 张飞 | 4 | 咆哮 |
| **蜀** | 诸葛亮 | 3 | 观星、空城 |
| **蜀** | 赵云 | 4 | 龙胆 |
| **蜀** | 马超 | 4 | 马术、铁骑 |
| **蜀** | 黄月英 | 3 | 集智、奇才 |
| **吴** | 孙权 | 4 | 制衡、救援（主公技） |
| **吴** | 甘宁 | 4 | 奇袭 |
| **吴** | 吕蒙 | 4 | 克己 |
| **吴** | 黄盖 | 4 | 苦肉 |
| **吴** | 周瑜 | 3 | 英姿、反间 |
| **吴** | 大乔 | 3 | 国色、流离 |
| **吴** | 陆逊 | 3 | 谦逊、连营 |
| **吴** | 孙尚香 | 3 | 结姻、枭姬 |
| **群** | 华佗 | 3 | 青囊、急救 |
| **群** | 吕布 | 4 | 无双 |
| **群** | 貂蝉 | 3 | 离间、闭月 |

---

## 四、已实装卡牌清单（标准 108 张 / 军争 151 张）

- **基本牌（6 种）**：杀、火杀、雷杀、闪、桃、酒
- **普通锦囊（10 种）**：决斗、过河拆桥、顺手牵羊、无中生有、南蛮入侵、万箭齐发、桃园结义、五谷丰登、借刀杀人、无懈可击（支持多层嵌套反制）
- **延时锦囊（3 种）**：乐不思蜀、闪电（流转传递）、兵粮寸断
- **武器（11 种）**：诸葛连弩、雌雄双股剑、青釭剑、青龙偃月刀、丈八蛇矛、贯石斧、方天画戟、麒麟弓、古锭刀、寒冰剑、朱雀羽扇
- **防具（4 种）**：八卦阵、仁王盾、藤甲、白银狮子
- **坐骑（7 种）**：进攻 -1 马（赤兔、大宛、紫骍）、防御 +1 马（的卢、绝影、爪黄飞电、骅骝）
- **宝物区**：已在 `EquipmentZone.treasure` 预留扩展槽位

---

## 五、本地开发、运行与测试

```bash
npm install
npm run dev       # 本地开发服务（默认 http://localhost:5173）
npm run test      # 运行全部规则引擎、25 武将与 AI 模拟自动化测试
npm run build     # TypeScript 类型校验 + Vite 生产构建
npm run preview   # 本地预览生产构建
bash scripts/check.sh  # 完整一键质检（类型 + 测试 + 生产构建 + 烟雾验收）
```

### 手机访问与 PWA 安装
1. 本地局域网测试：执行 `npx vite --host 0.0.0.0`，在手机浏览器访问电脑局域网 IP（如 `http://192.168.x.x:5173`）。
2. **iPhone（Safari）安装**：打开部署后的 HTTPS 链接 → 点击底部「分享」→ 选择「添加到主屏幕」。
3. **Android（Chrome / Edge）安装**：打开页面后点击首页「安装到桌面」或浏览器菜单「安装应用」。
4. **Windows 桌面安装**：在 Chrome / Edge 地址栏右侧点击安装图标即可作为独立窗口运行，并支持断网离线游玩。

---

## 六、GitHub Pages 部署

项目已内置相对路径构建配置（`vite.config.ts` 默认 `VITE_BASE=./`）及 GitHub Actions 自动部署流水线（`.github/workflows/deploy-pages.yml`）：

1. 将代码推送至 GitHub 仓库 `main` 分支（默认归属账号 `xiaguowei-simon`）。
2. 在仓库 **Settings → Pages → Build and deployment** 中将 Source 设为 **GitHub Actions**。
3. 每次推送到 `main` 分支时自动运行类型检查、全部单元测试并部署至：
   `https://xiaguowei-simon.github.io/three-kingdoms-pwa/`

---

## 七、项目目录结构

```text
three-kingdoms-pwa/
├── public/
│   ├── icons/                 # 192x192 & 512x512 原创 PNG/SVG PWA 图标
│   ├── manifest.webmanifest   # PWA 清单（相对路径）
│   └── sw.js                  # 离线缓存 Service Worker
├── src/
│   ├── ai/                    # AIPlayer, AIIdentity, AICardValue, AITargeting, Assistant
│   ├── components/            # board/, cards/, common/, dialogs/
│   ├── data/                  # heroes/, cards/, skills/, identities/, tutorials/
│   ├── engine/                # GameEngine, GameState, CardValidator, SkillExecutor, DistanceCalculator, VictoryChecker
│   ├── network/               # 可插拔权威 WebSocket 联机协议适配器
│   ├── pages/                 # Home, GameSetup, GameBoard, Multiplayer, HeroGallery, CardGallery, Tutorial, Statistics, Settings
│   ├── storage/               # 自动存档序列化与本地战绩/设置持久化
│   ├── store/                 # Zustand 全局状态管理
│   ├── styles/                # 墨漆宣纸桌游视觉系统与移动端原生样式
│   ├── types/                 # 全量共享类型定义
│   └── utils/                 # 确定性 Mulberry32 PRNG & Web Audio 合成音效
├── tests/                     # 规则引擎、25 武将技能、AI 模拟与构建验收测试
├── scripts/check.sh           # 一键确定性质检脚本
└── DESIGN.md                  # 视觉与交互设计规范
```

---

## 八、如何扩展本项目

- **新增武将**：在 `src/types/game.ts` 追加 `HeroId` 与 `SkillId` → 在 `src/data/skills/skills.ts` 和 `src/data/heroes/heroes.ts` 注册元数据 → 主动技在 `src/engine/SkillExecutor.ts` 和 `src/engine/CardValidator.ts` 实现，触发技在 `src/engine/GameEngine.ts` 对应结算帧接入 → 在 `tests/heroes.skills.test.ts` 补充自动化测试。
- **新增卡牌**：在 `src/types/game.ts` 追加 `CardKey` → 在 `src/data/cards/cards.ts` 添加定义与牌堆配方 → 在 `src/engine/CardValidator.ts` 添加合法性与目标校验 → 在 `src/engine/GameEngine.ts` 添加结算分支。
- **新增技能**：通过 `SkillDefinition` 统一注册，主循环通过可序列化 `ResolutionFrame` 栈驱动，无需复制游戏主流程。
- **扩展游戏模式**：在 `src/data/identities/identities.ts` 与 `src/engine/VictoryChecker.ts` 增加模式配置与胜负判定规则（如国战、3V3、欢乐成双等）。

---

## 九、多人联机架构说明与已知限制

- **多人联机状态**：当前版本为纯前端离线 PWA。GitHub Pages 不提供实时房间服务器，因此界面中明确将多人联机标为「待接入权威服务」，不伪造虚假房间号。`src/network/MultiplayerAdapter.ts` 已完整定义 `WebSocketMultiplayerTransport` 与客户端/服务端消息协议，可直接对接基于同一套 `GameEngine.ts` 与 `getVisibleGameState` 构建的 Node.js / Cloudflare Workers 权威主机。
- **已知限制**：
  - 第一版聚焦标准版 25 武将与军争核心牌堆，暂未包含铁索连环（属性伤害传导）与火攻/木牛流马等扩展，相关元素属性与宝物槽位均已在数据结构中预留。
  - 真机移动端触控细节（Safari 地址栏高度、安全区实测）建议在实体 iOS/Android 设备或局域网预览中最终核验。
