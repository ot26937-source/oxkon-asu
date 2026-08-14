FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

WORKDIR /srv

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
# схема датасета нужна валидации, шаблон — рендеру до появления реестра шаблонов
COPY data/object-dataset.schema.json ./data/
COPY templates/tzk ./templates/tzk

EXPOSE 8080

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]
