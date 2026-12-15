# ARC Pulse

**Track Every World Event.**

ARC Pulse 是一款面向 ARC Raiders 玩家的独立地图条件追踪工具。选择游戏服务器地区，查看正在进行的排期、下一场条件和剩余时间，再用时间线规划接下来的行动。界面支持简体中文和 English，时间可在浏览器本地时区与 UTC 之间切换。

![Spaceport 原创目的地插画](frontend/public/maps/spaceport.svg)

## 在本机启动

使用带 Compose 的 Docker Desktop 或 Docker Engine。默认从 [MetaForge](https://metaforge.app/) 社区 API 读取五区排期，保存在本机 PostgreSQL。首次启动需要联网下载依赖和镜像。要禁用外部数据采集，请先按[部署与维护](docs/DEPLOYMENT.md)配置 `PULSE_SOURCE=off`。

```sh
git clone -b codex/arc-pulse-app https://github.com/740297616/ARC-Pulse.git
cd ARC-Pulse
docker compose up -d --build
docker compose ps
```

打开 [ARC Pulse](http://127.0.0.1:8188)。首次成功采集之前会显示暂无可核验排期。Caddy 在回环地址提供网页及同源 API。PostgreSQL 和 API 均无宿主机端口。

## 可以查看什么

| 入口 | 功能 |
| --- | --- |
| [行动地图](http://127.0.0.1:8188/) | 五个独立地区、七张原创场景，查看同图并发条件、倒计时和下一次变化。可放大、拖动插画和切换目的地 |
| [排期](http://127.0.0.1:8188/timeline) | 浏览来源覆盖范围内未来最多 24 小时的排期。按地图、条件和等级筛选，在时间线与列表间切换，复制事件链接 |
| [历史](http://127.0.0.1:8188/history) | 检索本实例在场次时段内实际读到的排期，查看首次观测时间、来源和修订状态 |
| [统计](http://127.0.0.1:8188/statistics) | 按条件和 UTC 日统计观测场次。显示采集覆盖率，缺测与零次分开处理 |
| [来源与限制](http://127.0.0.1:8188/about) | 查看各区最后成功时间和时效说明，交叉核对[官方排期](https://arcraiders.com/map-conditions) |

各区独立采集。场景插画仅用于辨识目的地，不提供游戏内坐标。历史随实例运行逐步积累。服务不会将提前预告回填成历史，也无法确认任何单局中实际发生的活动。数据可能因源站缓存、修订或网络故障延迟。

## 文档和验证

- [玩家指南](docs/USER_GUIDE.md) · [部署、备份、升级与故障处理](docs/DEPLOYMENT.md)
- [只读 API](docs/API.md) · [OpenAPI 3.1](docs/openapi.json)
- Vue 3、TypeScript、Vite、FastAPI、SQLAlchemy、PostgreSQL、Alembic。采集器独立运行，通过 HTTPX 获取数据，由 APScheduler 调度。生产前端由 Caddy 托管。

以下命令在独立临时 PostgreSQL 环境运行服务器测试。前端开发使用 Node.js 22.12+ 和 npm。

```sh
docker compose -f compose.test.yaml up --build --exit-code-from tests
cd frontend
npm ci
npm run generate:api
npm run lint
npm test
npm run build
```

## 声明与署名

ARC Pulse is an independent, unofficial fan-made project. Not affiliated with or endorsed by Embark Studios.

ARC Pulse 是独立社区项目，与 Embark Studios 无隶属、合作或认可关系。ARC Raiders 及相关商标和知识产权归各自权利人所有。公开网络数据仅供参考，可能延迟或有误。默认数据由 [MetaForge](https://metaforge.app/) 提供，部署时请保留可见署名及来源链接。
