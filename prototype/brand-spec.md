# 天下观 · 品牌规范（提取自 src/styles/chinese-theme.css）

一句话体系：墨色为底、宣纸为字、朱砂点睛、金线勾勒——情报密度藏在文人画的克制骨架里。

## 令牌（OKLch，括注源 hex）

| 令牌 | 值 | 源值 | 角色 |
|---|---|---|---|
| --bg | oklch(0.145 0.012 45) | #0d0a0a | 墨色底色 |
| --surface | oklch(0.215 0.032 35) | #1e1515 | 朱砂面板色 |
| --fg | oklch(0.955 0.015 90) | #f7efe6 | 宣纸白正文 |
| --muted | oklch(0.62 0.06 65) | #a08060 | 赭石暗辅助字 |
| --border | oklch(0.29 0.05 35) | #3a2828 | 藏红暗边（结构线） |
| --accent | oklch(0.55 0.215 30) | #d42c20 | 朱红强调（唯一强调色） |

辅助：金 oklch(0.72 0.13 88)（#c9a227，勾勒线/印章）；亮边 oklch(0.55 0.17 35)（#c44536）。

## 语义色阶（源自 theme）

- critical 中国红 #c41e3a · high 柿红 #e65c00 · elevated 金黄 #d4a017
- normal 竹绿 #2e8b57 · low 靛青 #1e4d6b · info 灰蓝 #4a708b

## 字体

- 标题：'Ma Shan Zheng', '马善政毛笔楷体', 'Noto Serif SC', serif
- 正文：'Noto Serif SC', '思源宋体', 'PingFang SC', 'Microsoft YaHei', sans-serif
- 数字：Noto Serif SC 等宽数字（tabular-nums）

## 姿态规则（观察）

1. 面板为朱砂色 `--surface`，边界用藏红暗边 `--border-subtle`，绝不用纯黑描边。
2. 强调只在「实时 / 冲突 / 印章」三处见朱红，金色仅用于细线与标题修饰，占比 <5%。
3. 地图底 #0a0808（深墨），陆块 #1a1212，边界朱红 30% 透明——山河图气质。
4. 层级靠字重与赭石色阶（6 级棕系），不靠投影堆叠；投影仅 rgba(0,0,0,.6) 一层。
5. 状态色严格走语义色阶：critical/high/elevated/normal/low，不自造绿红。
