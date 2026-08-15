"""HTTP-слой doc-render: /health, /validate, /render."""

import json
import shutil
import tempfile
import zipfile
from functools import lru_cache
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Response
from jsonschema import Draft202012Validator

from .config import get_settings
from .domain.dictionaries import NORM_REGISTRY
from .domain.validation import SCHEMA_PATH, validate_dataset
from .mapper import ImageSlot, build_context
from .pdf_pages import render_pages
from .rendering import RenderError, empty_image_warnings, render_docx
from .schemas import (
    Artifact,
    DatasetRef,
    ExtractTextRequest,
    ExtractTextResponse,
    Norm,
    PhotoRef,
    RasterizePdfRequest,
    RenderRequest,
    RenderResponse,
    TemplateInfo,
    TemplateRef,
    ValidateRequest,
    ValidateResponse,
)
from .storage import Storage, StorageError, get_storage, sha256_hex
from .text_extraction import ExtractionError, UnsupportedFormat, detect_format, extract_text

app = FastAPI(title="doc-render", version="0.1.0")

DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


@app.get("/health")
def health() -> dict[str, str]:
    settings = get_settings()

    return {"status": "ok", "bucket": settings.s3_bucket}


@app.get("/norms", response_model=list[Norm])
def norms() -> list[Norm]:
    """Справочник НД: единственный источник обозначений для текстов заключения."""
    return [
        Norm(key=key, designation=norm["designation"], title=norm["title"])
        for key, norm in NORM_REGISTRY.items()
    ]


@app.post("/validate", response_model=ValidateResponse)
def validate(request: ValidateRequest) -> ValidateResponse:
    """Отчёт о полноте датасета: отсутствующие поля и остальные ошибки."""
    errors = validate_dataset(request.dataset)

    return ValidateResponse(ok=not errors, missing=_missing_paths(request.dataset), errors=errors)


@lru_cache
def _schema_validator() -> Draft202012Validator:
    return Draft202012Validator(json.loads(SCHEMA_PATH.read_text(encoding="utf-8")))


def _missing_paths(dataset: Any) -> list[str]:
    """Пути обязательных полей, которых нет в датасете (проекция для UI)."""
    paths: list[str] = []

    for error in _schema_validator().iter_errors(dataset):
        if error.validator != "required":
            continue

        name = error.message.split("'")[1]
        prefix = ".".join(str(part) for part in error.absolute_path)
        paths.append(f"{prefix}.{name}" if prefix else name)

    return sorted(set(paths))


@app.post("/extract-text", response_model=ExtractTextResponse)
def extract_document_text(
    request: ExtractTextRequest, storage: Storage = Depends(get_storage)
) -> ExtractTextResponse:
    """Текст документа объекта для стадии text конвейера: API сам файл в память не читает."""
    try:
        data = storage.get(request.s3_key)
    except StorageError as error:
        raise HTTPException(
            status_code=422,
            detail={"code": "document_missing", "message": str(error)},
        ) from error

    try:
        text, truncated, pages, document_format, chars_per_page = extract_text(
            data, request.file_name or request.s3_key, request.max_chars
        )
    except UnsupportedFormat as error:
        raise HTTPException(
            status_code=422,
            detail={"code": "unsupported_format", "message": str(error)},
        ) from error
    except ExtractionError as error:
        raise HTTPException(
            status_code=422,
            detail={"code": "extraction_failed", "message": str(error)},
        ) from error

    return ExtractTextResponse(
        text=text,
        chars=len(text),
        truncated=truncated,
        format=document_format,
        pages=pages,
        chars_per_page=chars_per_page,
    )


@app.post("/rasterize-pdf")
def rasterize_pdf(request: RasterizePdfRequest, storage: Storage = Depends(get_storage)) -> Response:
    """Страницы PDF-скана картинками: zip с page-0001.jpg… для vision-ветки конвейера."""
    try:
        data = storage.get(request.s3_key)
    except StorageError as error:
        raise HTTPException(
            status_code=422,
            detail={"code": "document_missing", "message": str(error)},
        ) from error

    name = request.file_name or request.s3_key

    try:
        if detect_format(name) != "pdf":
            raise UnsupportedFormat(f"{name}: растеризуются только .pdf")

        archive = render_pages(data, request.max_side)
    except UnsupportedFormat as error:
        raise HTTPException(
            status_code=422,
            detail={"code": "unsupported_format", "message": str(error)},
        ) from error
    except ExtractionError as error:
        raise HTTPException(
            status_code=422,
            detail={"code": "extraction_failed", "message": str(error)},
        ) from error

    return Response(content=archive, media_type="application/zip")


