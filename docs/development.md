# 本地运行

[EverUs](../README.md) 使用原生 JavaScript、SVG、Canvas 2D、Web Audio 和 IndexedDB。无需安装 npm 依赖。本地预览用 Python 3，打包和测试用 Node.js 20 或更新版本。

```sh
git clone https://github.com/Tan-112024/EverUs.git
cd EverUs
npm start
```

打开 [127.0.0.1:4727](http://127.0.0.1:4727/)。预演会模拟跨年，不会改动系统时间。

| 命令 | 用途 |
| --- | --- |
| `npm test` | 验证照片顺序、切点、高潮和循环，覆盖两套内置编排及 4,160 组自选音乐场景。 |
| `npm run test:audio` | 用 FFmpeg 解码内置音轨，验证脉冲、变速和弱拍识别。 |
| `npm run offline` | 将代码和素材嵌入根目录的 `EverUs.html`，可直接用浏览器打开。 |

## 源码导航

[网页目录](../sites/everus/dist/) 可直接静态托管。将网页变更推送到 `main` 后，[Pages 工作流](../.github/workflows/pages.yml) 会先测试和检查离线构建，再发布该目录。

- `app.js` 串联时钟、烟花、回顾和片尾。跨年时间按设备当地时区计算。
- `flip.js`、`fireworks.js` 和 `projection.js` 绘制翻页、烟花和照片。
- `analyze.js`、`remix.js` 和 `score.js` 检测节拍、分配切点并同步音频播放。
- `editor.js` 和 `media.js` 管理相册、预览和浏览器本地存储。

[查看示例画面与题字制作说明](../tools/画面提示词.md)。示例配乐与音效使用 Sound 生成。交互设计曾参考 [FlipDown](https://github.com/PButcher/flipdown)、[Firework Simulator](https://github.com/NianBroken/Firework_Simulator) 和 [Vegas](https://github.com/jaysalvat/vegas)，网页未引入这些库。
