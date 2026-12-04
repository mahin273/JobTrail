-include .env
export

install:       ; npm ci
up:            ; docker compose up -d db
down:          ; docker compose down
migrate:       ; npm run db:migrate -w backend && npm run db:types -w backend
dev-api:       ; npm run dev -w backend
dev-web:       ; npm run dev -w web
test:          ; npm test --workspaces --if-present -- --run
lint:          ; npm run lint --workspaces --if-present
typecheck:     ; npm run typecheck --workspaces --if-present
check:         ; $(MAKE) lint typecheck test
openapi:       ; npm run openapi -w backend
create-user:   ; npm run cli -w backend -- create-user --email "$(EMAIL)"
reset-password: ; npm run cli -w backend -- reset-password --email "$(EMAIL)"
seed:          ; npm run cli -w backend -- seed-dev
backup:        ; mkdir -p backups && pg_dump --format=custom "$(DATABASE_URL)" -f backups/local-$$(date +%F).dump
e2e:           ; npm run e2e -w web
