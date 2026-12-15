# Build and run azure-search-mcp.
#   make install   - install dependencies (npm ci)
#   make build     - compile src/ to dist/
#   make dev       - run from source with auto-reload (port 3001)
#   make start     - run the compiled server from dist/
#   make clean     - remove dist/
#   make docker-build / docker-run - build and run the container image
#
# Environment variables are read from .env (needs Node 20.6+ for --env-file).

ENV_FILE ?= .env
IMAGE    ?= azure-search-mcp
PORT     ?= 3001

.PHONY: help install build typecheck dev start clean docker-build docker-run

help:
	@echo "Targets: install build typecheck dev start clean docker-build docker-run"

install:
	npm ci

build: install
	npm run build

typecheck:
	npx tsc --noEmit

dev:
	npx tsx watch --env-file=$(ENV_FILE) src/server.ts

start: build
	node --env-file=$(ENV_FILE) dist/server.js

clean:
	rm -rf dist

docker-build:
	docker build -t $(IMAGE) .

docker-run: docker-build
	docker run --rm -p $(PORT):3001 --env-file $(ENV_FILE) $(IMAGE)
