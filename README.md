# 夏日回声 · 东风街区

第一次体验或连接 VR 头显，请看[中文快速上手与 WebXR 排查](docs/快速上手.md)。测试范围、复现方法和性能记录见[验收与性能记录](docs/验收与性能.md)。

一九九八年七月，下午一点半。红星商店门口停着一辆冰棍车，梧桐树影落在刚晒干一半的巷子里。穿过住宅楼底下的穿堂，可以绕到自行车棚和晾衣巷。从新村南门出来，沿纺织路往西逛菜场，或往东拐进河边的青石巷。

## 构建单文件

在仓库根目录执行 **`npm run build`**，即可生成 **`dist/夏日回声.html`**。构建入口见 [package.json](package.json) 和 [tools/build.mjs](tools/build.mjs)。成品只保存在本地，Git 忽略整个 `dist/` 目录。

首次使用请准备 Node.js 22.16 或兼容版本、Git 和 Git LFS。先启用 Git LFS，再克隆仓库并安装依赖。

```sh
git lfs install
git clone --depth=1 https://github.com/excitedjs/dreamcore.git
cd dreamcore
git lfs pull
npm ci
npm run build
```

上面的浅克隆只取当前版本，能避开历史提交中的大文件。已有仓库可跳过克隆，直接在项目根目录执行 `git lfs pull`、`npm ci` 和 `npm run build`。若看到“仍是 Git LFS 指针”，请检查是否已安装 Git LFS，并在 Git 克隆的仓库里重新拉取素材。

构建会对照 `assets/lighting.json` 检查网格、顶点顺序、灯具、烘焙脚本和四个光照文件。命中缓存时只需要 Node.js。首次改动场景前请按下文配置 Python 环境，此后构建会自动刷新过期的光照。以下命令均不启动浏览器。

| 命令 | 本地输出 | 用途 |
| --- | --- | --- |
| `npm run build` | `dist/夏日回声.html` | 可双击打开的离线成品 |
| `npm run build:world` | `dist/夏日回声·种子世界.html` | 双击进入世界种子 731，也可切换种子或返回东风 |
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
| 显示帧率、分辨率、反射模式和几何页占用 | F3 |
| 回到当前街区起点 | Home 或 R |

默认每 12 分钟走完一天，可以改为 3 或 30 分钟。手动选择时刻会暂停时钟，按 P 恢复。天气独立变化，可固定为晴朗、多云、夏雨或薄雾。雨停后地面会慢慢变干。声音初始关闭。拍照导出不含界面的 PNG。

月亮从黄昏开始显现，阴雨时会被云层遮住。按 Esc 选择「夜晚」，再用「夜间亮度」切换「更暗」「默认」「更亮」。这个选项主要调整夜里的暗部，保留路灯和窗户的亮度，白天的画面不受影响。

## 用一个种子生成城镇和乡村（第五版 v3 地形优先生成器）

