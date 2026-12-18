.PHONY: dev-back dev-front seed build build-termux test serve-all

dev-back:
	$(MAKE) -C backend run

dev-front:
	npm --prefix frontend run dev

seed:
	$(MAKE) -C backend seed

build:
	npm --prefix frontend run build
	$(MAKE) -C backend build

build-termux:
	npm --prefix frontend run build
	$(MAKE) -C backend build-termux

test:
	$(MAKE) -C backend vet test-race

serve-all:
	TEMPO_STATIC_DIR=frontend/dist TEMPO_DB_PATH=backend/data/tempo.db TEMPO_PUBLIC_ORIGIN=http://127.0.0.1:8080 TEMPO_ALLOWED_ORIGINS=http://127.0.0.1:8080 ./backend/bin/tempo-api
