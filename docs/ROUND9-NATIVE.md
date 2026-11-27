# iOS / Android 可行性

| 路线 | 可复用面 | 当前限制 |
| --- | --- | --- |
| PWA | 保留 React、Worker 认证和现有导入、财报、备份；Safari 直接使用 | iOS 本地 OCR、文件下载、会话恢复、安全区域和主屏幕还需真机测试 |
| Capacitor | 大部分 React、样式、财务模型；可试验本机文件选择与 Vision 桥接 | iOS 云端仍需 Xcode/macOS。WKWebView 自定义 origin 与当前同源校验及 Access 浏览器会话不同，须先设计受审查的原生登录，不放宽 Web 边界。Android 另需 Android SDK 和打包测试 |
| SwiftUI | 可复用服务端 API、账本规则、凭证和迁移；原生文件、VoiceOver、Vision | iOS UI、状态和交互测试单独维护；Android 仍需独立客户端。同源令牌和设备访问另做审查。 |

先使用现有 PWA 做真实手机验收。确实遇到文件、离线或 OCR 桥接限制时，可在单独 GitHub Actions 构建分支用 macOS hosted runner 验证 Capacitor iOS 模拟器构建，Android 使用 Linux runner。未经批准不启动 Actions 计费任务，不存签名材料。安装到设备并进行 TestFlight/App Store 分发需要 Apple 团队的签名及账号验证。Apple Developer Program 官方标准会员费用为 USD 99/年（或当地价格），GitHub 私有仓库 macOS 运行时间按账号计划计入额度。所有者可只在 iPhone 完成账号审批和 TestFlight 安装，开发构建在云端维护。

本轮完成架构评估，尚未运行原生打包或签名。

来源 [Capacitor iOS](https://capacitorjs.com/docs/ios) · [Apple Developer Program](https://developer.apple.com/programs/) · [TestFlight](https://developer.apple.com/testflight/) · [GitHub Actions 计费](https://docs.github.com/en/billing/concepts/product-billing/github-actions)。