@app.post("/render", response_model=RenderResponse)
def render(request: RenderRequest, storage: Storage = Depends(get_storage)) -> RenderResponse:
    settings = get_settings()

    if request.options.pdf:
        raise HTTPException(
            status_code=501,
            detail={
                "code": "pdf_unavailable",
                "message": (
                    "экспорт в PDF недоступен: LibreOffice в образ doc-render не установлен; "
                    "запросите артефакт docx или дождитесь этапа с PDF-экспортом"
                ),
            },
        )

    prefix = f"{settings.artifact_prefix}/{request.render_key}"
    manifest_key = f"{prefix}/manifest.json"

    # Идемпотентность: артефакт с этим renderKey уже собран — отдаём как есть.
    if storage.exists(manifest_key):
        manifest = storage.get_json(manifest_key)
        template = manifest.get("template")

        return RenderResponse(
            artifacts=[Artifact(**item) for item in manifest["artifacts"]],
            template=TemplateInfo(**template) if template else None,
            warnings=manifest.get("warnings", []),
            cached=True,
        )

    dataset, base_dir = _load_dataset(request.dataset, storage)
    errors = validate_dataset(dataset)

    if errors:
        raise HTTPException(
            status_code=422,
            detail={"code": "dataset_invalid", "errors": errors},
        )

    try:
        context, warnings = build_context(dataset)
    except (KeyError, TypeError, ValueError) as error:
        raise HTTPException(
            status_code=422,
            detail={"code": "context_error", "message": f"{type(error).__name__}: {error}"},
        ) from error

    resolver = _PhotoResolver(dataset, request.photos, base_dir, storage)

    with tempfile.TemporaryDirectory() as workdir:
        template_path = _template_path(request.template, storage, Path(workdir))
        # Пока реестр шаблонов пуст, рендер идёт файлом из образа: без sha256
        # нигде не записано, каким именно шаблоном собран артефакт.
        template_info = TemplateInfo(
            sha256=sha256_hex(template_path.read_bytes()),
            s3_bundle=request.template.s3_bundle,
            # у бандла путь — временный каталог распаковки, ссылаться на него нечем
            path=None if request.template.s3_bundle else str(template_path),
        )

        try:
            data, render_warnings = render_docx(
                template_path,
                context,
                resolver.load,
                draft=request.options.mode == "draft",
            )
        except RenderError as error:
            raise HTTPException(
                status_code=422,
                detail={"code": "template_error", "message": str(error)},
            ) from error

    empty_images = empty_image_warnings(render_warnings)

    # Чистовик с дырами вместо фотографий — брак: не отдаём и не кэшируем его
    # под renderKey. В черновике пустые слоты допустимы и остаются warning'ами.
    if empty_images and request.options.mode == "final":
        raise HTTPException(
            status_code=422,
            detail={
                "code": "images_missing",
                "message": "не удалось получить изображения: чистовой документ не собран",
                "errors": [*empty_images, *resolver.warnings],
            },
        )

    artifact = Artifact(
        type="docx",
        s3_key=f"{prefix}/tzk.docx",
        sha256=sha256_hex(data),
        size=len(data),
    )
    all_warnings = [*warnings, *render_warnings, *resolver.warnings]

    storage.put(artifact.s3_key, data, DOCX_MIME)
    storage.put_json(
        manifest_key,
        {
            "render_key": request.render_key,
            "mode": request.options.mode,
            "artifacts": [artifact.model_dump()],
            "template": template_info.model_dump(),
            "warnings": all_warnings,
        },
    )

    return RenderResponse(artifacts=[artifact], template=template_info, warnings=all_warnings)


