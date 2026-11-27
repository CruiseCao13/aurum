# V0.4-alpha.1 隔离验收

本分支从 PR #5 的 `f7c357ff9950def51160015d569669e5c26aee62` 建立。当前生产 Worker、GitHub 部署分支、Access 规则和域名保持原有配置。本轮远程步骤待所有者批准。用合成数据先完成以下演练。

## 最少控制台操作

1. 在 Cloudflare 新建独立测试 D1 和私有 R2 bucket。确认当前账户套餐、预算、R2 的计费开通条件和可用配额。关闭 R2 公共开发 URL 及自定义公共域名。为测试 Worker 选择独立 HTTPS 主机名，使用已获批的域名，保持 `workers.dev` 和版本预览禁用。
2. 在 Zero Trust 给测试主机名建立自托管 Access 应用，仅授权所有者。保留现有 All traffic 保护。记录团队 JWT 签发方、该应用的 Audience 和通过可信流程核实的所有者 `sub`。使用独立测试账户核实拒绝。Worker 会另外验证签名、签发方、Audience、时间和所有者 `sub`。
3. 将 `wrangler.incremental.example.toml` 复制到已忽略的 `.wrangler.private.toml`，填写本轮测试资源绑定和 `APP_ORIGIN`，使用与 Access 一致的主机名。通过控制台配置 `ACCESS_ISSUER`、`ACCESS_AUDIENCE`、`ACCESS_OWNER_SUB`、`BACKUP_KEY_ID`、`BACKUP_KEYS`。如同时验证兼容文件模式，设置独立的 `FILE_KEY_ID` 和 `FILE_KEYS`。每个 keyring 使用独立随机 AES-256 密钥，备份 keyring 在 Cloudflare 外留一份加密独立副本。秘密不经聊天传递。
4. 审阅 `wrangler deploy --config .wrangler.private.toml --dry-run` 的绑定，再仅针对隔离数据库执行 `wrangler d1 migrations apply LEDGER --remote --config .wrangler.private.toml`。获得授权后部署测试 Worker。勾选验收表后才启用 `SCHEDULED_BACKUPS=segmented` 及每分钟 Cron。可独立选择继续保留 V1 演示兼容构建。现有 V1 数据库会拒绝 V2 启用，先执行独立迁移验收。
5. 先在合成数据环境测量读写 CPU 和配额，再安排更大规模的远程验证。单笔交易会写多行。10 万笔整批基准不能按 10 万次单行写入来估算。Free 的远程工作负载须分日或缩减，任何超额方案先单独批准。

## 必须通过的检查

- Access 对未登录、错误 Audience、错误主体和过期会话均拒绝。独立验证测试主机、资源域名、备用 Worker 网址和 R2 公共面。真实 Access JWT 验收记录只留测试结果。
- 入账确认显示余额和日期区间对账，重复请求不重复入账，另一端修改后应返回冲突。分别模拟断网、超时和回滚。关闭浏览器后重新打开，可以从分页接口恢复最近操作。
- 检查每天的备份清单尾段存在，测量活动 Cron 运行时和对象用量。修改密钥时保留历史解密密钥，跨新旧密钥恢复完整合成备份。完整恢复到空的隔离库后核对计数、余额、月统计及对账。禁止在尚未完整验证的恢复库使用财务功能。
- 在 iPhone Safari 普通标签与添加到主屏幕两种方式登录。验证 Light、Dark 和 Aurum、中文和英文、动态字号、底部安全区、旋转、网络切换、前后台切换、收支/转账/冲销和旧会话返回。实测响应时间时记录设备、系统、网络及是否命中主库。首次安装和旧演示 PWA 同源迁移需要分别实测。
- 大文件和含外部链接的 PDF 先用合成样本确认只解析文本和拒绝超限，预览后再决定是否入账。实际财务文件等待隔离验证、保留策略、明确脱敏规范及所有者授权。V2 尚无凭证导入，V1 保留现有合成预览及备份，分别验收。
- 已批准后才在 Moomoo 官方页面注册客户端，固定 `https://<测试主机>/api/v2/markets/moomoo/callback`，设置专用 `MARKET_KEY_ID` 和 `MARKET_KEYS`、客户端 ID 和 `MOOMOO_CONNECTION=enabled`。确认实际授权响应只有 `quote:read`，验证本人账户资格、市场和最终费用。其他权限一律拒绝。授权、刷新至过期及断开均验证，测试报价不得入账。

[Workers 定价](https://developers.cloudflare.com/workers/platform/pricing/) · [D1 配额](https://developers.cloudflare.com/d1/platform/limits/) · [R2 定价](https://developers.cloudflare.com/r2/pricing/) · [Access JWT](https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/)

按本地 10 万笔样本的 785 个分段估算，一分钟处理一段约需 13 小时。保留 14 个约 29 MB 的完整版本约用 0.41 GB。以上只用于规划，需在远程核实分段 CPU 时间、R2 对象请求和费用。每天档案若超过 1,440 段，应先调整为增量代际备份或延长排程。Free 配额按实际计费行和请求验收，不把本地模拟视为额度验证。
