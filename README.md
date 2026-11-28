# fiapx-video-service

Serviço de vídeos do **FIAP X Video Processor**: upload pré-assinado (S3), confirm com outbox `video.process`, listagem com cache Redis, download do zip, consumo de `video-status-updates`, jobs de expiração/housekeeping e métricas Prometheus.

Documentação canônica do hackathon: [`docs/`](docs/).

## O que faz

- `POST /videos` — Presigned POST (15 min) → `PENDING_UPLOAD`
- `POST /videos/{id}/confirm` — HEAD no S3 + outbox `video.process` → `QUEUED` (idempotente)
- `GET /videos` / `GET /videos/{id}` — listagem cursor + detalhe (404 cross-user)
- `GET /videos/{id}/download` — GET pré-assinado 5 min; `410` após 7 dias (E-03)
- Consumidor SQS de status (inbox + transição monotônica)
- Jobs horários: expiração 24 h (RF-15) e housekeeping outbox/inbox (E-04/05)
- `GET /metrics` — `videos_uploaded_total`, `videos_processed_total`, `outbox_*`

OpenAPI versionado: [`docs/api/openapi-video.json`](docs/api/openapi-video.json). UI Swagger em `/docs` (fora de `APP_ENV=homolog`).

## Pré-requisitos

- Node 22 + corepack (yarn 4)
- Docker Compose (`make up`: Postgres, Redis, LocalStack, observabilidade)
- `NPM_TOKEN` com `read:packages` para `@dinhogt/fiapx-contracts` (GitHub Packages), se não usar o workspace local

## Como rodar (local)

```bash
cp .env.example .env
make up
corepack enable
yarn install
yarn prisma:migrate:deploy
yarn start
# API em http://localhost:3002  |  Swagger em http://localhost:3002/docs
```

Compose com profile `apps` sobe este serviço junto dos irmãos.

## Variáveis principais

| Variável                                   | Descrição                                                   |
| ------------------------------------------ | ----------------------------------------------------------- |
| `DATABASE_URL`                             | Postgres (`?schema=video`)                                  |
| `REDIS_URL`                                | Cache de listagem (fail-open) e revogação JWT (fail-closed) |
| `JWKS_URL` / `JWT_ISSUER` / `JWT_AUDIENCE` | Validação do access token                                   |
| `S3_BUCKET` / `S3_PUBLIC_ENDPOINT`         | Presigned POST/GET                                          |
| `VIDEO_PROCESS_QUEUE_URL`                  | Destino da outbox                                           |
| `VIDEO_STATUS_QUEUE_URL`                   | Consumo de status                                           |
| `TRUST_GATEWAY_IP`                         | Se `true`, usa `x-client-ip` (S-01)                         |
| `NPM_TOKEN`                                | Leitura do GitHub Packages                                  |

Valores fictícios: [`.env.example`](.env.example).

## Testes e qualidade

```bash
yarn lint
yarn format:check
yarn depcruise
yarn test          # unit
yarn test:int      # integration (compose local ou Testcontainers no CI)
yarn test:cov      # unit + int, gate ≥ 80%
yarn openapi:export
yarn build
bash scripts/security-gate.sh
```

## Links

- Playbook: `docs/execucao/playbook.md` (fase F3)
- ADR-005 (storage), ADR-004 (outbox/inbox), ADR-011 (observabilidade)
- Contrato HTTP: `docs/05-especificacao-tecnica.md` § B1
