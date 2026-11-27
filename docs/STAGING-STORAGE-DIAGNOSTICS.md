# Staging 账单与备份诊断

刷新 [Aurum staging](https://aurum-staging.cruisecao33.workers.dev)，用所有者身份进入「设置 → 工作区状态 → 检查连接」。结果分为 R2 私有存储、文件加密、备份加密和密钥隔离。仅需记录显示的固定故障代码。

| 故障代码 | 最少操作 |
| --- | --- |
| `r2_binding_missing`、`r2_binding_invalid` | 在 Cloudflare **Workers & Pages → aurum-staging → Bindings** 核对 `PRIVATE_FILES` 为 R2 绑定并指向已有的私有 `aurum-staging-files`。仅在不一致时修正这条绑定。 |
| `r2_head_failed`、`r2_put_failed`、`r2_get_failed`、`r2_delete_failed`、`r2_probe_missing`、`r2_probe_mismatch` | 核对同一绑定及桶的可用状态，重试一次。若持续，提供故障代码和测试时间。无需启用 R2 公共访问。 |
| `key_id_missing`、`key_id_invalid`、`key_id_binding_type_invalid`、`key_id_not_found` | 在 **aurum-staging → Settings → Variables and Secrets** 核对对应的 `FILE_KEY_ID` 或 `BACKUP_KEY_ID` 是有效的文本标识符，并且匹配保存的对应密钥环内的名称。 |
| `keyring_missing`、`keyring_binding_type_invalid`、`keyring_json_invalid`、`keyring_shape_invalid`、`keyring_entry_invalid` | 核对对应的 `FILE_KEYS` 或 `BACKUP_KEYS` 已配置在该 Worker 的 **Secret** 中。内容必须是 JSON 对象，字段名为密钥 ID，值为字符串。需要修正时，从自己的安全副本恢复原有密钥。 |
| `key_material_encoding_invalid`、`key_material_size_invalid` | 用本地安全副本检查密钥字符串是否为 Base64 或 Base64URL，解码后为 32 字节。只修正对应原密钥的复制或编码错误。 |
| `key_id_reused` | 文件和备份的当前 ID 必须不同。保留现有历史 ID 及其内容。需要修正时，可为现有备份密钥增加一个未使用的 ID 别名，再将 `BACKUP_KEY_ID` 指向它。 |
| `key_material_reused` | 文件和备份密钥环不能共享密钥材料。核对已有的独立文件与备份密钥安全副本。如果无法确定原密钥，只报告此代码，暂缓变更。 |
| `key_separation_not_tested` | 先处理文件加密或备份加密一栏的故障，再重试。 |
| `crypto_init_failed`、`crypto_key_import_failed`、`crypto_encrypt_failed`、`crypto_decrypt_failed`、`crypto_roundtrip_mismatch`、`r2_ciphertext_encrypt_failed`、`r2_ciphertext_decrypt_failed` | 保留现有密钥，提供故障代码和测试时间，以核对 Worker 运行时。 |

主动检查要求现有 Access 所有者身份和同源写入保护。文件与备份分别用当前密钥加密和解密固定的合成数据。主动 R2 探测再写入文件密钥加密后的合成密文，读回校验并解密，最后删除。文件密钥无效时，使用零字节对象独立核对 R2 可用性。诊断不读取私人原件或旧备份，不返回密钥、密钥 ID 或底层错误文本。

四项均通过后，先上传一份合成 PDF，并试做一份加密备份。探测验证当前密钥和存储通路，历史备份仍需原来的密钥和独立恢复验收。
