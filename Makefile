SHELL := bash
COMPOSE := docker compose
PY := $(shell [ -x .venv/bin/python ] && echo .venv/bin/python || command -v python3 || command -v python)
.DEFAULT_GOAL := help

help: ## list targets
	@grep -hE '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*?## "}{printf "  %-14s %s\n",$$1,$$2}'

preflight: ## check docker daemon / ports / disk
	@bash scripts/preflight.sh

up: preflight ## bring up the full stack (incl. Prometheus + Grafana)
	$(COMPOSE) --profile observability up -d --build
	@bash scripts/wait_healthy.sh

up-lite: preflight ## full stack minus the observability profile
	$(COMPOSE) up -d --build
	@bash scripts/wait_healthy.sh

down: ## stop everything, keep volumes
	$(COMPOSE) --profile observability --profile load down

nuke: ## stop everything and delete volumes
	$(COMPOSE) --profile observability --profile load down -v

logs: ## tail logs
	$(COMPOSE) logs -f --tail=100

migrate: ## run alembic migrations in the backend container
	$(COMPOSE) run --rm backend alembic upgrade head

makemigration: ## autogenerate a migration: make makemigration m="msg"
	$(COMPOSE) run --rm backend alembic revision --autogenerate -m "$(m)"

seed: ## load real products + policy docs
	$(COMPOSE) run --rm backend python -m seed.seed

vault-init: ## re-run the vault bootstrap
	$(COMPOSE) run --rm vault-init

opa-test: ## run the OPA policy unit tests (infra/opa/*_test.rego)
	$(COMPOSE) exec -T opa /opa test /policies -v

lint: ## the same lint checks CI runs (needs ruff and node; see .github/workflows/ci.yml)
	ruff check .
	cd frontend && npm run lint && npx tsc --noEmit

smoke: ## run every verify script
	$(PY) scripts/smoke.py

dataset: ## generate the synthetic ML dataset
	$(COMPOSE) run --rm worker python -m ml.generate_dataset

train: ## train + register the behavior risk model
	$(COMPOSE) run --rm worker python -m ml.train

reembed-policy: ## embed the active policy docs into Qdrant
	$(COMPOSE) run --rm worker python -m pipeline.policy_index

sync-prompts: ## push worker/pipeline/prompts/*.md to Langfuse (versioned, UI-editable)
	$(COMPOSE) run --rm worker python -m pipeline.sync_prompts

replay: ## re-run ONE pipeline node for a past run: make replay a="<graph_run_id> <node>"
	$(COMPOSE) run --rm worker python replay.py $(a)

reprocess: ## batch re-review a window of open returns: make reprocess a="--since 2026-08-01 --dry-run"
	$(COMPOSE) run --rm worker python reprocess.py $(a)

mcp-setup: ## configure ContextForge: gateway + per-agent virtual servers
	$(PY) scripts/mcp_setup.py

bifrost-setup: ## register per-agent Bifrost virtual keys (model scope + budget + rate limit)
	$(PY) scripts/bifrost_setup.py

ai-setup: dataset train reembed-policy mcp-setup bifrost-setup sync-prompts ## everything the agent pipeline needs (model, embeddings, gateways, prompts)
	$(COMPOSE) restart worker   # pick up the fresh model + Vault-side ContextForge/Bifrost wiring
	@echo "setup complete (dataset + model + policy index + ContextForge + Bifrost VKs + prompts)"

loadtest: ## ~20x return volume
	$(PY) scripts/loadtest.py

backup: ## pg_dump + qdrant snapshot + minio mirror
	@bash scripts/backup.sh

restore: ## restore from backups/
	@bash scripts/restore.sh

seed-images: ## re-upload seed/images/* over the product photos already in MinIO
	$(COMPOSE) run --rm -e REFRESH_IMAGES=1 backend python -m seed.seed

.PHONY: help preflight up up-lite down nuke logs migrate makemigration seed seed-images vault-init opa-test lint smoke dataset train loadtest backup restore reembed-policy sync-prompts replay reprocess mcp-setup bifrost-setup ai-setup
