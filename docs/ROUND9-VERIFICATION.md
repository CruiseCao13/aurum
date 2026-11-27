# V0.7-alpha.1 验收记录

基线 [PR #8](https://github.com/CruiseCao13/aurum/pull/8) `2fb300a`。所有可执行测试在本地使用合成文件与测试身份，真实 Cloudflare、券商和 iPhone 未参与本次验证。

## 实际结果

| 执行 | 结果 |
| --- | --- |
| `npm test` | 47 项通过，包括部分退款抵减原分类，超额退款继续待审，压缩元数据往返和发布门禁 |
| `npm run lint`、`npm run build:incremental` | 通过，无源映射、私人入口、Workers PDF bundle |
| `npm run test:e2e` | 45 项通过，Chromium 桌面/移动尺寸及 Linux WebKit 移动尺寸 |
| `npm run deploy:staging -- --dry-run` | Wrangler 4.168.0 本地预检通过，目标 `aurum-staging`，两个现有绑定符合模板 |
| `npm run test:cloud` | 本地 Workerd 的 Chromium 及 WebKit 路径通过。验证全新迁移、从 0005 升级、可重复应用、故意失败的本地迁移回滚、Auth/别名拒绝、约 3.6 MB 的 CSV、压缩元数据、跨账户换汇、原件和独立恢复 |
| 私有工作区浏览器 | 390px Linux WebKit 27.2。合成 POSB/Tiger、重复文件跳过、图片与观察关联、月/年比较、模拟网络断开后恢复同一备份、下载 8 个密文段并离线 SQLite 恢复。一次本地打开 315.3 ms，银行确认到页面更新 120.4 ms |
| Tesseract 5.5.0 本地试验 | 一份合成 PNG 的 6 个标记字段和文件哈希均与预期相符。Linux WebKit 27.2 的 `TextDetector` 未提供。本地 CLI 结果不能代表 iOS 浏览器内识别质量。Tesseract.js 本地 WASM 可作为后续候选，先运行 iPhone 字符集、隔离和耗电验收 |

截图 [手机首页趋势](round9/screenshots/07-private-wealth.png) · [手机加密下载](round9/screenshots/06-phone-backup.png) · [银行解析](round9/screenshots/01-pdf-review.png) · [桌面财报](round9/screenshots/04-desktop-report.png)。

## 十万笔回归

复用已有合成账本跑一次。Linux x86_64、Node 24.22.3、本地 Workerd，测试与浏览器回归部分并行。100,000 笔在 782 批写入，初始化约 136 秒。请求财报 **11 ms**，新增文件上传及确认 **178 ms**，对账 8 天 p95 **41 ms**（10 次），加密归档 **785 段、29,350,047 字节、22.6 秒**，隔离 Workerd 恢复 **78.6 秒**。完整 SQLite 独立恢复也通过。初始化和高分位受并行任务影响，不可作为云端 CPU 或真实长期文件分布估计。

## 需要远端和真实资料才能验收的事项

- iPhone 上的 Access、真实所有者/非所有者隔离、页面安装、下载及登出，Workers Free 的运行时限制，以及 D1/R2 计费。只核对已配置的两个隔离绑定和八个设置，不读取密钥。
- 机构 PDF 的真实版式、加密 PDF、独立服务器重解析、手机 OCR。原件可接收 4 MiB，压缩证据仍受 4 MiB 解压、1,750,000 字节存储、每份 250 行及 PDF 24 页等限制。
- Tiger/Moomoo 真实只读授权、证券分录和完整基准币种归因。发布版原币图表缺少已记录余额或可信 FX 时留空。
- 实际密钥下恢复、正式数据的长期保留、增量备份链。当前只开启用户发起的完整分段导出能力，隔离远端尚未启用新增定时任务。

[手机部署和权限步骤](ROUND9-STAGING.md) · [合成资料与对照值](round9/SMOKE.md) · [安全审查](../SECURITY.md) · [原生路线](ROUND9-NATIVE.md)
