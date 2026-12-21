# dsh-piccc — 皮可 AI（picccai.cn）全模态 DSH 插件

把皮可 AI 的图像、商品图、基础图像工具以及视频/音频能力原生集成进 DeepSeek Harness（DSH）：

- **左侧导航栏 & 独立工作台**：创作工坊、作品库（云端/本地）、任务队列、默认模型与参数配置。
- **浏览器一键自动授权**：仅支持皮可国内站 `https://picccai.cn`，登录后自动完成授权，无需二次点击。
- **DSH 对话深度集成**：9 个原生 Agent 工具、富媒体预览卡片、画笔涂抹局部重绘、实时 SSE 进度条。
- **5 大基础图像工具**：智能抠图、高清放大、智能消除、图层拆解（导出 PSD/ZIP）、可编辑 SVG。
- **皮可商品图融合技能**：`piccc-product-image` 融合产品精修、规范白底图、主图、详情页与灵活套图，支持一键导出 790px 详情长图。

## 开发与构建

```bash
npm install
npm run typecheck
npm test
npm run build
npm pack
```

## 安装到本地 DSH Profile

```powershell
# 安装到独立测试 profile（不改你日常桌面环境）
powershell -ExecutionPolicy Bypass -File scripts/install-local.ps1 -Profile piccc-test
```
