# 分发给朋友快速指南（未签名版）

本指南针对**当前未签名、未公证**的 `DeepSeek Harness-*.dmg`（arm64，Apple Silicon）。
macOS Gatekeeper 会拦截未签名应用，朋友首次打开需要手动放行一次，之后即可正常使用。

## 你要做的事

1. 把 `apps/macos/dist/DeepSeek Harness-0.1.0-rc.5-arm64.dmg` 发给朋友
   （微信/QQ/网盘/邮件均可）。
2. 把下面的「给朋友的话术」一并发过去。

## 给朋友的话术（可直接复制）

```
【安装 DeepSeek Harness（macOS AI 助手）】

1. 双击 DeepSeek Harness-0.1.0-rc.5-arm64.dmg，把 DeepSeek Harness.app
   拖进「应用程序」文件夹。
2. 首次打开时如果提示「无法验证开发者」或「已损坏」：
   方式一（推荐）：在「应用程序」里【右键】DeepSeek Harness → 选「打开」
   → 弹出确认框再点一次「打开」。以后就能正常双击了。
   方式二：打开「终端」执行下面这行，然后正常双击：
     xattr -dr com.apple.quarantine "/Applications/DeepSeek Harness.app"
3. 打开后，按界面提示填入你的 DeepSeek API Key
   （到 platform.deepseek.com 创建，形如 sk-xxxx）。
   Key 只保存在你自己电脑上，不会上传到任何地方。
4. 之后每次直接双击 DeepSeek Harness 即可使用。
```

## 为什么会弹「无法验证开发者」

应用未用 Apple 开发者证书签名，也没有经过 Apple 公证。这是 macOS 的
安全保护机制（Gatekeeper），不是应用有问题。上述操作是 macOS 官方的
放行方式，只对这一个应用生效一次。

## 常见问题

- **打开后白屏 / 打不开**：确认是 Apple Silicon（M1/M2/M3/M4）机器；
  Intel Mac 需要另打 x64 包。
- **API Key 在哪里填**：首次启动的引导对话框，或主界面设置 → Models
  里的 DeepSeek 行。
- **换电脑/重装**：重复上面的放行步骤即可；会话数据存在各自电脑的
  `~/Library/Application Support/@deepseek-ai/dsh-macos/` 下。
- **想消除所有警告**：需要 Apple 开发者账号（$99/年）签名 + 公证，
  见 README.md「Packaging a release」章节。

## 安全提醒

- 只把 dmg 发给信任的人；请勿在公共渠道传播未签名构建。
- 你的朋友填写的 API Key 仅存于其本机，分享者无法获取。
