COMPOSE ?= docker compose
INFRA_SERVICES := postgres redis localstack mailpit alloy prometheus loki tempo grafana

.PHONY: up down logs e2e newman seed-video ps queues

## Sobe infra + observabilidade e espera healthchecks (F1.5)
up:
	$(COMPOSE) up -d --wait $(INFRA_SERVICES)

## Derruba a stack e remove volumes
down:
	$(COMPOSE) down -v --remove-orphans

## Logs contínuos da stack
logs:
	$(COMPOSE) logs -f --tail=200

## Status dos containers
ps:
	$(COMPOSE) ps

## Lista filas no LocalStack (verificação F1.5: 8 filas)
queues:
	$(COMPOSE) exec -T localstack awslocal sqs list-queues

## Newman (F6.3) — requer auth:3001 e video:3002 no ar (compose profile apps ou processos locais).
newman:
	yarn newman

## E2E Cucumber (F6.1). Dependências: preencher `.env.e2e` (ver `.env.e2e.example`).
## Profile apps / TTL curto / worker paralelo ficam pending até as flags E2E_*_READY=1.
e2e: up
	@echo "Verificando infra LocalStack (filas)…"
	@$(COMPOSE) exec -T localstack awslocal sqs list-queues | tee /tmp/fiapx-queues.txt
	@grep -c 'fiapx-local-' /tmp/fiapx-queues.txt | awk '{ if ($$1 < 8) { print "esperava ≥ 8 filas, achou " $$1; exit 1 } }'
	@set -a; [ -f .env.e2e ] && . ./.env.e2e; set +a; \
	yarn e2e

## Copia fixture para o bucket local (uso futuro em demos)
seed-video: up
	$(COMPOSE) exec -T localstack awslocal s3 cp - s3://fiapx-local-videos/raw/seed/sample-5s.mp4 < test/fixtures/sample-5s.mp4
