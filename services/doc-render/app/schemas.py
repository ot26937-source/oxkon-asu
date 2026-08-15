"""Контракты HTTP-эндпоинтов doc-render.

Внешние имена полей — camelCase (renderKey, s3Key), внутренние — snake_case.
"""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

CAMEL = ConfigDict(populate_by_name=True)


class TemplateRef(BaseModel):
    """Шаблон: бандл в S3 (.zip с main.docx или сам .docx) либо файл в образе."""

    model_config = CAMEL

    s3_bundle: str | None = Field(default=None, alias="s3Bundle")
    local_path: str | None = None


class DatasetRef(BaseModel):
    """Датасет объекта: ключ в S3, локальный файл или тело запроса."""

    model_config = CAMEL

    s3_key: str | None = Field(default=None, alias="s3Key")
    local_path: str | None = None
    inline: dict[str, Any] | None = None

    @model_validator(mode="after")
    def _one_source(self) -> "DatasetRef":
        if sum(source is not None for source in (self.s3_key, self.local_path, self.inline)) != 1:
            raise ValueError("укажите ровно один источник датасета: s3Key, local_path или inline")

        return self


class PhotoRef(BaseModel):
    """Явное разрешение фотоматериала по сквозному номеру из датасета."""

    model_config = CAMEL

    id: int
    s3_key: str | None = Field(default=None, alias="s3Key")
    path: str | None = None

    @model_validator(mode="after")
    def _one_source(self) -> "PhotoRef":
        if (self.s3_key is None) == (self.path is None):
            raise ValueError("у фото укажите ровно один источник: s3Key или path")

        return self


class RenderOptions(BaseModel):
    model_config = CAMEL

    mode: Literal["draft", "final"] = "final"
    pdf: bool = False


class RenderRequest(BaseModel):
    model_config = CAMEL

    # renderKey участвует в ключе артефакта в S3 — только безопасные символы.
    render_key: str = Field(alias="renderKey", pattern=r"^[A-Za-z0-9._:-]{1,128}$")
    template: TemplateRef = TemplateRef()
    dataset: DatasetRef
    photos: list[PhotoRef] = []
    options: RenderOptions = RenderOptions()


class Artifact(BaseModel):
    model_config = CAMEL

    type: Literal["docx", "pdf"]
    s3_key: str = Field(serialization_alias="s3Key")
    sha256: str
    size: int = Field(serialization_alias="bytes")


class TemplateInfo(BaseModel):
    """Идентичность фактически использованного шаблона: чем именно отрендерили."""

    model_config = CAMEL

    sha256: str
    # Ключ бандла в S3 — если рендер шёл по нему, а не по шаблону из образа.
    s3_bundle: str | None = Field(default=None, serialization_alias="s3Bundle")
    path: str | None = None


class RenderResponse(BaseModel):
    model_config = CAMEL

    artifacts: list[Artifact]
    # Необязательное поле: ответы старых манифестов идентичности не содержат.
    template: TemplateInfo | None = None
    warnings: list[str] = []
    cached: bool = False


class ExtractTextRequest(BaseModel):
    """Документ объекта в S3, из которого конвейеру нужен текст."""

    model_config = CAMEL

    s3_key: str = Field(alias="s3Key")
    # Формат определяется по расширению: в S3 ключ обезличен хэшем, имя приходит отдельно.
    file_name: str | None = Field(default=None, alias="fileName")
    max_chars: int = Field(default=200_000, alias="maxChars", ge=1, le=2_000_000)


class ExtractTextResponse(BaseModel):
    model_config = CAMEL

    text: str
    chars: int
    truncated: bool
    format: Literal["docx", "pdf", "txt"]
    pages: int | None = None
    # Плотность текстового слоя pdf: по ней конвейер отличает скан от обычного документа.
    chars_per_page: float | None = Field(default=None, serialization_alias="charsPerPage")


class RasterizePdfRequest(BaseModel):
    """PDF-скан в S3, страницы которого конвейеру нужны картинками."""

    model_config = CAMEL

    s3_key: str = Field(alias="s3Key")
    file_name: str | None = Field(default=None, alias="fileName")
    # Длинная сторона страницы в пикселях: рабочая копия ассета всё равно ужимается до 1600.
    max_side: int = Field(default=1600, alias="maxSide", ge=200, le=4000)


class ValidateRequest(BaseModel):
    model_config = CAMEL

    dataset: dict[str, Any]


class ValidateResponse(BaseModel):
    model_config = CAMEL

    ok: bool
    missing: list[str] = []
    errors: list[str] = []


class Norm(BaseModel):
    """Позиция справочника нормативных документов (NORM_REGISTRY)."""

    model_config = CAMEL

    key: str
    designation: str
    title: str | None = None
