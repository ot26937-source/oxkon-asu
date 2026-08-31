# Руководство по разработке

OxKon ASU — система ведения паспорта объекта: загрузка медиаданных (фото, видео, PDF-сканы), LLM-извлечение структурированных данных (дефекты, страницы паспорта, текст документов), сборка датасета объекта и рендер итогового документа (ТЗК).

## Структура репозитория

```
packages/
  web/             Next.js фронтенд (шаблон Vuexy MUI, i18n)
  api/             NestJS: HTTP API + воркер очередей (TypeORM, BullMQ)
services/
  doc-render/      Python-сервис рендера документов (FastAPI, docxtpl)
prompts/           LLM-промпты по версиям: {name}/{version}.md
docs/              Документация модулей
docker-compose.yml Инфраструктура: postgres, redis, minio, doc-render
```

## Инфраструктура

| Сервис | Образ | Порты | Назначение |
|---|---|---|---|
| postgres | postgres:16-alpine | 5432 | БД API (TypeORM) |
| redis | redis:7-alpine | 6379 | Очереди BullMQ |
| minio | minio/minio | 9000, 9001 | S3-хранилище ассетов и артефактов; консоль на :9001 |
| doc-render | ./services/doc-render | 8080 | Рендер ТЗК, извлечение текста, растеризация PDF |

`minio-init` при старте создаёт бакет `${S3_BUCKET:-oxkon}`.

```bash
docker compose up -d
# без doc-render (если он запускается локально):
docker compose up -d postgres redis minio
```

## Переменные окружения

- `.env` — несекретная конфигурация (лежит в git, шаблон — `.env.example`)
- `.env.local` — секреты (`LLM_API_KEY`); не отслеживается git и перекрывает `.env` (в API идёт первым в `envFilePath`)

Ключевые переменные:

| Группа | Переменные |
|---|---|
| App | `BASEPATH`, `NEXT_PUBLIC_APP_URL` |
| БД API | `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` |
| БД web (NextAuth) | `DATABASE_URL` (sqlite) |
| S3 | `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET` |
| Очереди | `REDIS_HOST`, `REDIS_PORT`, `ROLE=api\|worker`, `WORKER_CONCURRENCY` |
| LLM (OpenAI-совместимый endpoint) | `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`, `LLM_TIMEOUT_MS` |
| doc-render | `DOC_RENDER_URL`, `DOC_RENDER_PORT` |
| Видео | `FFMPEG_PATH` — опционально; ffmpeg берётся из PATH, пустое значение хуже отсутствующего (перекрывает поиск по PATH) |

## Запуск локально

1. `docker compose up -d`
2. `cp .env.example .env`, заполнить недостающее; `LLM_API_KEY` — в `.env.local`
3. `pnpm install` — postinstall выполняет `prisma generate` и сборку иконок
4. Миграции API: `pnpm -C packages/api migration:run` (TypeORM, `data-source.ts` читает корневой `.env`)
5. API: `pnpm api:dev` → :4000, Swagger на `/api/v1/docs`
6. Воркер: `pnpm api:build && pnpm -C packages/api worker` — ставит `ROLE=worker` сам и поднимает процессоры очередей
7. Фронтенд: `pnpm dev` → :3000

Важно: HTTP-процесс API не запускает процессоры очередей (только роль worker) — для ingest нужны оба процесса.

## API (packages/api)

- глобальный префикс `/api/v1`, Swagger — `http://localhost:4000/api/v1/docs`
- глобальный `ValidationPipe`: `whitelist`, `transform`, `forbidUnknownValues`
- аутентификация пока mock: заголовки `x-user-id`, `x-user-roles`, `x-user-permissions` (`MockAuthMiddleware` на всех роутах)

Модули:

| Модуль | Назначение |
|---|---|
| users, roles, permissions, authz, sessions | RBAC |
| building-passport (+ dictionaries) | паспорт объекта и справочники |
| media | хранение ассетов — см. `docs/media-module.md` |
| organizations | справочник организаций (пока без связей; в перспективе — contractor/customer датасета ТЗК) |
| ingest | конвейер извлечения данных |
| dataset | сборка датасета объекта |
| documents | шаблоны и задачи рендера |
| drafting | LLM-черновики текстов разделов |

БД: PostgreSQL + TypeORM. Сущности — `modules/*/entities/`, миграции — `src/migrations/`.

```bash
pnpm -C packages/api migration:generate   # после изменения сущностей
pnpm -C packages/api migration:run
pnpm -C packages/api migration:revert
pnpm -C packages/api migration:show
```

## Ingest-конвейер

Стадии (`INGEST_STAGES` в `ingest.constants.ts`): `preprocess → classify → extract → passport → frames → text → pages`. Каждая стадия — очередь BullMQ `ingest.<stage>` и процессор в `modules/ingest/processors/`.

