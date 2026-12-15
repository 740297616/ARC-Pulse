<h1 align="center">
  <img src="frontend/public/pulse.svg" width="34" height="34" alt="">
  ARC Pulse
</h1>

<p align="center">
  <strong>Track Every World Event.</strong><br>
  自托管的 ARC Raiders 地图事件追踪器。查看当前事件还剩多久，下一场在哪张地图开始。
</p>

<p align="center">
  <a href="#快速开始"><strong>快速开始</strong></a> ·
  <a href="docs/USER_GUIDE.md">玩家指南</a> ·
<a href="https://arc-pulse.lydia0.cn">在线预览</a> ·
  <a href="docs/DEPLOYMENT.md">部署与维护</a> ·
  <a href="docs/API.md">API 文档</a> ·
  <a href="https://github.com/740297616/ARC-Pulse/issues">反馈问题</a>
</p>

<picture>
  <source media="(max-width: 600px)" srcset=".github/assets/map-mobile.webp">
  <img src=".github/assets/map-desktop.webp" alt="ARC Pulse 亚洲服太空港行动地图，显示当前地图条件和结束倒计时" width="100%">
</picture>

<p align="center"><sub>亚洲服 · 太空港　｜　界面示例，排期来自 <a href="https://metaforge.app/">MetaForge</a></sub></p>

## 快速开始

准备好 Git、支持 Linux 容器的 Docker 和 Docker Compose v2.20+。首次构建需要联网，无需在宿主机安装 Node.js、Python 或 PostgreSQL。

默认每 10 分钟向 [MetaForge](https://metaforge.app/) 查询一次各区的事件排期。若需关闭外部采集，请在启动前参照 [`.env.example`](.env.example) 在根目录的 `.env` 中设置 `PULSE_SOURCE=off`。此时各区查询也会停用，已有数据会保留。

```sh
git clone https://github.com/740297616/ARC-Pulse.git
cd ARC-Pulse
docker compose up -d --build
docker compose ps -a
```

打开 [http://127.0.0.1:8188](http://127.0.0.1:8188/)，选择与游戏设置一致的服务器地区。也可以直接进入[亚洲服的太空港](http://127.0.0.1:8188/?region=asia&map=spaceport)，点击条件名称查看起止时间和最近核验时间。

> [!TIP]
> `credentials` 和 `migrate` 是一次性任务，显示 `Exited (0)` 表示成功。首次采集完成前，页面可能暂无排期。若长时间没有数据，运行 `docker compose logs --tail 30 collector` 查看原因。

## 查看排期

**先选服务器地区，再选显示时区。** 欧洲、北美洲、南美洲、亚洲和大洋洲各有独立排期。切换本地时间与 UTC 只改变时间显示。界面支持简体中文和英文，遇到社区译名时可切换到英文核对原名。

| 本机页面 | 用法 |
| --- | --- |
| [行动地图](http://127.0.0.1:8188/) | 在七张地图间切换，查看同时生效的条件、结束倒计时和下一场预告。插画支持缩放和平移，不标注游戏内坐标。 |
| [排期](http://127.0.0.1:8188/timeline) | 在时间线或列表中浏览未来最多 24 小时的已知排期，按地图、条件和等级筛选，复制场次链接。 |
| [历史](http://127.0.0.1:8188/history) | 回看本实例在场次进行期间采集到的排期，核对首次观测时间和修订状态。 |
| [统计](http://127.0.0.1:8188/statistics) | 按条件统计场次，按 UTC 日查看分布。结合采集覆盖率区分缺测和零次。 |
| [来源与限制](http://127.0.0.1:8188/about) | 检查各区最后一次成功采集的时间，了解倒计时何时停止、旧排期何时隐藏。 |

在「排期」页打开**地区对照**，选择另一个地区。两区数据都完整且在有效期内时，页面只列出共同覆盖时段内有差异的场次，方便核对地图、条件和起止时间。

默认部署仅限本机访问。需要更改端口或采集地区时，请查看[配置说明](docs/DEPLOYMENT.md#配置)。要让队友打开分享链接，请按[联网部署指南](docs/DEPLOYMENT.md#联网部署)配置可访问的站点地址。

## 只读 API

通过 `GET /api/v1/catalog` 获取地区和地图代码，再用这些代码查询排期。以下示例最多返回 5 条亚洲服太空港的排期。

```sh
curl "http://127.0.0.1:8188/api/v1/catalog"
curl "http://127.0.0.1:8188/api/v1/schedule?region=asia&map=spaceport&limit=5"
```

查询只读取本机数据库，不会触发上游采集。有关筛选参数、分页和统计口径，请参阅 [API 文档](docs/API.md)和 [OpenAPI 3.1 定义](docs/openapi.json)。

## 开发与验证

[前端](frontend/)使用 Vue 3、TypeScript 和 Vite。Caddy 提供静态页面，并将 `/api/*` 转发给 [FastAPI 服务](backend/pulse/api.py)。[采集器](backend/pulse/collector.py)独立运行，通过 SQLAlchemy 写入 PostgreSQL。Alembic 管理[数据库迁移](backend/migrations/)。

<details>
<summary><strong>后端检查</strong> · 数据库迁移、pytest、Ruff 与 mypy</summary>

在仓库根目录运行。测试使用隔离网络和临时 PostgreSQL 数据库，不访问外部数据源。

```sh
docker compose -f compose.test.yaml up --build --exit-code-from tests
docker compose -f compose.test.yaml run --no-deps --rm tests sh -ec 'ruff check . && ruff format --check . && mypy pulse'
```

</details>

<details>
<summary><strong>前端检查</strong> · API 类型、ESLint、Vitest 与生产构建</summary>

使用 Node.js 22.12+ 和 npm，从仓库根目录开始。

```sh
cd frontend
npm ci
npm run generate:api
git diff --exit-code -- src/api/generated.d.ts
npm run lint
npm test
npm run build
```

</details>

完整检查流程见 [GitHub Actions 配置](.github/workflows/verify.yml)。备份、恢复、升级和故障排查见[部署与维护](docs/DEPLOYMENT.md)。

## 数据来源与声明

ARC Pulse 依据公开排期计算倒计时，不监控游戏对局，也不预测轮换。数据可能延迟或有误，出发前请核对[官方排期](https://arcraiders.com/map-conditions)和游戏内信息。

- **数据过期后**，倒计时停止，页面暂时保留上次公布的起止时间。
- **覆盖不完整时**，空白时段也可能有活动。
- **历史记录**随实例运行逐步积累，提前预告不会自动计入历史。

默认数据由 [MetaForge](https://metaforge.app/) 提供。部署时请保留可见署名和来源链接，对外发布或长期存档前请核对[数据使用规则](https://metaforge.app/api-access)。

ARC Pulse 是独立的非官方社区项目，与 Embark Studios 或 Nexon 无隶属、合作或认可关系。ARC Raiders 及相关商标、游戏内容和知识产权归各自权利人所有。

*ARC Pulse is an independent, unofficial fan-made project. Not affiliated with or endorsed by Embark Studios.*
