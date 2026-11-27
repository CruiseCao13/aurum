# Aurum design system

Status: V0.1.1 and V0.2 demo direction. Final identity and visual acceptance remain with the owner.

## Brand

Aurum evokes gold, long-term accumulation, order and control. Use a confident title-case wordmark treatment and composed layouts. The original diamond is retired. Meridian is the provisional app icon. It uses a die-struck A with a shallow reeded rim. Hallmark is a flat rectangular Au assay stamp. Bearing is a circular instrument dial with a rising asymmetric needle. Metallic depth is restricted to the original icon artwork. Avoid decorative maritime symbols, game or crypto motifs. [Brand studies](docs/BRAND.md)

## Appearance

| Theme | Background | Surface | Text | Accent |
| --- | --- | --- | --- | --- |
| Light | #F4F4F5 | #FFFFFF | #17181B | #2B52AD |
| Dark | #101113 | #1B1C20 | #F3F3F5 | #A8BFFF |
| Aurum | #101113 | #1B1C20 | #F4F3F1 | #D7BD88 |

System follows OS appearance. Aurum shares the graphite surfaces of Dark. Champagne gold highlights the main trend and selected controls. Gain/loss uses signed text with independent semantic color. Preferences apply to charts, controls, panels and dialogs. First paint reads the stored theme.

## Type and amount hierarchy

Use the platform system stack with PingFang SC available on iOS and Noto SC where present. Start from one bold net-worth figure with tabular numerals and a responsive large-amount variant. Currency codes are explicit. Display amounts at two decimals for individual original-currency balances and round summaries at the presentation layer. Show estimated base-currency equivalents below original values. Allow long translatable and user-authored labels to reflow.

## Layout and interaction

Use one main chart, paired with one primary figure and a small set of secondary financial totals. Group account rows by category and place softer surfaces behind groups, using separators inside lists only. Overview links into the matching asset category. Monthly cash savings and investment cash income have distinct labels. Local and sample chart points have explicit provenance. Data without a supported attribution uses an unavailable state.

Desktop uses a quiet sidebar. Mobile uses a fixed five-tab bar with a safe-area inset and matching content clearance. Keep Capture within thumb reach. Primary controls have at least 44 CSS px touch targets. Use large platform-native form controls and clear focus. Mobile native dialogs are styled as bottom sheets, desktop dialogs remain centered. Short opening motion honors reduced-motion preferences. Chart supports tap, drag, keyboard steps and a detailed view. Settings uses grouped label/value rows with real actions and explicit demo status.

## Quality gates

Review actual Safari-family and Chromium renders, 320 px layouts, iPhone-style viewports, tablet and desktop, English/Chinese, all appearances, large type and long values. Check parsing and recovery failures, offline entry, safe area and modal scrolling. Cold and interaction latency measurements must name the browser and test conditions. Device-level Safari and standalone PWA acceptance remains a separate check.

## Round 5 refinement

Keep the existing brand colors, layouts and page density. Secondary text, amount tracking, touch targets and interaction duration share CSS tokens. Keep quiet supplementary information legible and Chinese heading tracking natural. Confirmations show a textual pending state inside the dialog and avoid animation delays. Financial values remain stable until a commit is acknowledged. Private mode shows empty history and unavailable markets when the account has no verified evidence. Retain reduced-motion behavior, safe-area padding, native controls and focus cues.

