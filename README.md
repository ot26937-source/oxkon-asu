# OxKon ASU

Система ведения паспорта объекта: загрузка медиаданных (фото, видео, PDF-сканы), LLM-извлечение структурированных данных (дефекты, страницы паспорта, текст документов), сборка датасета объекта и рендер итогового документа (ТЗК).

## Состав

| Каталог | Что это |
|---|---|
| `packages/web` | Next.js фронтенд (шаблон Vuexy MUI, i18n) |
| `packages/api` | NestJS: HTTP API + воркер очередей (TypeORM, BullMQ) |
| `services/doc-render` | Python-сервис рендера документов (FastAPI, docxtpl) |
| `prompts/` | LLM-промпты по версиям: `{name}/{version}.md` |

Инфраструктура (PostgreSQL, Redis, MinIO, doc-render) — в `docker-compose.yml`.

## Быстрый старт

```bash
docker compose up -d          # postgres, redis, minio, doc-render
cp .env.example .env          # заполнить; LLM_API_KEY — в .env.local
pnpm install
pnpm -C packages/api migration:run
pnpm api:dev                  # API :4000, Swagger /api/v1/docs
pnpm dev                      # фронтенд :3000
```

Подробности — в [docs/development.md](docs/development.md).

## Документация

- [docs/development.md](docs/development.md) — руководство по разработке: окружение, запуск, конвейер ingest, промпты, doc-render, тесты
- [docs/media-module.md](docs/media-module.md) — модуль media (ассеты объекта)
