# V0.6-alpha.1 隔离部署与手机验收

V0.6-alpha.1 以 PR #7 的 `201b9a21b65f18a54c9fa0400235748f557fb31f` 为基线。PR 分支用于审查。部署脚本在批准启用前会退出。本轮的 Wrangler 验证只打包本地静态资源和 Worker。

## 待所有者批准后，用 iPhone Safari 操作

1. 在 GitHub 网页打开已批准的提交，从该提交建立或更新 `codex/aurum-v0-6-staging`。现有生产分支继续使用 `codex/aurum-v0-2-4`。
2. 在 Cloudflare 控制台打开 **Workers & Pages → aurum-staging → Settings → Builds**。选择现有私有仓库与 `codex/aurum-v0-6-staging`。在这个 Worker 的 Builds 配置里将其设为部署分支，关闭其他分支的预览构建。根目录选仓库根目录，构建命令填 `npm run build:incremental`，部署命令填 `npm run deploy:staging`。
3. 从现有 D1 **aurum-staging** 详情复制数据库 UUID 到 Builds 变量 `AURUM_STAGING_D1_ID`。这是资源标识符。经批准开启时，将 Builds 变量 `AURUM_ENABLE_STAGING_DEPLOY` 设为 `1`。利用 Builds 的重试或重新部署执行批准的提交。脚本先应用 D1 迁移，再上传 Worker 和静态资源。请在日志中确认目标 Worker 和两个绑定都带有 `staging`。
4. 在 **aurum-staging → Settings → Variables and Secrets / Bindings** 复核当前配置。D1 为 `LEDGER → aurum-staging`，R2 为 `PRIVATE_FILES → aurum-staging-files`，R2 保持私有。已有 `APP_ORIGIN`、`ACCESS_ISSUER`、`ACCESS_AUDIENCE`、`ACCESS_OWNER_SUB` 由 Wrangler 的 `keep_vars` 保留。该模板保留用户指定的 staging workers.dev 主网址，单独的预览网址关闭。Access 策略通过原控制台管理。
5. 用 Safari 无痕窗口打开 [测试站点](https://aurum-staging.cruisecao33.workers.dev)，先观察 Access 登录；用所有者身份打开获得授权的工作区。确认空库首页。随后用第二个已授权浏览器窗口验证刷新一致性、切换网络期间的请求提示及恢复。按现有设置页面切换语言和主题；测试较大文字、输入键盘与加入主屏幕。密钥暂缓期间，原件上传和备份应安全拒绝。
6. 等后续单独批准配置两套加密密钥，再用合成结单测试导入、异常确认、凭证打开、整份加密备份及独立恢复。独立恢复涵盖账户、原件与历史财报。完成实际 Access、R2 隔离、恢复和费用验收后，才考虑用经过批准的真实文件。

Workers Builds 官方 Free 额度为每月 3,000 分钟。部署前先核对该账户实际计划和用量。Cloudflare 台账复核包括 Workers 每次执行 CPU 和子请求，D1 行读取/写入与数据库容量，R2 的容量、操作、每代完整备份大小。具体额度和计费以账户控制台、地区和套餐为准。本轮未以实际远端资源得出成本结论。向前迁移 0005 只新增报表表及序列边界。应用回滚可选控制台之前的 staging 版本，数据库应保留新增的表及后来写入的事件。部署失败时先看错误阶段，迁移可按原构建流程重新执行。

参考 [Cloudflare Workers Builds 配置](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)、[D1 迁移](https://developers.cloudflare.com/d1/reference/migrations/)、[D1 计费](https://developers.cloudflare.com/d1/platform/pricing/)、[Workers Builds 额度](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/) 和 [R2 计费](https://developers.cloudflare.com/r2/pricing/)。
