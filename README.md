# AI 中台

内容团队的任务调度 + 数据决策中台。纯前端单页应用，数据后端为 Supabase，素材存储走腾讯云 COS。

## 技术栈

- 前端：原生 HTML / CSS / JS（无构建步骤）
- 图表：Chart.js 4.4
- 后端：Supabase（PostgREST + Auth）
- 对象存储：腾讯云 COS（js-sdk-v5）
- 外部接入：云管家（消耗 / 成交回流）

## 启动

不需要构建，直接用浏览器开 `index.html` 即可。推荐起个本地静态服务（避免 file:// 协议下的接口限制）：

```powershell
cd "D:\软件\claude code\ai中台-app"
python -m http.server 8000
# 浏览器打开 http://localhost:8000
```

## 目录

```
index.html          HTML 骨架 + 各 Tab/Modal 占位（765 行）
assets/
  app.css           全部样式（1171 行）
  app.js            全部逻辑，分 33 个 section（3978 行）
  logo.png / favicon.png
CHANGELOG.md        版本变更记录
```

`assets/app.js` 顶部有完整 section 目录（§0 ~ §32），用 `grep '// §'` 可定位。

腾讯云 COS 的 SecretId / SecretKey 不写入仓库。上传附件前，在浏览器控制台设置：

```js
localStorage.setItem('cos-secret-id', '<SecretId>');
localStorage.setItem('cos-secret-key', '<SecretKey>');
```

或在页面加载前注入 `window.__COS_CONFIG__ = { secretId, secretKey }`。

## 功能模块（按 section 分组）

| 分组 | section | 作用 |
|---|---|---|
| 基础层 | §0–§3 | 配置 / 全局状态 / Supabase + COS 网络层 / 工具函数 |
| 数据 | §4 | 初始数据加载、整体渲染 |
| 权限 | §5, §18, §19, §20 | 团队过滤 / 登录 / 团队管理 / 人员管理 |
| 任务 | §10, §11, §12, §13 | 任务看板 / 详情弹窗 / 新建 / CSV 批量导入 |
| 数据回流 | §14, §15 | 任务报表导出 / 云管家消耗与成交同步 |
| 产品账号 | §7, §16 | 产品账户卡片 / 积分增减 |
| 信息 | §6, §8, §9, §17, §26 | 顶部统计 / 动态流 / 通知中心 / 操作记录 / 日志查看 |
| 分析 | §21, §22, §23, §24, §25 | Chart.js 图表 / 健康度阈值 / 工作量评分 / 能力画像 / AI 洞察 |
| 体验 | §27–§31 | Tab 切换 / 主题 / 数字动画 / 键盘事件 / 仪表盘网格 |
| 入口 | §32 | 启动入口 |

## 关键数据结构

**Task 字段**：`id, name, product, material_type, difficulty, status, due_date, created_at, stat_cost, pay_amount, stat_date_map, assignee_id, assignee{id,display_name,color}, credit_cost, task_url, orderer, quantity, task_kind, ai_prompt, problems_and_issues`

**ROI 计算**：`pay_amount / stat_cost`（仅当 `stat_cost != null && stat_cost > 0`）

**Tabs**（`switchTab` 第二参数为索引）：
- 总览(0) · 看板(1) · 积分(2) · 评分/能力(3) · 操作日志(4)

**导航**：桌面 `#seg button`、移动端 `#mobile-bottomnav`

## 版本

当前基线：`v0.1.0-m1baseline`（M1 阶段不做开发，工具用熟为主）。

迭代节奏对照 3-6 月新品操盘路线图，详见 `CHANGELOG.md`。
