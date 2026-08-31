# Модуль media

Хранение медиа-ассетов объекта: загрузка, дедупликация, производные изображения, presigned URL'ы. Ассеты являются входными данными ingest-конвейера (классификация, извлечение, кадры видео, страницы pdf).

Код: `packages/api/src/modules/media/`

## Реализовано

### Сущность

`MediaAssetEntity` (таблица `media_assets`, миграция `1786724618615-MediaAssets`):

- `kind` — 7 значений: `unknown`, `photo`, `passport_page`, `video`, `video_frame`, `document`, `pdf_page`
- `status` — `registered` / `processed` / `failed` (+ `error` с текстом)
- уникальный индекс `(buildingId, sha256)` — основа дедупликации
- `originalName`, `folderPath` — имя файла и путь папки внутри объекта
- `s3KeyRaw` / `s3KeyPreview` / `s3KeyWork` — ключи в хранилище
- `width`, `height`, `exif` — заполняются при обработке (exif пока не заполняется, см. ограничения)
- `parentAssetId`, `timecodeMs`, `pageNumber` — для производных ассетов (кадр видео, страница pdf)
- `semanticType` — заполняется LLM-классификатором ingest-конвейера

### Endpoints

| Метод | Путь | Описание |
|---|---|---|
| POST | `/api/v1/objects/:buildingId/assets` | Один файл + поля формы `folderPath`, `kind` |
| POST | `/api/v1/objects/:buildingId/assets/import` | Массив `files[]` + `paths[]` (относительные пути) и/или zip-архивы |
| GET | `/api/v1/objects/:buildingId/assets?kind=&status=` | Список ассетов объекта |
| GET | `/api/v1/assets/:id` | Метаданные + presigned URL'ы (raw, preview) |

Ограничение на файл: 500 МБ. Файлы пишутся во временный каталог (`/tmp/oxkon-uploads`), в память целиком не читаются.

### Хранилище

S3-совместимое (MinIO) через `StorageService` (`packages/api/src/common/storage/`). Схема ключей:

```
raw/<buildingId>/<sha256><ext>      # оригинал
preview/<buildingId>/<sha256>.webp  # ≤512px
work/<buildingId>/<sha256>.jpg      # ≤1600px, quality 85
```

### Дедупликация

- sha256 файла считается до записи в S3; при совпадении `(buildingId, sha256)` ассет не дублируется, возвращается существующий с `deduplicated: true`
- гонка двух параллельных запросов обрабатывается по коду `23505` (unique violation): повторный `findOne` и возврат существующего

### Кодирование имён

- `decodeMultipartName` (`media.helpers.ts`): имя файла из multipart-заголовка приходит в latin1 (busboy), декодируется в UTF-8; строки с кодовыми точками выше 0xFF считаются уже корректными и не трогаются. Декодировать нужно только имя из заголовка, а не склеенный путь — `folderPath` из поля формы уже в UTF-8 (фикс `4cfdcc3`)
- zip (`zip.ts`): имена декодируются по факту, а не по флагу — сначала строгий UTF-8, при неудаче CP866 (Проводник Windows / 7-Zip); Info-ZIP пишет UTF-8 без флага

### Производные изображений

Для изображений (sharp): preview 512px webp и work 1600px jpg, автоповорот по EXIF. Ошибка генерации не роняет загрузку: ассет сохраняется со `status: failed` и текстом ошибки.

### Интеграция с ingest-конвейером

`MediaService.register` используется процессорами `packages/api/src/modules/ingest/processors/`:

- `frames.processor.ts` — кадры видео регистрируются как `video_frame` с `parentAssetId` и `timecodeMs`
- `pages.processor.ts` — страницы pdf регистрируются как `pdf_page` с `parentAssetId` и `pageNumber`

Конвейер читает work-копии (`loadWorkImage` в `ingest/asset-image.ts`).

### Тесты

- e2e: `packages/api/test/e2e/media.e2e.spec.ts` — pg-mem + supertest, импорты папки/zip, дедупликация, presigned URL'ы, кириллические имена
- unit: `media.helpers.spec.ts`, `media.service.spec.ts`, `media-zip.spec.ts`

## Ограничения

- нет DELETE ассета (и очистки объектов из S3)
- нет пагинации в `GET .../assets`
- поле `exif` в сущности есть, но не заполняется (exifr в зависимостях, но не используется)
- валидация `folderPath` — только защита от `..`/`./` в `splitRelativePath`, явной валидации в DTO нет
- лишние элементы `dto.paths` при импорте (больше, чем файлов) молча игнорируются
- фронтенд-страницы для загрузки/просмотра ассетов в `packages/web` нет

## Дальнейшие шаги

Кандидаты (порядок не определён):

1. DELETE ассета + удаление объектов из S3 (учесть производные: кадры/страницы ссылаются на родителя)
2. Заполнение `exif` (exifr уже в зависимостях)
3. Пагинация в `GET .../assets`
4. Явная валидация `folderPath` в DTO
5. Фронтенд: страница загрузки и галерея ассетов объекта
