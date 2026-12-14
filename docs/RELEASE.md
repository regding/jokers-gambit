# 发布检查单 · v1.2.0

## 运行要求

- 推荐 Docker Desktop / Docker Engine + Compose：
  `docker compose up -d --build` → http://localhost:4173
- 或 Node.js 18+：`npm start` → http://localhost:4173
- Windows 可双击 `play.bat`；macOS / Linux 可运行 `sh play.sh`。
- 手机联机时设置 `PUBLIC_URL=http://<本机IP>:4173`，让邀请链接使用宿主机地址。
- 固定种子：`http://localhost:4173/?seed=SHOWCASE`
- 局域网：同一 Wi-Fi 设备（手机 / 电脑）打开终端打印的
  `http://<本机IP>:4173`；房主创建房间，朋友用房间码或 `?room=ABCDEF`
  邀请链接加入。双人玩法仅保留局域网联机。

## 静音测试模式

自动化验收或直播测试时使用：

```
http://localhost:4173/?silent=1
```

- 会在任何点击前强制关闭音效。
- `Sound.ensure()` 直接返回 null，不会创建 `AudioContext`。
- 顶栏音效按钮锁定为 🔇，标题显示“测试模式：静音”。
- 正常游玩（不带参数）仍保留音效与开关。
- `?mute=1` 是等价别名。

## 本地数据

| Key | 内容 |
| --- | --- |
| `jokers-gambit-run` | 自动存档（版本 2，含 `coop` 与双人玩家数据；兼容版本 1） |
| `jokers-gambit-best` | 单人最高纪录 |
| `jokers-gambit-sort` | 点数 / 花色排序偏好 |
| `jokers-gambit-faces` | 牌面主题与自定义牌面 |
| `jokers-gambit-sound` | 音效开关 |
| `jokers-gambit-names` | 上次使用的玩家名字 |
| `sessionStorage: jokers-gambit-lan-session` | 联机房间码 / 令牌，仅当前标签页 |

- 单人每次 render 后自动保存进行中的 `select` / `playing` / `shop` 状态；
  联机状态由房间服务器持有，不写浏览器本地存档。旧本地双人存档会被忽略。
- 出牌与弃牌在引擎结算后立即写盘，即使在计分动画中刷新也不会丢失本次操作。
- 菜单可继续存档；返回标题会保留进度；新游戏需要确认覆盖。
- 失败 / 胜利会清除当前存档，但保留最高纪录。
- 存档损坏或版本不匹配时会自动清除，不影响启动。

## 自动化验证

```bash
npm test          # 114 tests
npm run verify    # 同上
node --check src/ui/main.js
node --check src/server/rooms.js
node --check src/net/client.js

# Docker 部署验证
docker compose up -d --build
docker inspect --format '{{.State.Health.Status}}' jokers-gambit-standalone
docker run --rm jokers-gambit:local node --test tests/run-all.mjs
```

浏览器验收（无头 Chrome / DevTools 协议）覆盖：

- 初始发牌、出牌、计分动画、自动存档。
- 刷新后菜单出现“继续游戏”，恢复的分数 / 手牌 / 抽牌堆 / 弃牌堆完全一致。
- 计分动画中刷新时，本次出牌已写盘，不会重放或丢失。
- 返回标题保留存档，再次继续。
- 新游戏覆盖确认、指定种子。
- 商店状态存档与恢复。
- 牌面主题切换、自定义牌面保存与刷新持久化。
- 手牌点数 / 花色排序与补抽后保持排序。
- `?silent=1` 下出牌和点击音效按钮后 `AudioContext` 创建数仍为 0。
- 菜单只保留「单人 / 局域网联机」；本地同屏双人入口与旧存档不再加载。
- 手机 390×844、360×640、430×932：无横向溢出，8 张手牌同屏，行动栏在
  视口内，桌面盲注面板在手机隐藏，搭档手牌 / 消耗品 / 默契 UI 可用。
- 局域网：创建房间、邀请链接加入、在线状态、房主出牌后两端分数一致、
  刷新与离开后恢复房间、离开不覆盖本地单人存档。
- 控制台无错误。

## 打包

```bash
npm run package
```

生成：

```
release/jokers-gambit-1.2.0/
```

包含游戏源码、静态服务器、启动脚本、README、LICENSE、NOTICE、CHANGELOG、文档和主界面截图。
将整个目录压缩即可分发。接收方只需 Node.js 18+，无需 `npm install`。

## 公开发布审查

- 用户可见的 53 个小丑名、16 个头目名、关卡目标曲线、牌面角色与 UI 文案均为
  本项目原创或通用扑克/塔罗术语。
- 已移除第三方游戏角色牌面；卡面仅使用标准花色、emoji、CSS 绘制。
- 未包含 Balatro 或任何商业游戏的美术、音频、代码、角色图片或专有素材。
- 仓库不包含个人邮箱、访问令牌、私钥、本机绝对路径或账号凭据。
- 提交历史使用项目身份；运行数据和设置只保存在浏览器本地。
- 详细版权与隐私声明见 `NOTICE.md`。