- идемпотентность: ID джоба = `assetId|stage|PIPELINE_VERSION|promptVersion`; повторная постановка той же работы схлопывается
- `PIPELINE_VERSION` двигают только при смене семантики уже пройденных стадий (добавление веток для новых видов файлов её не двигает — иначе переплата LLM за повторный разбор)
- версии промптов зафиксированы в `STAGE_PROMPT`, `CRITIC_PROMPT` (ingest) и `SECTION_WRITER_PROMPT` (drafting)
- LLM-клиент: `common/llm/llm.client.ts` — OpenAI-совместимый chat, мультимодальные сообщения (base64-картинки), JSON-ответы с повтором при не-JSON; лог каждого вызова пишется в MinIO
- ветка видео: кадры через ffmpeg (`FFMPEG_PATH`); ветка PDF: растеризация страниц — doc-render `/rasterize-pdf`, текст — `/extract-text`

## LLM-промпты

`prompts/{name}/{version}.md` — неизменяемые версии; весь файл — системный промпт. Загружаются `PromptRegistry` (`common/llm/prompt.registry.ts`) из корня репозитория (ищет каталог вверх, работает и из `src`, и из `dist`).

| Промпт | Где используется |
|---|---|
| media-classifier 1.1.0 | стадия classify |
| defect-extractor 1.1.0 | стадия extract |
| passport-extractor 1.1.0 | стадия passport |
| text-structurer 1.3.0 | стадия text |
| dataset-critic 1.0.0 | самопроверка датасета (runCritic) |
| section-writer 1.0.0 | drafting — черновики разделов |

Обновление промпта: добавить `prompts/{name}/{новая-версия}.md` и поднять версию в соответствующей константе. ID джоба меняется только по версии промпта своей стадии — пересчитается лишь затронутая стадия, остальное не тронется.

## doc-render (services/doc-render)

FastAPI-сервис, порт 8080:

| Метод | Путь | Описание |
|---|---|---|
| GET | `/health` | здоровье + бакет |
| GET | `/norms` | справочник НД — единственный источник обозначений для текстов заключения |
| POST | `/validate` | отчёт о полноте датасета (jsonschema, `data/object-dataset.schema.json`) |
| POST | `/extract-text` | текст документа из S3 (стадия text конвейера) |
| POST | `/rasterize-pdf` | страницы PDF-скана zip'ом с jpg (vision-ветка) |
| POST | `/render` | рендер ТЗК: docx-шаблон + датасет + фото → артефакт в S3 |

- идемпотентность по `renderKey`: манифест `{artifact_prefix}/{renderKey}/manifest.json`; повторный запрос возвращает `cached: true`
- режимы draft/final: чистовик с пустыми фотослотами — 422 `images_missing`, не отдаётся и не кэшируется; в черновике пустые слоты остаются warning'ами
- разрешение фото: явные ссылки запроса → пути датасета (относительно каталога датасета) → S3 по `asset_id`

Локальный запуск (вместо контейнера из compose):

```bash
cd services/doc-render
pip install -r requirements.txt
S3_ENDPOINT=http://localhost:9000 S3_ACCESS_KEY=minioadmin S3_SECRET_KEY=minioadmin S3_BUCKET=oxkon \
  python -m uvicorn app.main:app --port 8080
```

## Фронтенд (packages/web)

Next.js 16 + MUI 7 на шаблоне Vuexy admin; i18n — `src/data/dictionaries/`, состояние — Redux Toolkit. Пока в основном шаблонные страницы, прикладная логика живёт в API.

- аутентификация web (NextAuth) — Prisma + SQLite: `src/prisma/schema.prisma`, `dev.db`; отдельна от PostgreSQL API
- команды (из корня, через dotenv): `pnpm dev`, `pnpm build`, `pnpm start`

## Тесты

| Что | Команда | Примечания |
|---|---|---|
| API unit | `pnpm -C packages/api test:unit` | jest |
| API integration | `pnpm -C packages/api test:integration` | runInBand |
| API e2e | `pnpm -C packages/api test:e2e` | pg-mem + supertest, реальный PG не нужен |
| doc-render | `pytest services/doc-render/tests` | golden-документы в `data/golden` и `tests/golden` |
| web e2e | `pnpm test:e2e` | Playwright; `webServer` сам поднимает `api:dev` и `dev` |

## Стиль кода

- ESLint: `pnpm lint`, `pnpm lint:fix`
- Prettier: `pnpm format` (только `packages/web/src`)
- Stylelint — CSS
- конфигурация: `.eslintrc.js`, `.prettierrc.json`, `.stylelintrc.json`, `.editorconfig`

## Шпаргалка команд корня

| Команда | Что делает |
|---|---|
| `pnpm dev` / `build` / `start` | фронтенд (:3000) |
| `pnpm api:dev` / `api:build` / `api:start` | NestJS API (:4000) |
| `pnpm -C packages/api worker` | воркер очередей (после `api:build`) |
| `pnpm migrate` | Prisma-миграции web (NextAuth, sqlite) — не БД API |
| `pnpm lint` / `lint:fix` / `format` | стиль |
| `pnpm test:e2e` | Playwright e2e |
