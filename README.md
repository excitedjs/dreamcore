# 夏日回声 · 东风新村

一九九八年七月，雨刚停。穿过红星商店前的街口，向北能走到水塔，往西是学校，往东是工人游泳池。回头穿过大门，沿着 16 路车站一直向东，能找到通往半空的楼梯。

## 直接打开

下载并双击 **[dist/夏日回声.html](dist/夏日回声.html)**。推荐使用开启硬件加速的新版桌面 Chrome 或 Edge。可单独复制这个文件，离线运行，无需安装、解压、开启服务器或加载外部资源。浏览器需要 WebGL 2 和 gzip 解压支持。画面卡顿时，在设置里选择「流畅」。

点击「进入漫游」开始。浏览器未允许自动锁定鼠标时，按住左键拖动画面也能环顾。触摸屏用左下角摇杆移动，画面右侧滑动转向。

| 操作 | 按键 |
| --- | --- |
| 步行、加速 | W A S D、Shift |
| 环顾 | 鼠标，或左右方向键和 Page Up / Page Down |
| 设置时间、天气、画质 | Esc 或右上角时钟 |
| 地图、直达地点 | M、数字 1 到 9 和 0 |
| 切换自由飞行、升降 | F、E / Q |
| 切换时段、暂停或继续时钟、切换天气 | T、P、C |
| 环境声、拍照、隐藏界面 | B、K、H |
| 回到梧桐里 | Home |

默认每 12 分钟走完一天，可以改为 3 或 30 分钟。手动选择时刻会暂停时钟，按 P 恢复。天气独立变化，可固定为晴朗、多云、夏雨或薄雾。雨停后地面会慢慢变干。声音初始关闭。拍照导出不含界面的 PNG。

月亮从黄昏开始显现，阴雨时会被云层遮住。按 Esc 选择「夜晚」，再用「夜间亮度」切换「更暗」「默认」「更亮」。这个选项主要调整夜里的暗部，保留路灯和窗户的亮度，白天的画面不受影响。

## 画面与漫游

- 场景为虚构的九十年代家属院，漫游边长约 156 米。10 个地图落点共享同一片街区。步行时有碰撞和台阶检测，飞行允许穿越建筑。部分房间只作为远景，教学楼、商店和临街店铺等区域可以进入。
- 通过 Embree 对场景三角网格离线追踪天空可见度、一次漫反射间接光和灯具遮挡。光照体共有 164 × 34 × 164 个探针，另有 2048 × 2048 近地遮蔽图。浏览时根据时段和天气更新各路光照。
- 太阳与月亮的动态阴影使用经过滤波的深度贴图。实时 SAO 根据深度重建邻域，按深度差抑制边缘串色。水面与积水反射用屏幕空间射线追踪，在视野外用镜像渲染补全。整幅画面采用混合渲染，无需硬件光追功能。
- 天空、灯光、水面、雨丝与涟漪均随场景变化。顶视深度图遮挡屋顶下面的雨丝。Web Audio 合成风、雨、蝉鸣、脚步和校园铃声。
- 画质默认自动调节。静止时累积多个亚像素采样以改善电线等细节，移动、转向、瞬移和显著切换时间时清除历史采样。

## 从源文件构建

在项目根目录使用 Node.js 22.23 或同系列兼容版本。成品所需的贴图和预计算数据均已随项目放在 `assets/`。

```powershell
npm ci
npm run build
```

构建工具把脚本、样式、着色器、贴图与光照数据全部放入 `dist/夏日回声.html`。普通构建只使用已有素材，不经过 Python 或素材下载。

| 验证命令 | 内容 |
| --- | --- |
| `npm run test:walk` | 三角形、碰撞、地图落点和 28 条路线 |
| `npm test` | 重建成品、完整昼夜与天气模拟、Chrome 和 Edge 本地断网加载、交互、触屏模拟及 WebGL 上下文恢复 |
| `npm run test:effects` | 固定相机和时刻，比较 SAO、反射、动态阴影和室内外雨丝的实际渲染像素 |
| `npm run test:night` | 对比三档夜间亮度、正午画面、四种天气的午夜照度、晨昏交接以及月面宽度 |

浏览器验证使用已安装的 Chrome 和 Edge 以及可用的 WebGL 2 环境。测试版入口与截图只写入 `work/`，正式文件不包含测试接口。

### 按需更新素材

修改建筑或静态灯具后，可在 Windows 执行以下命令重新预计算光照。也可以将环境变量 `TRACE_PYTHON` 指向装好依赖的 Python 解释器。

```powershell
uv venv --python 3.13 work/.venv
uv pip install --python work/.venv/Scripts/python.exe embreex==4.4.0.post1 numpy==2.5.5 scipy==1.18.1
npm run bake
npm run build
```

`tools/materials.mjs` 和 `tools/atlas.mjs` 用于重新制作材质、天空和招牌图集。首次重制需要联网获取原始素材，并需要中文字体，如黑体和楷体。项目自带已生成的图集。

### 素材记录

- 树冠、窗内景、货架和怀旧海报使用内置图像生成工具创作。四张原图保存在 [tools/art/](tools/art/)，对应的完整提示词在 [tools/prompts.json](tools/prompts.json)。汉字招牌、校牌、路牌和仪表由图集脚本绘制。
- 地面、墙体等材质来自 [Poly Haven](https://polyhaven.com/license)，各项作者见 [assets/credits.json](assets/credits.json)。晴空使用 Jarod Guest 和 Sergej Majboroda 的 [Evening Road 01 (Pure Sky)](https://polyhaven.com/a/evening_road_01_puresky)，阴天使用 Greg Zaal 的 [Kloofendal Overcast (Pure Sky)](https://polyhaven.com/a/kloofendal_overcast_puresky)。
- 月面纹理由 [NASA CGI Moon Kit](https://science.nasa.gov/svs/cgi-moon-kit/) 的 LRO WAC 数据制作。致谢 NASA SVS、Ernie Wright、NASA GSFC 与 Arizona State University。
- Three.js 的 MIT 许可与素材署名保留在成品 HTML 末尾。

