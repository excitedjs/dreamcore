# 夏日回声 · 东风新村

一九九八年七月，雨刚停。穿过红星商店前的街口，向北能走到水塔，往西是学校，往东是工人游泳池。回头穿过大门，沿着 16 路车站一直向东，能找到通往半空的楼梯。

## 构建单文件

在仓库根目录执行 **`npm run build`**，即可生成 **`dist/夏日回声.html`**。构建入口见 [package.json](package.json) 和 [tools/build.mjs](tools/build.mjs)。成品只保存在本地，Git 忽略整个 `dist/` 目录。

首次使用请准备 Node.js 22.23 或兼容版本、Git 和 Git LFS。先启用 Git LFS，再克隆仓库并安装依赖。

```sh
git lfs install
git clone --depth=1 https://github.com/excitedjs/dreamcore.git
cd dreamcore
git lfs pull
npm ci
npm run build
```

上面的浅克隆只取当前版本，能避开历史提交中的大文件。已有仓库可跳过克隆，直接在项目根目录执行 `git lfs pull`、`npm ci` 和 `npm run build`。若看到“仍是 Git LFS 指针”，请检查是否已安装 Git LFS，并在 Git 克隆的仓库里重新拉取素材。

普通构建只用本地贴图与光照数据，无需 Python 或重新烘焙。以下命令都只打包文件，不启动浏览器。

| 命令 | 本地输出 | 用途 |
| --- | --- | --- |
| `npm run build` | `dist/夏日回声.html` | 可双击打开的离线成品 |
| `npm run build:preview` | `work/preview.html` | 为场景取景工具生成预览页 |
| `npm run build:test` | `work/test.html` | 生成带自动化测试接口的页面 |

双击生成的 HTML 即可漫游，也可以将它单独复制到其他电脑离线打开。推荐使用开启硬件加速的新版桌面 Chrome 或 Edge。浏览器需要支持 WebGL 2 和 gzip 解压。画面卡顿时，可在设置中选择「流畅」。

## 目录

| 位置 | 职责 |
| --- | --- |
| [src/app/](src/app/) | 页面模板、样式、界面事件和应用入口 [main.js](src/app/main.js) |
| [src/simulation/](src/simulation/) | 昼夜天气、移动碰撞、地图落点和环境音 |
| [src/resources/](src/resources/) | 加载内嵌素材，编解码光照和云层数据 |
| [src/world/](src/world/) | [组装场景](src/world/create-world.js)，生成网格、分区建筑、街道细节和植被 |
| [src/render/](src/render/) | [渲染流程](src/render/renderer.js)、动态物体、材质、灯光、大气、[光追反射](src/render/reflections/)和后期处理 |
| [assets/](assets/) | 打包所需的纹理、预计算数据和 JSON 元数据 |
| [tools/](tools/) | 单文件打包、素材制作、离线烘焙和取景工具 |
| [tests/](tests/) | 交互和画面检查，以及 [性能测试](tests/perf/) |

[Git LFS 规则](.gitattributes) 覆盖 `assets/*.webp`、`assets/*.gz` 和 `tools/art/*.png`。JSON 元数据和源码由 Git 直接跟踪。`dist/` 和 `work/` 只存放本地生成的文件。

## 操作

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
| 显示帧率、渲染分辨率和反射模式 | F3 |
| 回到梧桐里 | Home 或 R |

默认每 12 分钟走完一天，可以改为 3 或 30 分钟。手动选择时刻会暂停时钟，按 P 恢复。天气独立变化，可固定为晴朗、多云、夏雨或薄雾。雨停后地面会慢慢变干。声音初始关闭。拍照导出不含界面的 PNG。

月亮从黄昏开始显现，阴雨时会被云层遮住。按 Esc 选择「夜晚」，再用「夜间亮度」切换「更暗」「默认」「更亮」。这个选项主要调整夜里的暗部，保留路灯和窗户的亮度，白天的画面不受影响。

## 光追反射

按 Esc 打开设置，在「画质」下方查看当前反射模式。切到「精细」或「电影」，从工人游泳池的浅水端朝跳台看，或在夏雨中沿商店橱窗走一段。转动视角时，画面外的楼房、树木和路灯仍能出现在倒影里。「光追反射」开关可单独关闭这项效果。

- **场景光追**用于均衡、精细和电影档。WebGL 2 着色器沿泳池、积水、窗玻璃、玻璃瓶和光滑金属表面的反射方向发出射线，在场景的包围盒层次结构（BVH）里求最近交点。命中处根据材质、树叶透明度、天空、阴影、间接光与灯具重新着色。精细和电影档还分别计算眼睛到表面、表面到反射物之间的体积雾。
- **屏幕空间光追**用于流畅档和场景光追无法初始化的情况。它沿相机深度图寻找交点，离开视野后用天空和地平线环境光补全。自动画质降低到流畅时也会切换到这个模式。
- 这里使用单次反射的着色器软件光追，无需硬件光追接口。为了控制成本，反射以较低分辨率追踪，按材质、法线和深度合成。树枝用同一棵树的骨架和半径近似，精细和电影档会在倒影里同步树冠的摆动。部分细小物件和飞鸟等动态细节未纳入加速结构。遍历达到预算仍无法确认最近交点时会尝试屏幕空间求交。

