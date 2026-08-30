FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

# Копируем промпты из репозитория
COPY ../prompts ./prompts

ENV LLM_BASE_URL=http://localhost:11434/v1
ENV LLM_MODEL=qwen2.5-vl:7b
ENV PROMPT_PATH=/app/prompts/passport-extractor/1.1.0.md
ENV PORT=8080

EXPOSE 8080

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]
