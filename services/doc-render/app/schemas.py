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


class RenderResponse(BaseModel):
    model_config = CAMEL

    artifacts: list[Artifact]
    warnings: list[str] = []
    cached: bool = False


class ValidateRequest(BaseModel):
    model_config = CAMEL

    dataset: dict[str, Any]


class ValidateResponse(BaseModel):
    model_config = CAMEL

    ok: bool
    missing: list[str] = []
    errors: list[str] = []