## 画面与漫游

- 场景为虚构的九十年代家属院，漫游边长约 156 米。10 个地图落点共享同一片街区。步行时有碰撞和台阶检测，飞行允许穿越建筑。部分房间只作为远景，教学楼、商店和临街店铺等区域可以进入。
- 通过 Embree 对场景三角网格离线追踪天空可见度、一次漫反射间接光和灯具遮挡。光照体共有 164 × 34 × 164 个探针，另有 2048 × 2048 近地遮蔽图。浏览时根据时段和天气更新各路光照。
- 太阳与月亮的动态阴影使用经过滤波的深度贴图。实时 SAO 根据深度重建邻域，按深度差抑制边缘串色。主视图由 Three.js 光栅化，反射、体积光和环境遮蔽由自定义着色器完成。
- 天空、灯光、水面、雨丝与涟漪均随场景变化。顶视深度图遮挡屋顶下面的雨丝。Web Audio 合成风、雨、蝉鸣、脚步和校园铃声。
- 默认自动调节画质。按 Esc 可手动切换流畅、均衡、精细和电影。电影档最高约 4K，支持更细的树叶、局部灯影、体积雾、接触阴影及最多 24 个静止采样。移动时使用时间重投影，瞬移和大幅切换时段会清除历史采样。
- 158 棵树按位置分配独立随机种子，包含梧桐、杨树、国槐、香樟和垂柳五种树形。主干、根部和粗枝由连续曲面连接。树形在重新打开后保持一致。
- 天空使用三维噪声场和半球投影计算体积云。太阳光穿过云层与枝叶后在雾中散射。九个时段的光照探针用于插值间接日照。

## 开发与验证

| 验证命令 | 内容 |
| --- | --- |
| `npm run test:trees` | 树形复现、树干闭合、枝叶连接 |
| `npm run test:sky` | 不同仰角和时段的天空接缝 |
| `npm run test:optics` | 窗面反射、移动重投影和云层更新 |
| `npm run test:walk` | 三角形、碰撞、地图落点和 28 条路线 |
| `npm test` | 重建成品、完整昼夜与天气模拟、Chrome 和 Edge 本地断网加载、交互、触屏模拟及 WebGL 上下文恢复 |
| `npm run test:effects` | 固定相机和时刻，比较 SAO、反射、动态阴影和室内外雨丝的实际渲染像素 |
| `npm run test:night` | 对比三档夜间亮度、正午画面、四种天气的午夜照度、晨昏交接以及月面宽度 |

浏览器验证会启动已安装的 Chrome 或 Edge 并使用 WebGL 2。测试页面和截图保存在 `work/`，正式文件不包含测试接口。仅生成离线成品时，执行 `npm run build` 即可。

### 按需更新素材

修改树木、建筑、网格顺序或静态灯具后，可在 Windows 执行以下命令重新预计算光照。也可以将环境变量 `TRACE_PYTHON` 指向装好依赖的 Python 解释器。

```powershell
uv venv --python 3.13 work/.venv
uv pip install --python work/.venv/Scripts/python.exe embreex==4.4.0.post1 numpy==2.5.5 scipy==1.18.1
npm run bake
npm run build
```

`tools/materials/catalog.mjs` 和 `tools/materials/atlas.mjs` 用于重新制作材质和招牌图集。`node tools/materials/tree-art.mjs` 生成四组树叶贴图，`work/.venv/Scripts/python.exe tools/materials/clouds.py` 生成三维云层噪声。首次重制需要联网获取原始素材，并需要中文字体，如黑体和楷体。项目自带已生成的图集。

### 素材记录

- 树冠、窗内景、货架和怀旧海报使用内置图像生成工具创作。五张原图保存在 [tools/art/](tools/art/)，对应的完整提示词在 [tools/art/prompts.json](tools/art/prompts.json)。汉字招牌、校牌、路牌和仪表由图集脚本绘制。
- 地面、墙体等材质来自 [Poly Haven](https://polyhaven.com/license)，各项作者见 [assets/credits.json](assets/credits.json)。天空和云层由程序生成。
- 月面纹理由 [NASA CGI Moon Kit](https://science.nasa.gov/svs/cgi-moon-kit/) 的 LRO WAC 数据制作。致谢 NASA SVS、Ernie Wright、NASA GSFC 与 Arizona State University。
- Three.js 的 MIT 许可与素材署名保留在成品 HTML 末尾。