本地运行 `npm run build:world` 生成的 `dist/夏日回声·种子世界.html` 默认从 731 开始，也可切换到种子 42 或手工东风街区。[公开网页](https://excitedjs.github.io/dreamcore/)的版本取决于上次发布，可能不含当前源码的改动。

按 **M** 可选附近的店铺、院门和院内步道。点 **城乡远行** 查看两岸街道、河流、田野和山口。除了湖畔路、大桥和相邻县城，地图会根据实际地块增加学校、住宅区、工厂、集市、医院和影院。设施站设在面向入口的道路上。自由选点会检查附近的地面和净空。按 **Home** 回到十字街。

推送到 `main` 后，[GitHub Actions](.github/workflows/pages.yml) 自动构建和发布网页。可用 `npm run build:web` 在本地生成 `dist/web`。如需重新发布远端 `main`，在已登录 GitHub CLI 的环境中运行 `npm run deploy:pages`。

按 **Esc → 世界种子**，输入 `0` 到 `4294967295` 的整数后点「生成」，或点「换一个」。网址末尾记录种子，如 `#seed=1998`。「返回东风」回到东风街区。常规 `npm run build` 仍从东风街区启动。本次快速体验包含穿堂修整及对应重烘焙光照，也包含自行车棚、冰棍车和自行车细节。

> **版本迁移与回退**：同一数字种子在第五版（v3）下会生成全新的地形优先县城。若需对照或回退到第四版旧生成器，在网址末尾追加 `&gen=legacy`（如 `#seed=731&gen=legacy`）即可完全隔离运行旧版，两者不会在同一加载窗口内混用。

### 15 层语义种子树

第五版（v3）生成器以 15 层语义种子树（`src/world/v3/`）逐级派生从地质流域到单户窗帘、空调与墙面风化的全部细节。运行 `node tools/seed.mjs 731` 可追踪东关县城首栋住宅的 v5 种子路径；运行 `node tools/seed.mjs 731 --legacy` 可查看第四版旧生成器的路径。

**世界 → 区域 → 地质气候 → 流域 → 县城 → 分区 → 街区 → 院落 → 功能区 → 楼栋 → 单元翼 → 楼层 → 住户 → 构件 → 细节**

- [基础地形](src/world/v3/terrain.js)用岩层隆起、河谷侵蚀和冲积扇生成原始地面。打开或关闭一条山口路不会改变这份地形。[山口选线](src/world/v3/pass.js)先勘测桥位和山脚，再比较绕行距离、转弯幅度和预计开挖深度。[公路纵坡](src/world/v3/roads.js)按沿线里程拟合，路肩按两侧实际高差分别接回山坡。挖方最远延伸至距中心线 42 米处，填方最远 30 米。
- [道路规划](src/world/v3/plan.js)沿河谷布置主街、支路、错位路口和跨河桥。[分区](src/world/v3/zoning.js)先给学校、医院、棉纺厂留出完整地块，再分配商业和住宅。县城和集镇都围绕贯通的十字路口分配店面。沿四条街往外走，商业密度随街区距离递减，逐渐过渡到住宅院落。
- [街区组合](src/world/v3/composition.js)按用途和位置选择整体风格及商业类型，[建筑规则](src/world/v3/programs/spec.js)安排商铺与院落，[行道树规则](src/world/v3/street-tree-style.js)结合街道位置和附近用途选择树种。这些规则按语义种子和世界位置生成，不依赖加载单元切换顺序。移动时局部原点会重置，世界中的街区及树种应保持一致；画质和可见范围仍会影响细节显示。生成规则相对旧版本已有变化，同一个数字种子的画面不保证与旧版一致。要复现旧结果请保留对应版本 HTML。
- [围墙家属院](src/world/v3/programs/estate.js)内多栋住宅共用院门和步行、自行车通道，底层也留给住户。主起居面优先朝南，院门独立选向，日照跟随地图方位。少数楼栋有一两户装空调。窗帘、阳台、晾晒、信箱和夜间亮灯按住户生成。
- [敞开街坊](src/world/v3/programs/open-block.js)在连片底商上方建住宅，街角的 L 型楼沿两条街开门，背街留出库房和送货通道。运行 `node tests/v3/residential-blocks.mjs` 可按楼体轮廓比较两类街坊的楼间距和地块容积率。
- [街树](src/world/v3/arbor.js)沿用东风的树干生长算法。树冠参与遮光，近处能看到分杈、刷白和树池里的草。[人行道](src/world/v3/pavement.js)的凹陷会影响脚下高度，雨天低处会积水。[烟头和落叶](src/world/v3/scatter.js)按画面中的铺砖或沥青高度落地，避开悬空处。路口、车站、沿街店铺、院落和河岸按周围空间布置东风的生活物件。
- [船埠](src/world/v3/river-life.js)依河岸坡度选址。各条河谷的走向和间距独立变化，河道在冲积平原上偏离公路，部分湖泊有伸入山脚的支汊。[农田](src/world/v3/farmland.js)沿地形分布，灌渠和田埂分段贴合地面。渠水是浅表景观，行走仍由原有地面支撑。
- 运行 `node tools/town-survey.mjs --seeds=42,731,2025,5435` 对照两代生成器。144、288、432 米正方形均以起点为中心，统计裁剪后的建筑名义占地之和除以整个窗口面积，计入固定棚屋，排除院坪、公园和流动摊位。三个尺度分别反映中心、周围街坊及含河岸的较大范围。
- 开发诊断读取 v3 地块的 `tile.heights` 或 `tile.support.heights` 时，首次显式访问会在主线程生成并缓存同一份 288 × 288 格高度栅格，数值单位为毫米。正常渲染、导航和 XR 不需要读取该栅格。一次有并发负载的试测中，批量首次读取 16 个地块约需 97 毫秒，仅供了解成本，实际耗时取决于环境。
- 运行 `node tests/v3/run.mjs --through=4 --extended` 检查地形接缝、桥梁、院门通行、近远景一致性、种子分层、中心密度、地图和旧版回退。

### 第四版生成器的实现与对照入口

- [区域规划](src/world/region.js)决定城镇分布、道路宽度、菜场和水塔位置。街区沿两个方向各跨 3 到 5 个 36 米的加载单元，边长为 108 到 180 米。主街贯穿城乡，支路按街区边缘延伸，院落内部保留巷道。建筑覆盖率按扣除道路后的用地计算。
- [地块规划](src/world/block.js)先合并住宅用地、连续商铺和里弄，再按中心点把建筑交给一个加载单元。相邻单元共享建筑占地，给树冠和铺地留出空间。没有道路的接缝平接。城郊边角地仍可能是单独的小地块。
- [小区](src/world/estate.js)确定院门、主巷、三种楼群排列、树种、生活设施和楼号。六套[住宅设计](src/world/architecture.js)分别约定墙面、层数、屋顶、窗框、阳台排列、门房和铺砖，同一小区内的楼栋可以有轻微色差、不同开间、屋顶设备与天线。[住户](src/world/household.js)单独派生窗帘、空调、防盗窗等部件的属性。部分造型细节共用部件内部的随机序列。
- [商业街](src/world/commerce.js)有菜市、修理、影像文化和便民四个主题，从 20 种店面组合中选择。每组 12 个店位按街道种子重新排列，店铺使用自己的种子生成陈设。
- [河道](src/world/districts/river-belt.js)沿上下游共享一个轮廓，[湖岸](src/world/districts/lakeshore.js)由同一湖盆的位置和形状决定，[乡村](src/world/districts/countryside.js)为房屋、作物、菜园和田埂分别取样。[远行地图](src/app/atlas.js)和[落点](src/world/journeys.js)读取同一份规划。
- [后台线程](src/world/town-worker.js)嵌在离线 HTML 里。近处保留 4 × 4 个完整加载单元，外圈再加 128 个[简化单元](src/world/block-proxy.js)。沿单轴移动一格更新 4 个完整单元。预取时临时占用额外内存。
- [漫游控制](src/app/town-stream.js)只把相对当前位置的坐标送到 WebGL。切换局部原点时，建筑、阴影、反射、灯光、碰撞和地图同步移动。步行高度每 12.5 厘米采样一次。
- 同一版 HTML、相同种子和坐标可重建相同布局，无需保存走过的地块或写入 IndexedDB。当前不支持修改地形。重新打开带种子的地址会回到起点。自动天气和环境声有各自的随机序列，实时时钟、操作和画质仍会影响画面和声音。要复现旧版布局，请保留旧版 HTML。

```js
import {generateTown} from './src/world/town.js'
import {makeWorld} from './src/world/create-world.js'

const town = generateTown(731, 0, 0)  // 种子、窗口中心列号、行号
const world = makeWorld(town.plan)
console.log(town.roads.length, town.landmarks.length, world.lights.length)
```

在浏览器里切换种子时，[运行时光照](src/resources/town-light.js) 按当前建筑、碰撞体和灯具生成天空遮挡、近地遮蔽与间接光估计。屋檐、细枝等小物件的遮光精度低于默认场景的离线烘焙。太阳、雾、风雨和反射仍由同一个 WebGL 2 渲染器计算。

## 用场景清单组装街区

[neighborhood.js](src/world/neighborhood.js) 保存资产清单、可行走边界和地图落点。[streets.js](src/world/streets.js) 记录外街、河道、棉纺厂和集市的摆放。AI 可以直接编写清单，生成器和渲染器之间只传网格、灯具、碰撞体等数据。下例可在 Node.js 中独立运行。

```js
import {makeWorld} from './src/world/create-world.js'

const plan = [
  {type:'lane', x:0, z:0},
  {type:'house', x:-10, z:5, yaw:Math.PI/2, levels:4, slots:5, depth:9.4, seed:731},
  {type:'shop', x:7, z:12, yaw:-Math.PI/2, seed:208},
  {type:'tree', species:'plane', x:-3.4, z:9, height:8, width:.92, seed:706},
  {type:'bicycle', x:3.5, z:20, yaw:1.3, seed:820}
]
const world = makeWorld(plan)
console.log(world.meshes.length, world.lights.length)
```

- 单位为米，Y 向上，模型正面沿局部 +Z，`yaw` 为弧度。房屋和树木从地面生成。每个条目的随机流独立，未填 `seed` 时按厘米级坐标生成。楼房开间宽 3.6 米，使用奇数开间，中央留穿堂。
- 可选模型还包括 `bikeShed`、`brickStores`、`washStand`、`washing`、`iceCart`、`notice`、`bench`、`lamp`、`planters`、`pot`、`bush` 和 `grass`。树种支持 `plane`、`poplar`、`pagoda`、`camphor`、`willow`。
- 外街可选模型有 `highStreet`、`oldLaneHouse`、`arcadeCorner`、`textileMill`、`canal`、`patchedWall`、`marketStall`、`marketTent`、`deliveryTrike` 和 `busStop`。带驾驶室的三轮车使用 `cab:true`。
- 自行车、冰棍车、长椅、花盆、灌木和草丛省略 `y` 时，按中心点所在的巷道或人行道高度放置。显式指定 `y` 可覆盖这一默认值。车轮和支脚应位于同一平面，避免让道具跨过路缘。
- 树干从树池中心向上长。靠墙的枝条会缩短，部分沿墙向两侧和上方伸展。主巷电线限制树梢高度。布置树池时要给树干、阳台和窗外构件留出间距。移动树位时保留原 `seed` 可以延续原来的树形。
- 要发布新布局，修改导出的 `neighborhood` 与 `landmarks`，相应更新路线测试。运行 `npm run test:intersections` 排查跨资产的三角面相交。它会跳过路面 17 厘米以下的贴地构件，附加检查树叶的两种风偏。模型内部、共面、完全包裹和其他动态接触还需实拍复核。
- 正式构建与浏览器共用 `makeWorld()`。时钟、天气、雾和阴影在渲染端统一计算。东风街区的烘焙探针范围固定在原点周围 164 × 164 米、高 25.5 米。种子世界按当前位置生成光照数据，移动时一同更新。

### 小区人行道

[footpath.js](src/world/footpath.js) 可以单独生成一段人行道。以下清单生成 4 米宽、12 米长的旧灰砖路。默认以路段中心为原点，宽度沿局部 X 轴，长度沿局部 Z 轴。

```js
import {makeWorld} from './src/world/create-world.js'

const plan = [
  {type:'footpath', x:0, y:0, z:0, yaw:0, width:4, length:12,
   surface:'brick', seed:731, damage:.32, grass:1}
]
const world = makeWorld(plan)
```

- `surface` 选 `brick` 铺错缝长灰砖，选 `stone` 铺大石板，选 `square` 铺对缝的红褐色旧方砖。方砖边长约 30 厘米，按路段尺寸微调。位置、尺寸以米计，`yaw` 用弧度。宽和长均至少 0.3 米。
- 默认街区两侧人行道比主巷高 7.2 厘米，首排方砖与路沿石顶面齐平，巷口保留平路。独立铺设时，将路段的 `y` 设为路沿石顶面高度，`kerbSide` 设为 `-1` 或 `1`，分别让局部 X 轴负侧或正侧的第一排砖保持水平。默认值 `0` 允许两边自然沉降。
- 整数 `seed` 决定铺法、沉降、碎砖和草丛。相同清单可重复生成。相邻建筑和道具会让支撑点附近的砖保持平整。移动路段时保留 `seed` 可保留基础铺法。
- `damage` 取 0 到 1，调整缺角、断裂和缺砖的概率。`grass` 控制从砖缝和破口生长的草丛密度，0 关闭，1 为默认值。改变草量不会重排砖块。
- `mud` 取 0 到 1，默认 0。南门用 `mud:1` 让泥从砖缝漫上砖面，常走的中间露砖多，两侧和低洼处积泥多。泥层由种子固定，雨后积水随湿度变化。
- 纺织路和种子街区的商铺共用[门前铺砖规则](src/world/districts/frontage.js)。沿街入口从店铺的种子、位置和朝向算出。补砖从人行道延伸至门槛，靠两侧逐渐变为半截砖和裸土。外缘会随沉降和泥沙起伏，车轮、路灯等支点下方保留平整铺面。
- [地面杂物](src/world/details/litter.js) 按商店、车站、长椅和排水口分布。踩扁的烟头、带纸标的空汽水瓶和撕开的包装袋都有独立网格。种子控制滤嘴的压痕、焦头弯曲的方向和灰渣的散布。生成时检查实际砖面和支点高差。它们只参与渲染，不会阻挡行走，也不会被踢动。
- 默认街区的 `lane` 已经调用相同的生成器，直接在 [neighborhood.js](src/world/neighborhood.js) 修改 `pathSeed` 可以更换整片铺装，保留楼房和树木。独立路段适合新布局，请勿在已有路面上重复叠铺。

每块砖有顶面和侧壁，破损处下方有连续的泥土层。步行高度采样砖面。湿度控制水平水面的高度，低洼处先积水，雨停后高处先露出。水线随砖面磨损、砂粒和淤泥起伏，积水边缘留有湿痕。浅水能透出砖缝，深处倒影更明显。反射射线从水面出发，砖面和泥底按水深衰减。这里没有模拟水流和排水管网。生成布局后按上文运行正式构建以更新光照。

用 `npm run build:test` 生成测试页后，运行 `node tools/preview/pictures.mjs paving kerb kerbRain sidewalk puddles`，即可在 `work/` 下查看以 `paving-` 开头的晴雨路沿、巷道和积水近景截图。

## WebGL 2 渲染

基础结构和树冠轮廓保持常驻。[几何分页](src/render/geometry-pages.js)把额外细节按连通构件和空间范围分组，在 CPU 端按视锥和投影误差选择粗细层级。子页齐备前保留父页，摄像机远离后允许回收。流畅、均衡、精细和电影档的细节页缓存分别限制在 12、24、48 和 80 MiB，每次更新最多新建 2、3、4 和 6 页。F3 显示可见页、驻留页与缓冲数据量，数值不含基础网格、材质和渲染目标。

[近场漫反射](src/render/lighting/radiance.glsl)在均衡及以上画质从当前帧的深度和辐射亮度估计一次光线反弹，通过深度引导的滤波避免墙角串色。屏幕外和远处的漫反射来自离线探针。流畅档保留探针、环境遮蔽和简化雾。以上是针对 WebGL 2 的实现，源几何仍在内存中，尚无 GPU 驱动的微三角形光栅化、磁盘几何流送或全场景实时多次反弹。

### 光追反射

按 Esc 打开设置，在「画质」下方查看当前反射模式。切到「精细」或「电影」，在夏雨中沿商店橱窗走一段。转动视角时，画面外的楼房、树木和路灯仍能出现在倒影里。「光追反射」开关可单独关闭这项效果。

- **场景光追**用于均衡、精细和电影档。WebGL 2 着色器沿积水、窗玻璃、玻璃瓶和光滑金属表面的反射方向发出射线，在场景的包围盒层次结构（BVH）里求最近交点。命中处根据材质、树叶轮廓、天空、阴影、间接光与灯具重新着色。精细和电影档还分别计算眼睛到表面、表面到反射物之间的体积雾。
- **屏幕空间光追**用于流畅档和场景光追无法初始化的情况。它沿相机深度图寻找交点，离开视野后用天空和地平线环境光补全。自动画质降低到流畅时也会切换到这个模式。
- 这里使用单次反射的着色器软件光追，无需硬件光追接口。为了控制成本，反射以较低分辨率追踪，按材质、法线和深度合成。树枝用同一棵树的骨架和半径近似，精细和电影档会在倒影里同步树冠的摆动。部分细小物件和飞鸟等动态细节未纳入加速结构。遍历达到预算仍无法确认最近交点时会尝试屏幕空间求交。

## 画面与漫游

- 东风街区是虚构的九十年代街区。可步行范围约 147 × 147 米，9 栋住宅围绕 4.5 米宽的主巷与两侧后街。地图上有 16 个落点。纺织路的浅灰柏油铺到路沿，成片网裂和细纹在世界坐标中生成。[路沿积泥](src/world/districts/shoulder.js) 在路口变薄，低洼处雨后积水。步行模式检测碰撞，飞行模式允许穿越建筑。
- [院地](src/world/districts/outside.js)用连续的压实程度混合泥土和碎石，走路和积水共用地面高度。铁门的碰撞体跟随开启角度。商店正面保留一块有字的主招牌，侧招沿人行道朝向行人。[桥面](src/world/districts/canal.js)每块石板有独立的纹理方向，跨过变坡位置时石纹保持连续。
- 默认街区通过 Embree 对场景三角网格离线追踪天空可见度、一次漫反射间接光和灯具遮挡。光照体共有 164 × 34 × 164 个探针，另有 2048 × 2048 近地遮蔽图。浏览时根据时段和天气更新各路光照。
- 太阳与月亮的动态阴影使用经过滤波的深度贴图。实时 SAO 根据深度重建邻域，按深度差抑制边缘串色。主视图由 Three.js 光栅化，反射、体积光和环境遮蔽由自定义着色器完成。
- 天空、灯光、水面、雨丝与涟漪均随场景变化。顶视深度图遮挡屋顶下面的雨丝。Web Audio 合成风、雨、蝉鸣、脚步和鸟鸣。
- 默认自动调节画质。按 Esc 可手动切换流畅、均衡、精细和电影。电影档最高约 4K，支持更细的树叶、局部灯影、体积雾、接触阴影及最多 24 个静止采样。移动时使用时间重投影，瞬移和大幅切换时段会清除历史采样。
- 默认街区的 37 棵树按位置分配独立随机种子，包含梧桐、杨树、国槐、香樟和垂柳五种树形。主干、根部和粗枝由连续曲面连接。叶片由带中脉的折面构成，叶柄固定在小枝上，透光和风摆在着色器中计算。树形在重新打开后保持一致。
- 天空使用三维噪声场和半球投影计算体积云。太阳光穿过云层与枝叶后在雾中散射。九个时段的光照探针用于插值间接日照。

## 开发与验证

| 验证命令 | 内容 |
| --- | --- |
| `npm run test:town` | 种子隔离、街区密度、远景、地面接缝、河湖与农田、城际步行和光照检查 |
| `npm run test:town-browser` | 离线切换种子、输入校验、地图、按键漫游、地块回收、回程哈希、城乡远行与返回东风 |
| `node tests/intersections.mjs --town 731` | 检查起点街区的穿模和铺砖支撑 |
| `node tests/intersections.mjs --estate 731` | 检查中心小区全部加载单元的穿模和铺砖支撑 |
| `node tests/estate-plan.mjs` | 沿完整小区主巷穿过多格，往返检查实际碰撞体和步行高度 |
| `npm run test:footpath` | 人行道种子复现、平移旋转、缺角、砖缝草、泥底、沉降高度、方砖排布、路沿齐平、店门补砖与断边、柏油覆盖和积泥范围 |
| `npm run test:street` | 检查院地补丁的纹理和高度连续性、门扇与砖柱的间距、店招重叠以及两座桥的铺石与坡度 |
| `npm run test:litter` | 烟头、汽水瓶和包装袋的尺寸、种子复现和实际触地情况 |
| `npm run test:intersections` | 排查不同资产间的静态表面交叉，核对车轮、椅脚与花盆底部是否贴合路面 |
| `npm run test:pages` | 分页预算、层级切换、抖动稳定性和回收 |
| `npm run test:trees` | 树形复现、树干闭合、枝叶连接、主干在 1.5 米高度及首处分叉的水平偏移 |
| `npm run test:sky` | 不同仰角和时段的天空接缝 |
| `npm run test:optics` | 窗面反射、移动重投影和云层更新 |
| `npm run test:walk` | 三角形、碰撞、地图落点和 40 个方向的步行路线 |
| `npm test` | 重建成品、完整昼夜与天气模拟、Chrome 和 Edge 本地断网加载、交互、触屏模拟及 WebGL 上下文恢复 |
| `npm run test:effects` | 固定相机和时刻，比较 SAO、近场漫反射、反射、动态阴影和室内外雨丝的实际渲染像素，并检查积水范围、浅水过渡和倒影强度随干湿变化 |
| `npm run test:night` | 对比三档夜间亮度、正午画面、四种天气的午夜照度、晨昏交接以及月面宽度 |

浏览器验证会启动已安装的 Chrome 或 Edge 并使用 WebGL 2。可通过环境变量 `EDGE_PATH` 指定 Edge 可执行文件。测试页面和截图保存在 `work/`，正式文件不包含测试接口。仅生成离线成品时，执行 `npm run build` 即可。

生成测试页面后，运行 `GPU=1 WIDTH=1440 HEIGHT=810 node tests/perf/travel.mjs`，测量固定路线上无头 Chrome 的帧间隔。加上 `UNCAPPED=1` 可关闭测试进程的帧率限制和垂直同步，用于对比渲染吞吐量。桌面窗口的实际帧率请在漫游时按 F3 查看。

### 按需更新素材

在 macOS 或 Linux 上可以按下列方式准备烘焙工具，Windows 将 `work/.venv/bin/python` 换成 `work/.venv/Scripts/python.exe`。也可以将环境变量 `TRACE_PYTHON` 指向装好依赖的 Python 解释器。

```sh
uv venv --python 3.13 work/.venv
uv pip install --python work/.venv/bin/python embreex==4.4.0.post1 numpy==2.5.5 scipy==1.18.1
npm run bake
npm run build
```

浏览器打开 `work/preview.html?lighting=runtime`，可以在同一套东风街区模型上对比运行时光照与默认烘焙光照。

快速取景可运行 `npm run build:preview -- --skip-lighting-bake`，此时光照可能过期。正式构建会拒绝这个选项。使用 `npm run build:test` 和 `node tools/preview/pictures.mjs review intro plane rain night` 可导出稳定机位的画面。用 `node tools/preview/pictures.mjs street gateSoil gateDry gateWet gateClose gateShops gateHinge bookshop arch deck` 复查南门地面、合页、店招和两处桥面。

`tools/materials/catalog.mjs` 和 `tools/materials/atlas.mjs` 用于重新制作材质和招牌图集。`work/.venv/bin/python tools/materials/clouds.py` 生成三维云层噪声。首次重制需要联网获取原始素材，并需要中文字体，如黑体和楷体。项目自带已生成的图集。

### 素材记录

- 窗内景、货架和怀旧海报使用内置图像生成工具创作。历史树冠原画和其余原图保存在 [tools/art/](tools/art/)，对应的完整提示词在 [tools/art/prompts.json](tools/art/prompts.json)。汉字招牌、路牌和仪表由图集脚本绘制。成品不加载历史树冠贴图。
- 地面、墙体等材质来自 [Poly Haven](https://polyhaven.com/license)，各项作者见 [assets/credits.json](assets/credits.json)。天空和云层由程序生成。
- 月面纹理由 [NASA CGI Moon Kit](https://science.nasa.gov/svs/cgi-moon-kit/) 的 LRO WAC 数据制作。致谢 NASA SVS、Ernie Wright、NASA GSFC 与 Arizona State University。
- Three.js 的 MIT 许可与素材署名保留在成品 HTML 末尾。