[Typography](https://developer.apple.com/design/human-interface-guidelines/typography) · [Layout](https://developer.apple.com/design/human-interface-guidelines/layout) · [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) · [Motion](https://developer.apple.com/design/human-interface-guidelines/motion) · [Color](https://developer.apple.com/design/human-interface-guidelines/color) · [Charts](https://developer.apple.com/design/human-interface-guidelines/charts) · [Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback) · [Materials](https://developer.apple.com/design/human-interface-guidelines/materials)

## Round 6 incremental workspace

The private V2 stage reuses Meridian, the five-tab layout, the three established palettes and the compact, responsive account rows. Use native language-specific dates and grouped currency amounts, preserve one dominant net-worth number and show direct native-currency movements. Confirm writes in the same accessible sheet, show a waiting label and update account totals from a compact server read. Long activity lists load one cursor page at a time.

## Round 7 private finance views

Keep the five-tab shell, accepted themes, native dates and tabular amounts. Capture reveals import separately from manual entry. Listings reveal rows, audit context and originals on demand. A statement with unexplained differences shows an explicit review cue. The overview leaves a single net-worth figure and opens reports on request. Report print styling displays the report without private navigation or capture controls. Mobile uses the existing safe-area navigation and explicit waiting and failure states. [Apple typography](https://developer.apple.com/design/human-interface-guidelines/typography) · [Layout](https://developer.apple.com/design/human-interface-guidelines/layout) · [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)

## V0.6-alpha.1 界面微调

保留 Aurum 品牌、主题和五个导航入口。报表以原币展示并把对照值放在同一行，微型条形提供相对幅度，具体数字和负值含义有文字。展示已记录的投资凭证，并将原件入口放在展开明细内。表单和展开行的触控高度至少 44 CSS 像素，延续 iPhone 安全区域和 reduced-motion 处理。参考 [Apple 排版](https://developer.apple.com/design/human-interface-guidelines/typography)、[无障碍](https://developer.apple.com/design/human-interface-guidelines/accessibility) 与 [图表](https://developer.apple.com/design/human-interface-guidelines/charts)。

## V0.7-alpha.1 私有账本

净资产下增加可展开的六个月账本走势。数据不足、未解决归属或缺有效兑换来源的月份留下空段，不跨缺口画线，缺数据时提示原因。用途与余额的辅助标签采用系统文本层级，无单独颜色编码要求。导入页区分流水、工资、财富报告和图片证据。备份准备、暂停续接及文件就绪给出即时、具体的状态文字。 [Apple 图表](https://developer.apple.com/design/human-interface-guidelines/charts) · [反馈](https://developer.apple.com/design/human-interface-guidelines/feedback)

## V0.8-alpha.1 产品工作区

沿用 Meridian、小眼睛、浅色/深色/Aurum 和五栏导航。总览先呈现净资产，继而显示走势、月度现金流、资产类别和账户。空页引导建立首个账户并提供可操作的替代入口。资产分组与设置使用行列表，独立开户及手动入账使用底部弹窗。银行文件选择、预览、匹配和确认分为可读步骤。投资资料和银行余额按同币种及日期列示；沿用减少动画和键盘可达性。


## V0.8 录入与历史走势

私人录入页使用可见的系统文件控件。文件选择、读取、解析、加密保存和入账各有独立反馈。总览日期区间可点击，历史轴支持触摸拖动和按键逐日查看。金额采用等宽数字。仅有一个有效时点时绘制数据点，资料缺失的日期留空。私人模式页眉沿用品牌与隐私按钮，演示模式保留明确标识。

[Apple Charts](https://developer.apple.com/design/human-interface-guidelines/charts) · [Apple Gestures](https://developer.apple.com/design/human-interface-guidelines/gestures) · [iPhone Stocks](https://support.apple.com/en-ie/guide/iphone/iph1ac0b1bc/ios)

## V0.8 正式使用前准备

账单行以本地化日期、原始摘要和右对齐金额展示，长摘要在移动屏幕换行。走势图右侧用原币金额刻度，明确显示净资产变化的起算日期。正期初且数据连续时展示百分比，零或负期初及资料中断时仅展示金额变化。恢复流程在设置页使用原生文件控件，清空操作另开确认框。

## 长期数据管理

备份、备份历史、试恢复和重置长期可见。无选中文件时禁用恢复确认并提示入口。iPhone 使用原生文件控件和系统共享面板保存 ZIP。危险操作用独立确认框，说明对当前账本的影响。调取现有备份、创建安全备份、完成验证和实际覆盖各有对应状态。市场报价在自选和持仓详情中标明提供商、时间和延迟。

### 自动完成操作

选择加密 ZIP 或预览历史备份时立即校验并显示日期、账户及记录数量。恢复与重置各自在风险确认框中显示身份、保护性备份及核验进度，完成后把结果放回原操作区域。选择账单后自动识别，确认一次即可加密保存并正式入账。只有需要判断来源账户、处置异常或进行危险操作时，请用户明确选择。
