"""Объектное хранилище (MinIO/S3): бандлы шаблонов, датасеты, фото, артефакты."""

import hashlib
import json
from functools import lru_cache
from typing import Any

import boto3
from botocore.client import Config
from botocore.exceptions import ClientError

from .config import Settings, get_settings


class StorageError(Exception):
    """Объект недоступен или не существует."""


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


class Storage:
    def __init__(self, settings: Settings) -> None:
        self.bucket = settings.s3_bucket
        self.client = boto3.client(
            "s3",
            endpoint_url=settings.s3_endpoint,
            aws_access_key_id=settings.s3_access_key,
            aws_secret_access_key=settings.s3_secret_key,
            region_name=settings.s3_region,
            # MinIO по адресу без DNS-имён бакета — только path-style.
            config=Config(s3={"addressing_style": "path"}, signature_version="s3v4"),
        )

    def get(self, key: str) -> bytes:
        try:
            return self.client.get_object(Bucket=self.bucket, Key=key)["Body"].read()
        except ClientError as error:
            raise StorageError(f"{key}: {error}") from error

    def get_json(self, key: str) -> Any:
        return json.loads(self.get(key).decode("utf-8"))

    def put(self, key: str, data: bytes, content_type: str) -> None:
        try:
            self.client.put_object(
                Bucket=self.bucket, Key=key, Body=data, ContentType=content_type
            )
        except ClientError as error:
            raise StorageError(f"{key}: {error}") from error

    def put_json(self, key: str, data: Any) -> None:
        payload = json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8")
        self.put(key, payload, "application/json")

    def exists(self, key: str) -> bool:
        try:
            self.client.head_object(Bucket=self.bucket, Key=key)
        except ClientError:
            return False

        return True


@lru_cache
def get_storage() -> Storage:
    return Storage(get_settings())
