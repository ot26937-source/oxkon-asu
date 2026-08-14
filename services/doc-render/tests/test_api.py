"""HTTP-контракт: /health, /validate, /render (идемпотентность и ошибки)."""

import io

import docx
import pytest
from conftest import GOLDEN_PATH, TEMPLATE_PATH

from app import main


def render_body(**overrides) -> dict:
    body = {
        "renderKey": "test-render-key",
        "template": {"local_path": str(TEMPLATE_PATH)},
        "dataset": {"local_path": str(GOLDEN_PATH)},
        "options": {"mode": "final", "pdf": False},
    }
    body.update(overrides)

    return body


def test_health(client):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_validate_golden_is_complete(client, dataset):
    response = client.post("/validate", json={"dataset": dataset})

    assert response.status_code == 200
    assert response.json() == {"ok": True, "missing": [], "errors": []}


def test_validate_reports_missing_and_errors(client, dataset):
    dataset.pop("photos")
    dataset["constructions"][0].pop("recommendation")

    payload = client.post("/validate", json={"dataset": dataset}).json()

    assert payload["ok"] is False
    assert "photos" in payload["missing"]
    assert "constructions.0.recommendation" in payload["missing"]
    assert payload["errors"]


def test_render_writes_artifact_to_storage(client, storage):
    response = client.post("/render", json=render_body())

    assert response.status_code == 200, response.text
    payload = response.json()
    artifact = payload["artifacts"][0]

    assert payload["cached"] is False
    assert artifact["type"] == "docx"
    assert artifact["s3Key"] == "artifacts/test-render-key/tzk.docx"
    assert artifact["bytes"] > 100_000

    data = storage.objects[artifact["s3Key"]]

    assert len(data) == artifact["bytes"]
    assert docx.Document(io.BytesIO(data))
    assert storage.exists("artifacts/test-render-key/manifest.json")


def test_second_render_with_same_key_is_not_rendered_again(client, storage, monkeypatch):
    first = client.post("/render", json=render_body())

    assert first.status_code == 200

    def fail(*args, **kwargs):
        raise AssertionError("повторный рендер при существующем артефакте")

    monkeypatch.setattr(main, "render_docx", fail)
    second = client.post("/render", json=render_body())

    assert second.status_code == 200
    assert second.json()["cached"] is True
    assert second.json()["artifacts"] == first.json()["artifacts"]


def test_draft_mode_renders_separate_artifact(client, storage):
    response = client.post(
        "/render",
        json=render_body(renderKey="draft-key", options={"mode": "draft", "pdf": False}),
    )

    assert response.status_code == 200
    data = storage.objects["artifacts/draft-key/tzk.docx"]

    assert docx.Document(io.BytesIO(data)).paragraphs[0].text == "ЧЕРНОВИК"


def test_invalid_dataset_returns_422(client, dataset):
    dataset["constructions"][0]["category"] = "unknown_category"

    response = client.post(
        "/render", json=render_body(dataset={"inline": dataset}, renderKey="bad-dataset")
    )

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "dataset_invalid"


def test_broken_photo_reference_returns_422(client, dataset):
    dataset["constructions"][0]["photo_ids"] = [999]

    response = client.post(
        "/render", json=render_body(dataset={"inline": dataset}, renderKey="bad-photo")
    )

    assert response.status_code == 422
    assert "999" in " ".join(response.json()["detail"]["errors"])


def test_final_render_without_images_returns_422_and_is_not_cached(client, storage, dataset):
    # inline-датасет: локальных путей нет, в хранилище нет ни одного ассета.
    response = client.post(
        "/render", json=render_body(dataset={"inline": dataset}, renderKey="no-images")
    )

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "images_missing"
    assert not storage.exists("artifacts/no-images/manifest.json")
    assert not storage.exists("artifacts/no-images/tzk.docx")


def test_draft_render_without_images_succeeds_with_warnings(client, dataset):
    response = client.post(
        "/render",
        json=render_body(
            dataset={"inline": dataset},
            renderKey="no-images-draft",
            options={"mode": "draft", "pdf": False},
        ),
    )

    assert response.status_code == 200
    assert any("изображение не найдено" in item for item in response.json()["warnings"])


def test_template_error_returns_422(client, tmp_path):
    broken = tmp_path / "broken.docx"
    broken.write_bytes(b"not a docx")

    response = client.post(
        "/render",
        json=render_body(renderKey="bad-template", template={"local_path": str(broken)}),
    )

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "template_error"


def test_missing_template_returns_422(client):
    response = client.post(
        "/render",
        json=render_body(renderKey="no-template", template={"local_path": "/nowhere/main.docx"}),
    )

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "template_missing"


def test_pdf_option_reports_clear_error(client):
    response = client.post(
        "/render",
        json=render_body(renderKey="pdf-key", options={"mode": "final", "pdf": True}),
    )

    assert response.status_code == 501
    assert response.json()["detail"]["code"] == "pdf_unavailable"


def test_render_key_is_validated(client):
    response = client.post("/render", json=render_body(renderKey="../../etc/passwd"))

    assert response.status_code == 422


@pytest.mark.parametrize("dataset_ref", [{}, {"s3Key": "a", "inline": {}}])
def test_dataset_source_must_be_single(client, dataset_ref):
    response = client.post("/render", json=render_body(dataset=dataset_ref))

    assert response.status_code == 422
