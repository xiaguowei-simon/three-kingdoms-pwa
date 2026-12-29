# DESIGN.md — 三国杀·群雄逐鹿（Three Kingdoms Card Battle PWA）

## 1. 美学方向：墨漆宣纸桌游工坊（Ink & Lacquer Tactile Tabletop）

融合 **Paper & Ink Editorial（温润宣纸人文编辑风）** 与 **Quiet Obsidian（静谧曜石漆木暗室）**，打造具备真实古木战盘、宣纸牌面、古铜发丝线与朱砂印章质感的三国桌面卡牌体验。

### 反 AI 模板红线
- **严禁深蓝 + 霓虹光斑**：底色严格保持暖炭墨漆（`#13110F` / `#1B1714` / `#241F1A`），零蓝偏、零四角发光球。
- **严禁卡片套卡片**：用间距、0.5px 古铜发丝线与色阶差建立层级，拒绝边框套边框。
- **毛玻璃仅限功能浮层**：仅顶部状态浮栏、底部操作胶囊、抽屉 Sheet 与 Modal 使用 `backdrop-filter: blur(18px)`；游戏牌与信息区绝不使用毛玻璃。
- **严禁 Emoji 当 UI 图标**：全部操作与装饰图标由 `lucide-react` 与原创三国 SVG 纹章统一承担。
- **移动端原生工艺**：`viewport-fit=cover` + `safe-area-inset-*`、`100dvh`、`@media (hover: hover) and (pointer: fine)` 隔离悬停、`:active` 即时按压 `scale(0.97)` 与 `cubic-bezier(0.23, 1, 0.32, 1)` 物理曲线。

## 2. 色彩系统（Tokens）

| 用途 | Token | 色值 | 说明 |
| --- | --- | --- | --- |
| 主画布（墨漆） | `--bg-canvas` | `#13110F` | 主界面与桌面底色 |
| 一级漆面 | `--bg-surface` | `#1C1815` | 面板、导航与座位底座 |
| 二级浮层 | `--bg-elevated` | `#26201B` | 浮层、弹窗与操作区 |
| 宣纸卡面 | `--card-paper` | `#F1E9D8` | 手牌与图鉴纸感底色 |
| 墨字主文 | `--text-primary` | `#F2ECE1` | 暗面高对比暖白字 |
| 次级文稿 | `--text-secondary` | `#AFA493` | 说明与辅助信息 |
| 古铜金（主强调） | `--accent-bronze` | `#C89D54` | 边框高光、当前回合与主操作 |
| 朱砂红（攻伐/危急） | `--accent-cinnabar` | `#B93B32` | 杀、伤害、濒死与重要印章 |
| 发丝线 | `--hairline` | `rgba(200, 157, 84, 0.18)` | 0.5px/1px 精细分隔 |

### 势力矿物色
- **魏**：靛青 `#2D4F7C` / 亮调 `#6C98CC`
- **蜀**：松烟绿 `#2A5B44` / 亮调 `#5CA37E`
- **吴**：朱漆红 `#9C352C` / 亮调 `#D46056`
- **群**：赭金紫 `#6E5649` / 亮调 `#B5946B`

### 身份印章色（仅对玩家本人与已公开角色可见）
- **主公**：赤金 `#D1A03E`
- **忠臣**：藏青 `#4277AC`
- **反贼**：赤朱 `#C43E35`
- **内奸**：紫檀 `#8A5699`
- **未明身份**：墨灰印 `#4E463F`（绝不泄露真实阵营）

## 3. 排版与字号阶梯
- **标题/武将名/卡牌名**：系统衬线体 `"Noto Serif SC", "Songti SC", "STSong", "SimSun", Georgia, serif`（全离线可用，不依赖外链 CDN）。
- **正文与 HUD**：`"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif`。
- **数字对齐**：所有体力、手牌数、距离、胜率、回合数强制 `font-variant-numeric: tabular-nums`。

## 4. 首屏 Signature Element
首页中央为原创水墨山河与古铜八卦沙盘主视觉，配以四大势力图腾与醒目的「点将出征」朱砂古铜印章主按钮，下半屏集中高频操作入口，单手拇指自然可达。

## 5. 圆角与物理交互
- 外容器圆角 `20px`，内控件圆角 `12px`（同心关系），手牌圆角 `10px`。
- 触控热区 ≥ `44×44px`，手牌横向顺滑滚动并支持点击抬升、再点确认或拖动出牌。
