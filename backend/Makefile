GO ?= /usr/local/go/bin/go
GOTOOLCHAIN ?= local
BIN_DIR := bin

.PHONY: run seed build build-termux test test-race vet tidy backup clean

run:
	GOTOOLCHAIN=$(GOTOOLCHAIN) $(GO) run ./cmd/api

seed:
	GOTOOLCHAIN=$(GOTOOLCHAIN) $(GO) run ./cmd/seed -db ./data/tempo.db -public ./seeddata

build:
	mkdir -p $(BIN_DIR)
	CGO_ENABLED=0 GOTOOLCHAIN=$(GOTOOLCHAIN) $(GO) build -trimpath -ldflags="-s -w" -o $(BIN_DIR)/tempo-api ./cmd/api
	CGO_ENABLED=0 GOTOOLCHAIN=$(GOTOOLCHAIN) $(GO) build -trimpath -ldflags="-s -w" -o $(BIN_DIR)/tempo-seed ./cmd/seed
	CGO_ENABLED=0 GOTOOLCHAIN=$(GOTOOLCHAIN) $(GO) build -trimpath -ldflags="-s -w" -o $(BIN_DIR)/tempo-backup ./cmd/backup

build-termux:
	mkdir -p $(BIN_DIR)
	CGO_ENABLED=0 GOOS=linux GOARCH=arm64 GOTOOLCHAIN=$(GOTOOLCHAIN) $(GO) build -trimpath -ldflags="-s -w" -o $(BIN_DIR)/tempo-api-arm64 ./cmd/api
	CGO_ENABLED=0 GOOS=linux GOARCH=arm64 GOTOOLCHAIN=$(GOTOOLCHAIN) $(GO) build -trimpath -ldflags="-s -w" -o $(BIN_DIR)/tempo-seed-arm64 ./cmd/seed
	CGO_ENABLED=0 GOOS=linux GOARCH=arm64 GOTOOLCHAIN=$(GOTOOLCHAIN) $(GO) build -trimpath -ldflags="-s -w" -o $(BIN_DIR)/tempo-backup-arm64 ./cmd/backup

test:
	GOTOOLCHAIN=$(GOTOOLCHAIN) $(GO) test ./...

test-race:
	GOTOOLCHAIN=$(GOTOOLCHAIN) $(GO) test -race -count=1 ./...

vet:
	GOTOOLCHAIN=$(GOTOOLCHAIN) $(GO) vet ./...

tidy:
	GOTOOLCHAIN=$(GOTOOLCHAIN) $(GO) mod tidy

clean:
	rm -rf $(BIN_DIR)