def _load_dataset(ref: DatasetRef, storage: Storage) -> tuple[dict, Path | None]:
    """Датасет и базовый каталог, относительно которого лежат локальные фото."""
    if ref.inline is not None:
        return ref.inline, None

    if ref.local_path is not None:
        path = Path(ref.local_path)

        if not path.is_file():
            raise HTTPException(
                status_code=422,
                detail={"code": "dataset_missing", "message": f"датасет не найден: {path}"},
            )

        return json.loads(path.read_text(encoding="utf-8")), path.parent

    try:
        return storage.get_json(ref.s3_key), None
    except (StorageError, ValueError) as error:
        raise HTTPException(
            status_code=422,
            detail={"code": "dataset_missing", "message": str(error)},
        ) from error


def _template_path(ref: TemplateRef, storage: Storage, workdir: Path) -> Path:
    """Локальный файл шаблона: из образа, из бандла .zip или прямо из .docx в S3."""
    if ref.s3_bundle is None:
        path = Path(ref.local_path or get_settings().template_path)

        if not path.is_file():
            raise HTTPException(
                status_code=422,
                detail={"code": "template_missing", "message": f"шаблон не найден: {path}"},
            )

        return path

    try:
        data = storage.get(ref.s3_bundle)
    except StorageError as error:
        raise HTTPException(
            status_code=422,
            detail={"code": "template_missing", "message": str(error)},
        ) from error

    if not ref.s3_bundle.endswith(".zip"):
        path = workdir / "main.docx"
        path.write_bytes(data)

        return path

    bundle = workdir / "bundle.zip"
    bundle.write_bytes(data)

    with zipfile.ZipFile(bundle) as archive:
        names = [name for name in archive.namelist() if name.endswith("main.docx")]

        if not names:
            raise HTTPException(
                status_code=422,
                detail={"code": "template_missing", "message": "в бандле шаблона нет main.docx"},
            )

        with archive.open(names[0]) as source, (workdir / "main.docx").open("wb") as target:
            shutil.copyfileobj(source, target)

    return workdir / "main.docx"


class _PhotoResolver:
    """Разрешение фотоматериалов: явные ссылки запроса → пути датасета → S3."""

    def __init__(
        self,
        dataset: dict,
        overrides: list[PhotoRef],
        base_dir: Path | None,
        storage: Storage,
    ) -> None:
        self.by_id = {photo["id"]: photo for photo in dataset["photos"]}
        self.by_asset = {photo["asset_id"]: photo for photo in dataset["photos"]}
        self.scans = {
            image["asset_id"]: image
            for appendix in dataset.get("scans", [])
            for image in appendix["images"]
        }
        self.overrides = {ref.id: ref for ref in overrides}
        self.base_dir = base_dir
        self.storage = storage
        self.warnings: list[str] = []

    def load(self, slot: ImageSlot) -> bytes | None:
        photo_id = slot.photo_id

        if photo_id is None:
            photo = self.by_asset.get(slot.asset_id)
            photo_id = photo["id"] if photo else None

        if photo_id is None:
            return self._asset(slot.asset_id)

        override = self.overrides.get(photo_id)

        if override is not None:
            return self._from_s3(override.s3_key) if override.s3_key else self._from_file(override.path)

        photo = self.by_id.get(photo_id)

        if photo is None:
            return None

        if self.base_dir is not None and photo.get("path"):
            return self._from_file(photo["path"])

        return self._from_s3(photo["asset_id"])

    def _asset(self, asset_id: str | None) -> bytes | None:
        """Ассет вне photos[]: скан приложения — из каталога датасета или из S3."""
        scan = self.scans.get(asset_id, {})

        if self.base_dir is not None and scan.get("path"):
            return self._from_file(scan["path"])

        return self._from_s3(asset_id)

    def _from_s3(self, key: str | None) -> bytes | None:
        if not key:
            return None

        try:
            return self.storage.get(key)
        except StorageError as error:
            self.warnings.append(str(error))

            return None

    def _from_file(self, raw_path: str | None) -> bytes | None:
        if not raw_path:
            return None

        path = Path(raw_path)

        if not path.is_absolute():
            if self.base_dir is None:
                self.warnings.append(f"{raw_path}: относительный путь без базового каталога датасета")

                return None

            base = self.base_dir.resolve()
            path = (base / path).resolve()

            if base not in path.parents:
                self.warnings.append(f"{raw_path}: путь вне каталога датасета")

                return None

        if not path.is_file():
            self.warnings.append(f"{raw_path}: файл изображения не найден")

            return None

        return path.read_bytes()
