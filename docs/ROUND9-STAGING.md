# V0.7-alpha.1 隔离环境 · iPhone 操作

本轮向 GitHub 提交代码和专用分支。下列步骤由所有者在 iPhone Safari 上批准并执行。现有生产 Worker `aurum` 和生产分支无需改动。已有八项运行时设置与两套密钥保留。无需查看或复制密钥。

## 唯一配置点

1. 在 Cloudflare 打开 **Workers & Pages → aurum-staging → Settings → Builds → Connect Git repository**。如已连接，只编辑该 Worker 的 Builds 设置。选择私有仓库 **CruiseCao13/aurum**。授权界面可选择仓库时，仅勾选此仓库。把此 Worker 的部署分支设为 **`codex/aurum-v0-7-staging`**，关闭非部署分支的预览构建。
2. 根目录留空或填 `/`，构建命令填 **`npm run build:incremental`**，部署命令填 **`npm run deploy:staging`**。Build 环境使用 Node.js **24**（需要时将 **`NODE_VERSION=24`** 加到 Builds 变量），批准首次发布时设置 **`AURUM_ENABLE_STAGING_DEPLOY=1`**。只在 Builds 配置中添加这两个非密钥变量。D1 UUID、`LEDGER` 和 `PRIVATE_FILES` 已固定在模板，别名和两个现有资源保持不变。Cloudflare 自动提供的 Workers CI 环境和分支标识是第二道发布门槛。
3. 在同一页面触发或重试构建。日志顺序为私人构建、Wrangler dry run、D1 迁移、Worker 上传。预期目标为 `aurum-staging` 和 D1 `b214e574-00b5-4d9c-8be8-2c6eb17f75e7`。如果迁移已成功而上传中断，用同一提交重试，迁移记录会跳过已应用的文件。若部署分支指错、构建产物错误、环境变量被误设为其他数据库，脚本提前退出。
4. Safari 私密窗口打开 [测试站点](https://aurum-staging.cruisecao33.workers.dev)，先看到 Access，再以所有者登录。登出后刷新主页与 `/manifest.webmanifest`，两者均不能给出资源正文。继续使用账户级 All traffic 的现有 Access 配置。Wrangler 模板保持该 workers.dev 主入口，关闭独立预览网址。R2 保持私有。

## Token 与免费计划

部署应用的 Cloudflare 账号限定在 staging 所在账号。Wrangler 上传需要 Workers Scripts 编辑权限，直接应用远端迁移还需该账号的 D1 编辑权限。使用 Cloudflare 的账户读取权限完成 CLI 账号查找。Cloudflare Builds 控制台生成的通用 Token 可能同时包含 KV 和 R2 编辑权限。本脚本不直接管理 KV 或 R2，仅引用现有私有桶。CLI 权限及绑定验证依该账号角色和 Tokens 界面为准。可复用符合此范围的 Builds Token，避免为脚本复制 Token 或把 Token 存成 GitHub 明文变量。Workers 绑定需要 Worker 编辑权限，原件访问由运行时绑定完成。

Workers Free 公布每请求 10 ms CPU 和 50 个子请求。D1 Free 公布每天 500 万行读和 10 万行写。Workers Builds Free 为每月 3,000 分钟。R2 Standard 免费量按账户每月 10 GB-month、100 万 Class A、1,000 万 Class B；同账户已有用量计入该额度。迁移、短小合成导入与手机功能冒烟适合作为免费计划的首验范围。大文件与深历史需要查看实际指标和 1102 等限额错误。现有 Workers Free 的 10 ms CPU 不能由本地 wall clock 推定。控制台看不到条件或接近额度时先停止扩大测试。

来源 [Builds 配置及 Token](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) · [Workers 权限](https://developers.cloudflare.com/workers/authorization/workers/) · [Cloudflare API 权限表](https://developers.cloudflare.com/fundamentals/api/reference/permissions/) · [Workers 限额](https://developers.cloudflare.com/workers/platform/limits/) · [Builds 限额](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/) · [D1 计费](https://developers.cloudflare.com/d1/platform/pricing/) · [R2 计费](https://developers.cloudflare.com/r2/pricing/)。

## 手机验收顺序

先下载 [合成资料 ZIP](round9/aurum-synthetic-smoke.zip)，并打开[验收说明](round9/SMOKE.md)。登录后确认空账本，再测试下载、重复文件、断网重试、上传后确认、查看财报和保存加密 ZIP。把原件与备份保留在私密测试边界。领取真实资料前还需验证正式账号与绑定的安全边界、独立目标恢复以及实际券商版式。当前服务器保留原有数据路径，**应用回滚若跨越新增的 4 MiB 文件和压缩元数据边界，必须使用可读取 V0.7 格式的兼容版本**。支持此前旧格式读取，V0.6 的二进制无法安全读取新写入的压缩记录。
