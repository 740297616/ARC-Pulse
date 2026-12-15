# 部署与维护

## 本机安装

使用支持 Linux 容器的 Docker Desktop 或 Docker Engine，配合 Docker Compose v2.20+。从仓库根目录运行命令。默认无需在宿主机安装 Node、Python 或数据库。首次启动需能拉取容器镜像并从 npm、PyPI 下载锁定依赖。

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps -a
docker compose logs --tail 30 collector
```

进入 [本机站点](http://127.0.0.1:8188/)。初次启动时 `credentials` 在独立具名卷生成随机角色密码。`db` 就绪后 `migrate` 运行 Alembic 并配置最小权限。两个一次性任务正常状态均为退出码 0。常驻服务是 `db`、`api`、`collector` 和 `web`。只读 API 和采集器共用 `migrate` 构建的运行镜像，首次部署和版本更新请构建完整项目。

Caddy 仅发布回环端口，提供 Vue 页面、静态文件及 `/api/*` 代理。数据库、内部健康探针和 API 容器均没有独立宿主机端口。数据存于项目的 `data` 卷，凭据分属 `owner`、`reader`、`writer` 三个卷。不要手工重建单个凭据卷或把凭据写入仓库。

## 配置

按需将 `.env.example` 复制成根目录 `.env` 并修改。保留已存在的配置。改变参数后执行 `docker compose up -d`，修改源码或锁文件后加 `--build`。Shell 中已导出的同名变量会覆盖 `.env`。

| 参数 | 默认 | 说明 |
| --- | --- | --- |
| `PULSE_BIND` | `127.0.0.1` | 本机监听地址 |
| `PULSE_PORT` | `8188` | Caddy 宿主机端口 |
| `PULSE_SOURCE` | `metaforge` | 公开社区排期接口。`off` 禁用外部采集，同时停用各区读接口，保留已有数据 |
| `PULSE_REGIONS` | `europe,north-america,south-america,asia,oceania` | 用逗号分隔，不加空格。可只启用一个或几个地区 |
| `PULSE_INTERVAL` | `600` | 单区检查间隔秒数，范围 300–1800。采集器按 30 秒周期在本地判断哪些地区已到期 |
| `RAW_RETENTION_HOURS` | `0` | 默认只留摘要和规范化数据。取得相应许可后可设为 1–720。正值启用原文写入及到期清理，改回 0 会停止该任务，不会清除既有记录 |

默认适配器使用 [MetaForge](https://metaforge.app/) 的[公开接口](https://metaforge.app/arc-raiders/api)，提供项目标识，按区缓存，遇到限流遵守 `Retry-After`。请保留直接署名链接。对外运营或长期存档前请核对[数据使用规则](https://metaforge.app/api-access)与[来源条款](https://metaforge.app/terms)，确认再展示、历史保存及备份范围。规范化历史默认持续保存在本机，未配置自动清理。按实际存储与授权制定维护周期。

[官方地图条件页面](https://arcraiders.com/map-conditions)可作人工对照。页面解析器只面向已获相应自动访问和再利用许可的环境。此时须显式设置 `PULSE_SOURCE=embark` 与 `EMBARK_PERMISSION=confirmed`。该配置项仅记录操作者的确认。解析器依赖页面中的序列化数据，结构变化、缺区及缺时间会导致整批拒收或部分覆盖。启用前在隔离实例核对各区。默认部署未启用该通道。

## 健康、采集和故障恢复

```sh
docker compose ps -a
docker compose logs --tail 50 migrate api collector web
docker compose exec -T collector python -m pulse.collector --check
docker compose run --rm --no-deps migrate alembic current
docker compose exec -T db psql -U pulse_owner -d pulse -c "SELECT region, outcome, count(*), max(checked_at) FROM acquisitions GROUP BY 1,2 ORDER BY 1,2"
```

- `--check` 仅查本地库，所有启用地区均有新鲜批次时返回 0，停源状态也返回 0。`api` 的 `/health/ready` 检查数据库及迁移版本，来源故障时仍能提供目录和已获准的历史。`web` 检查首页。`docker compose up -d --build --wait --wait-timeout 180` 可用于有外部数据源访问条件的发布验收。
- 需要立即执行到期检查时使用 `docker compose run --rm --no-deps collector python -m pulse.collector --once`。此命令遵守互斥锁、采样间隔与上游退避。不要循环启动。上游返回 429 或指定退避的 503 时应等待。遇到 401/403 时停源并检查访问范围。
- 采集失败或格式漂移不会覆盖上次有效发布。以较早的来源时间和检查时间为基准，新鲜预算为 3 个间隔，最长显示预算为 6 个间隔，两者都受覆盖终点限制。超过期限会停止展示实时时间表。历史不因一次失败而清空。
- 端口被占用时在 `.env` 修改 `PULSE_PORT`。迁移失败时保留数据卷，检查 `migrate` 日志、磁盘和备份，不要绕过迁移启动服务。新实例没有历史记录是正常现象。持续缺失请先查主机时钟、DNS、出站 HTTPS 和采集日志中的 `reason`。
- `docker compose stop collector` 暂停采集。`docker compose start collector` 恢复。完全停源请改 `PULSE_SOURCE=off` 并重新执行 `docker compose up -d`，使 API 同步禁用地区。`docker compose stop` 可暂停整套服务，保留数据。

## 备份与恢复演练

先核对目录可写、备份文件名未被使用。以下示例在容器内生成 PostgreSQL 自定义格式的逻辑备份，再通过 `compose cp` 传出，避免 PowerShell 文本重定向改变二进制内容。每次备份请用不同的日期和序号替换示例文件名。文件包含历史记录，应加密、限制访问并按来源许可保存。

```sh
docker compose exec -T db pg_dump -U pulse_owner -Fc -f /tmp/pulse-20261215-01.dump pulse
docker compose exec -T db pg_restore --list /tmp/pulse-20261215-01.dump
docker compose cp db:/tmp/pulse-20261215-01.dump ./pulse-20261215-01.dump
```

恢复使用**从未用过的独立项目名**和空数据卷。核对 `docker compose ls -a`、`docker volume ls`，确认示例名未被占用。仅启动独立数据库，核对该库为空，随后执行恢复。不要在已有数据的项目中执行恢复。下面不包含删除、覆盖、强制降级或清库参数。

```sh
docker compose -p pulse-recovery-01 up -d --wait db
docker compose -p pulse-recovery-01 exec -T db psql -U pulse_owner -d pulse -c "SELECT tablename FROM pg_tables WHERE schemaname='public'"
docker compose -p pulse-recovery-01 cp ./pulse-20261215-01.dump db:/tmp/restore.dump
docker compose -p pulse-recovery-01 exec -T db pg_restore -U pulse_owner --exit-on-error --single-transaction --no-owner --no-privileges -d pulse /tmp/restore.dump
docker compose -p pulse-recovery-01 run --rm --build migrate
docker compose -p pulse-recovery-01 exec -T db psql -U pulse_owner -d pulse -c "SELECT count(*), max(checked_at) FROM acquisitions"
docker compose -p pulse-recovery-01 stop
```

比对采集次数、场次、最新核验时间和观测数量。恢复时不沿用备份的数据库角色密码和权限，迁移任务会应用新项目的凭据。需要切换到恢复实例时，先停止原采集器，确认端口与来源设置，再将流量指向完成验证的实例。保留原项目用于回退。

## 更新和回退

1. 记录 `git status --short --branch` 和 `git rev-parse HEAD`。有本地修改时先保存工作，确认当前分支和远程目标。制作并验证数据库备份。
2. 在干净的发布工作区执行 `git pull --ff-only`，复核 `.env.example`、依赖和迁移变化。执行 `docker compose config --quiet` 与下方隔离测试。
3. 执行 `docker compose up -d --build`。检查一次性任务退出码、四项健康状态、[地区目录](http://127.0.0.1:8188/api/v1/catalog)、地图和历史。观察一个采集周期，核对各区最近成功时间。
4. 如果需要回退，使用先前记录的版本在独立目录重新构建。仅在旧版与当前数据库兼容时直接换回旧镜像。数据库不兼容时按上面流程恢复到独立新卷并检查，保留已有数据库。首个迁移禁止直接降级。

## 联网部署

本机配置使用回环 HTTP。公网环境需要可控的域名、DNS、主机和证书存储。可将同机的外层 Caddy 作为 TLS 入口，仅代理到本机端口，容器内部继续负责静态资源和 API 路由。将示例域名替换成实际可控域名，外层 Caddy 的数据目录须持久化，确认 80/443 的网络可达性和证书状态。不要向外发布数据库和内部服务端口。

```caddyfile
pulse.example.org {
    reverse_proxy 127.0.0.1:8188
}
```

部署在多个实例时请规划统一调度、分页签名与日志保留策略。默认部署使用一个 API 进程，进程重启后原有分页游标需要从第一页重读。公开服务应配置入口流量限制、资源预算、磁盘与健康告警。对外发布前请核实来源许可并核对署名和时效。

## 自动化测试和开发

```sh
docker compose -f compose.test.yaml up --build --exit-code-from tests
docker compose -f compose.test.yaml run --no-deps --rm tests sh -ec 'ruff check . && ruff format --check . && mypy pulse'
cd frontend
npm ci
npm run generate:api
npm run lint
npm test
npm run build
```

测试栈采用独立内部网络、临时内存数据库和隔离输入，无外部源请求。运行 `npm run dev` 时 Vite 默认代理到 `127.0.0.1:8000`，适用于宿主机单独运行的 API。若使用 Compose 服务，请通过 Caddy 访问已构建的站点。后端本地开发可在 `backend` 目录执行 `uv sync --frozen`，为独立开发数据库配置 `DATABASE_URL`，使用 `postgresql+asyncpg` 连接，执行 `uv run alembic upgrade head` 和 `uv run uvicorn pulse.api:app`。不要使用生产库作为测试库。
