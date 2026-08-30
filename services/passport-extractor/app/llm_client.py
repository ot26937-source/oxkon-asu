import json
import re
import time
from typing import Any

import httpx

MARKDOWN_FENCE = re.compile(r"^\s*```(?:json)?\s*\n([\s\S]*?)\n?\s*```\s*$", re.IGNORECASE)

def parse_json_content(content: str) -> Any:
    m = MARKDOWN_FENCE.match(content)
    payload = m.group(1) if m else content
    return json.loads(payload)

class LlmClient:
    def __init__(self, base_url: str, model: str, api_key: str | None, timeout_ms: int):
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.api_key = api_key
        self.timeout = timeout_ms / 1000.0

    async def complete_vision(self, system: str, user: str, images_b64: list[tuple[str,str]]) -> Any:
        messages = [
            {"role": "system", "content": system},
            {"role": "user", "content": self._build_user_content(user, images_b64)}
        ]
        body = {
            "model": self.model,
            "messages": messages,
            "temperature": 0,
            "response_format": {"type": "json_object"}
        }
        headers = {"content-type": "application/json"}
        if self.api_key:
            headers["authorization"] = f"Bearer {self.api_key}"

        last_err = None
        for attempt in range(1, 4):
            try:
                async with httpx.AsyncClient(timeout=self.timeout) as client:
                    resp = await client.post(f"{self.base_url}/chat/completions", headers=headers, json=body)
                    if resp.status_code >= 500:
                        raise RuntimeError(f"LLM server error {resp.status_code}: {resp.text[:500]}")
                    resp.raise_for_status()
                    data = resp.json()
                    content = data["choices"][0]["message"]["content"]
                    return parse_json_content(content)
            except Exception as e:
                last_err = e
                if attempt == 3:
                    raise
                await _sleep(0.5 * (2 ** (attempt - 1)))
        raise last_err  # type: ignore

    def _build_user_content(self, text: str, images_b64: list[tuple[str,str]]):
        if not images_b64:
            return text
        content = [{"type": "text", "text": text}]
        for mime, b64 in images_b64:
            content.append({
                "type": "image_url",
                "image_url": {"url": f"data:{mime};base64,{b64}"}
            })
        return content

async def _sleep(seconds: float):
    import asyncio
    await asyncio.sleep(seconds)
