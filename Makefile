# Load .env if it exists, and pass its values to every command.
-include .env
export

MIGRATE   = go run -tags postgres github.com/golang-migrate/migrate/v4/cmd/migrate@v4.18.3
OAPI_GEN  = go run github.com/oapi-codegen/oapi-codegen/v2/cmd/oapi-codegen@v2.4.1
MIGRATIONS = services/api/migrations

.PHONY: setup up down dev api web migrate migrate-down migration admin generate test lint

## First-time setup ----------------------------------------------------------
setup:
	cd services/api && go mod tidy
	pnpm install

## Local services ------------------------------------------------------------
up:
	docker compose -f infra/docker-compose.yml up -d

down:
	docker compose -f infra/docker-compose.yml down

## Run ------------------------------------------------------------------------
dev:
	$(MAKE) -j2 api web

api:
	cd services/api && go run ./cmd/api

web:
	pnpm --filter @mirror/web dev

## Database -------------------------------------------------------------------
migrate:
	$(MIGRATE) -path $(MIGRATIONS) -database "$(DATABASE_URL)" up

migrate-down:
	$(MIGRATE) -path $(MIGRATIONS) -database "$(DATABASE_URL)" down 1

# Usage: make migration name=add_posts
migration:
	$(MIGRATE) create -ext sql -dir $(MIGRATIONS) -seq $(name)

# Usage: make admin email=you@example.com   (add role=user to remove admin rights)
admin:
	cd services/api && go run ./cmd/admin $(email) $(role)

## Code generation from packages/api-spec/openapi.yaml -------------------------
generate:
	cd services/api && $(OAPI_GEN) -config oapi-codegen.yaml ../../packages/api-spec/openapi.yaml
	pnpm --filter @mirror/api-client generate

## Checks ---------------------------------------------------------------------
test:
	cd services/api && go vet ./... && go test ./...
	pnpm -r typecheck

lint:
	cd services/api && gofmt -l . && go vet ./...
	pnpm -r lint
