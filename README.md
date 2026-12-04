# 小气怪盗团 事件簿 · THE PETTY PHANTOMS

一部用纯 HTML/CSS/JS 做的分镜式漫画剧场：标题页 + 事件簿菜单 + 三个案件（情侣衫 / 巧克力 / 腹黑），
逐格推进、带镜头运动、拟声音效与打字机字幕。没有构建步骤，双击 `index.html` 即可播放。

## 在线观看

部署在 GitHub Pages：`https://<你的用户名>.github.io/p5-comic/`

## 目录

```
index.html          入口（标题页）
css/style.css       全部样式与分镜排版
js/audio.js         合成音效（WebAudio，无音频文件）
js/engine.js        播放引擎：时间轴、镜头、转场
js/ui.js            分镜元素（panel / cut / 字幕 / HUD）
js/case1.js         案件 01 情侣衫事件
js/case2.js         案件 02 巧克力事件
js/case7.js         案件 07 腹黑事件
js/main.js          启动与调试参数
assets/img/         分镜图（运行时素材）
tools/              开发辅助脚本（不可见的调试页，不参与播放）
```

## 操作

- 空格 / →：下一格，←：上一格，P：暂停，M：静音，Esc：返回菜单
- 标题页点「开始调查」进入事件簿

## 本地预览

```bash
python -m http.server 8080
# 打开 http://localhost:8080
```

## 调试参数

- `?shot=<screen>&i=<场景序号>&t=<秒>&hud`：定位到某一格，便于截图
- `?lint`：加载 `tools/lint.js` 做全场景排版校验
