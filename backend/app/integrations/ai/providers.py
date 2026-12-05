from abc import ABC, abstractmethod
import asyncio
from collections import defaultdict, deque
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import json
import logging
import re
import time
from typing import Any, Deque, Dict, List, Optional, Type
import httpx
from pydantic import BaseModel, Field

from app.core.config import settings

logger = logging.getLogger("studentpulse.ai")

MAX_AI_INPUT_CHARS = 4000


class AIResponse(BaseModel):
    provider: str
    model: str
    status: str  # Includes provider-specific auth, permission, and rate-limit failures.
    data: Optional[Dict[str, Any]] = None
    text: Optional[str] = None
    prompt_tokens: Optional[int] = None
    completion_tokens: Optional[int] = None
    latency_ms: Optional[int] = None
    http_status: Optional[int] = None
    error_message: Optional[str] = None


class InterviewDimensionsSchema(BaseModel):
    technical_correctness: float = Field(ge=0, le=100)
    conceptual_understanding: float = Field(ge=0, le=100)
    clarity_of_explanation: float = Field(ge=0, le=100)
    problem_solving_approach: float = Field(ge=0, le=100)
    communication_quality: float = Field(ge=0, le=100)


class InterviewEvaluationSchema(BaseModel):
    overall_evaluation: str = Field(min_length=5)
    evaluation_dimensions: InterviewDimensionsSchema
    strengths: List[str] = Field(min_length=1, max_length=6)
    weaknesses: List[str] = Field(min_length=1, max_length=6)
    missing_concepts: List[str] = Field(default_factory=list, max_length=8)
    improved_sample_answer: str = Field(min_length=10)
    learning_recommendations: List[str] = Field(min_length=1, max_length=6)


class GeminiInsightItemSchema(BaseModel):
    title: str = Field(min_length=3, max_length=180)
    type: str = Field(default="Skill Gap")
    explanation: str = Field(min_length=10)
    supporting_evidence: List[str] = Field(min_length=1, max_length=6)
    confidence_level: str = Field(pattern="^(High|Medium|Low)$")
    priority: str = Field(pattern="^(High|Medium|Low)$")
    expected_outcome: str = Field(min_length=5)
    suggested_next_action: str = Field(min_length=5)


class InsightsResponseSchema(BaseModel):
    recommendations: List[GeminiInsightItemSchema] = Field(min_length=1, max_length=6)


# Preserve the existing schema import names for integrations that still use them.
GeminiInterviewEvaluationSchema = InterviewEvaluationSchema
GeminiInsightsResponseSchema = InsightsResponseSchema


def sanitize_ai_input(text: str, max_chars: int = MAX_AI_INPUT_CHARS) -> str:
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", " ", (text or "").strip())
    return cleaned[:max_chars]


def _redact_secrets(msg: str) -> str:
    if settings.GROQ_API_KEY and settings.GROQ_API_KEY in msg:
        msg = msg.replace(settings.GROQ_API_KEY, "[REDACTED]")
    if settings.GEMINI_API_KEY and settings.GEMINI_API_KEY in msg:
        msg = msg.replace(settings.GEMINI_API_KEY, "[REDACTED]")
    if settings.HUGGINGFACE_API_KEY and settings.HUGGINGFACE_API_KEY in msg:
        msg = msg.replace(settings.HUGGINGFACE_API_KEY, "[REDACTED]")
    return msg


class UserAIRateLimiter:
    def __init__(self, limit_per_minute: int) -> None:
        self.limit = limit_per_minute
        self._hits: Dict[int, Deque[float]] = defaultdict(deque)

    def allow(self, user_id: int) -> bool:
        now = time.monotonic()
        q = self._hits[user_id]
        while q and now - q[0] > 60.0:
            q.popleft()
        if len(q) >= self.limit:
            return False
        q.append(now)
        return True


ai_rate_limiter = UserAIRateLimiter(settings.AI_RATE_LIMIT_PER_MINUTE)


class AIProvider(ABC):
    name: str

    @abstractmethod
    def is_configured(self) -> bool:
        ...

    @abstractmethod
    async def health_check(self) -> Dict[str, Any]:
        ...

    @abstractmethod
    async def generate_text(self, system_prompt: str, user_prompt: str) -> AIResponse:
        ...

    @abstractmethod
    async def generate_structured_output(
        self,
        system_prompt: str,
        user_prompt: str,
        schema_cls: Type[BaseModel],
    ) -> AIResponse:
        ...


class GeminiProvider(AIProvider):
    name = "gemini"

    def is_configured(self) -> bool:
        return bool(settings.GEMINI_API_KEY and settings.GEMINI_API_KEY.strip())

    async def health_check(self) -> Dict[str, Any]:
        return {
            "provider": self.name,
            "configured": self.is_configured(),
            "model": settings.GEMINI_MODEL,
        }

    async def _post_with_retries(self, payload: Dict[str, Any]) -> tuple[Dict[str, Any], int]:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.GEMINI_MODEL}:generateContent"
        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": settings.GEMINI_API_KEY,
        }
        attempts = max(1, settings.AI_MAX_RETRIES + 1)
        last_exc: Optional[Exception] = None

        async with httpx.AsyncClient(timeout=settings.AI_REQUEST_TIMEOUT_SECONDS) as client:
            for attempt in range(attempts):
                try:
                    resp = await client.post(url, headers=headers, json=payload)
                    if resp.status_code in (429, 500, 502, 503, 504) and attempt < attempts - 1:
                        await asyncio.sleep(0.4 * (2**attempt))
                        continue
                    resp.raise_for_status()
                    return resp.json()
                except (httpx.TimeoutException, httpx.RequestError) as exc:
                    last_exc = exc
                    if attempt < attempts - 1:
                        await asyncio.sleep(0.4 * (2**attempt))
                        continue
                    raise
                except httpx.HTTPStatusError:
                    raise
        if last_exc:
            raise last_exc
        raise RuntimeError("Gemini request failed unexpectedly")

    def _map_exception(self, exc: Exception, start: float) -> AIResponse:
        latency = int((time.monotonic() - start) * 1000)
        if isinstance(exc, httpx.TimeoutException):
            return AIResponse(
                provider=self.name,
                model=settings.GEMINI_MODEL,
                status="timeout",
                error_message="Gemini request timed out.",
                latency_ms=latency,
            )
        if isinstance(exc, httpx.HTTPStatusError):
            code = exc.response.status_code
            if code == 429:
                return AIResponse(
                    provider=self.name,
                    model=settings.GEMINI_MODEL,
                    status="rate_limited",
                    error_message="Gemini rate limit reached (HTTP 429).",
                    latency_ms=latency,
                )
            if code in (500, 502, 503, 504):
                return AIResponse(
                    provider=self.name,
                    model=settings.GEMINI_MODEL,
                    status="unavailable",
                    error_message=f"Gemini service unavailable (HTTP {code}).",
                    latency_ms=latency,
                )
            return AIResponse(
                provider=self.name,
                model=settings.GEMINI_MODEL,
                status="error",
                error_message=f"Gemini API rejected request (HTTP {code}).",
                latency_ms=latency,
            )
        if isinstance(exc, httpx.RequestError):
            return AIResponse(
                provider=self.name,
                model=settings.GEMINI_MODEL,
                status="unavailable",
                error_message="Network error communicating with Gemini API.",
                latency_ms=latency,
            )
        return AIResponse(
            provider=self.name,
            model=settings.GEMINI_MODEL,
            status="invalid_response",
            error_message=_redact_secrets(str(exc)),
            latency_ms=latency,
        )

    async def generate_text(self, system_prompt: str, user_prompt: str) -> AIResponse:
        if not self.is_configured():
            return AIResponse(
                provider=self.name,
                model=settings.GEMINI_MODEL,
                status="unconfigured",
                error_message="GEMINI_API_KEY is not configured on the backend.",
            )
        start = time.monotonic()
        payload = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {"temperature": 0.3},
        }
        try:
            body = await self._post_with_retries(payload)
            text = body["candidates"][0]["content"]["parts"][0]["text"]
            usage = body.get("usageMetadata", {})
            return AIResponse(
                provider=self.name,
                model=settings.GEMINI_MODEL,
                status="ok",
                text=text,
                prompt_tokens=usage.get("promptTokenCount"),
                completion_tokens=usage.get("candidatesTokenCount"),
                latency_ms=int((time.monotonic() - start) * 1000),
            )
        except Exception as exc:
            logger.warning("Gemini generate_text failed: %s", _redact_secrets(type(exc).__name__))
            return self._map_exception(exc, start)

    async def generate_structured_output(
        self,
        system_prompt: str,
        user_prompt: str,
        schema_cls: Type[BaseModel],
    ) -> AIResponse:
        if not self.is_configured():
            return AIResponse(
                provider=self.name,
                model=settings.GEMINI_MODEL,
                status="unconfigured",
                error_message="GEMINI_API_KEY is not configured on the backend.",
            )
        start = time.monotonic()
        payload = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "temperature": 0.2,
                "responseMimeType": "application/json",
            },
        }
        try:
            body = await self._post_with_retries(payload)
            raw_text = body["candidates"][0]["content"]["parts"][0]["text"]
            # Strip accidental markdown code fences if present
            cleaned = raw_text.strip()
            if cleaned.startswith("```"):
                cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.DOTALL).strip()
            validated = schema_cls.model_validate_json(cleaned)
            usage = body.get("usageMetadata", {})
            return AIResponse(
                provider=self.name,
                model=settings.GEMINI_MODEL,
                status="ok",
                data=validated.model_dump(),
                prompt_tokens=usage.get("promptTokenCount"),
                completion_tokens=usage.get("candidatesTokenCount"),
                latency_ms=int((time.monotonic() - start) * 1000),
            )
        except Exception as exc:
            logger.warning("Gemini generate_structured_output failed: %s", _redact_secrets(type(exc).__name__))
            return self._map_exception(exc, start)


class GroqProvider(AIProvider):
    name = "groq"
    base_url = "https://api.groq.com/openai/v1/chat/completions"

    def is_configured(self) -> bool:
        return bool(settings.GROQ_API_KEY and settings.GROQ_API_KEY.strip())

    async def health_check(self) -> Dict[str, Any]:
        return {
            "provider": self.name,
            "configured": self.is_configured(),
            "model": settings.GROQ_MODEL,
        }

    @staticmethod
    def _retry_after_seconds(headers: httpx.Headers) -> Optional[float]:
        raw = headers.get("retry-after")
        if raw:
            try:
                return max(0.0, float(raw))
            except ValueError:
                try:
                    retry_at = parsedate_to_datetime(raw)
                    if retry_at.tzinfo is None:
                        retry_at = retry_at.replace(tzinfo=timezone.utc)
                    return max(0.0, (retry_at - datetime.now(timezone.utc)).total_seconds())
                except (TypeError, ValueError, OverflowError):
                    pass

        for header in ("x-ratelimit-reset-tokens", "x-ratelimit-reset-requests"):
            raw = headers.get(header)
            if not raw:
                continue
            try:
                return max(0.0, float(raw.rstrip("s")))
            except ValueError:
                parts = re.fullmatch(
                    r"(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?",
                    raw.strip(),
                )
                if parts:
                    hours, minutes, seconds = parts.groups()
                    return (
                        int(hours or 0) * 3600
                        + int(minutes or 0) * 60
                        + float(seconds or 0)
                    )
        return None

    async def _post_with_retries(self, payload: Dict[str, Any]) -> tuple[Dict[str, Any], int]:
        attempts = min(3, max(1, settings.AI_MAX_RETRIES + 1))
        timeout = max(0.1, settings.AI_REQUEST_TIMEOUT_SECONDS)
        deadline = time.monotonic() + timeout * attempts
        headers = {
            "Authorization": f"Bearer {settings.GROQ_API_KEY}",
            "Content-Type": "application/json",
        }

        async with httpx.AsyncClient(timeout=timeout) as client:
            for attempt in range(attempts):
                try:
                    response = await client.post(self.base_url, headers=headers, json=payload)
                    if (
                        response.status_code == 429 or 500 <= response.status_code <= 599
                    ) and attempt < attempts - 1:
                        delay = self._retry_after_seconds(response.headers)
                        if delay is None:
                            delay = 0.4 * (2**attempt)
                        remaining = deadline - time.monotonic()
                        if delay < remaining:
                            await asyncio.sleep(delay)
                            continue
                    response.raise_for_status()
                    body = response.json()
                    if not isinstance(body, dict):
                        raise ValueError("Groq returned a non-object response.")
                    return body, response.status_code
                except (httpx.TimeoutException, httpx.RequestError):
                    remaining = deadline - time.monotonic()
                    delay = 0.4 * (2**attempt)
                    if attempt < attempts - 1 and delay < remaining:
                        await asyncio.sleep(delay)
                        continue
                    raise
        raise RuntimeError("Groq request failed unexpectedly.")

    @staticmethod
    def _extract_completion(body: Dict[str, Any]) -> tuple[str, Dict[str, Any]]:
        choices = body.get("choices")
        if not isinstance(choices, list) or not choices:
            raise ValueError("Groq response did not contain a completion.")
        message = choices[0].get("message") if isinstance(choices[0], dict) else None
        content = message.get("content") if isinstance(message, dict) else None
        if not isinstance(content, str) or not content.strip():
            raise ValueError("Groq response contained no text completion.")
        usage = body.get("usage")
        return content, usage if isinstance(usage, dict) else {}

    def _map_exception(self, exc: Exception, start: float) -> AIResponse:
        latency = int((time.monotonic() - start) * 1000)
        if isinstance(exc, httpx.TimeoutException):
            return AIResponse(
                provider=self.name,
                model=settings.GROQ_MODEL,
                status="timeout",
                error_message="Groq request timed out.",
                latency_ms=latency,
            )
        if isinstance(exc, httpx.HTTPStatusError):
            code = exc.response.status_code
            if code == 401:
                status, message = "authentication_error", "Groq authentication failed (HTTP 401)."
            elif code == 403:
                status, message = "permission_error", "Groq denied access to this model (HTTP 403)."
            elif code == 429:
                status, message = "rate_limited", "Groq rate limit reached (HTTP 429)."
            elif 500 <= code <= 599:
                status, message = "unavailable", f"Groq service unavailable (HTTP {code})."
            else:
                status, message = "error", f"Groq API rejected request (HTTP {code})."
            return AIResponse(
                provider=self.name,
                model=settings.GROQ_MODEL,
                status=status,
                error_message=message,
                latency_ms=latency,
                http_status=code,
            )
        if isinstance(exc, httpx.RequestError):
            return AIResponse(
                provider=self.name,
                model=settings.GROQ_MODEL,
                status="unavailable",
                error_message="Network error communicating with Groq API.",
                latency_ms=latency,
            )
        if isinstance(exc, ValueError):
            return AIResponse(
                provider=self.name,
                model=settings.GROQ_MODEL,
                status="invalid_response",
                error_message="Groq returned an invalid completion response.",
                latency_ms=latency,
            )
        return AIResponse(
            provider=self.name,
            model=settings.GROQ_MODEL,
            status="error",
            error_message="Groq request failed.",
            latency_ms=latency,
        )

    async def generate_text(self, system_prompt: str, user_prompt: str) -> AIResponse:
        if not self.is_configured():
            return AIResponse(
                provider=self.name,
                model=settings.GROQ_MODEL,
                status="unconfigured",
                error_message="GROQ_API_KEY is not configured on the backend.",
            )
        start = time.monotonic()
        payload = {
            "model": settings.GROQ_MODEL,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": 0.3,
        }
        try:
            body, http_status = await self._post_with_retries(payload)
            text, usage = self._extract_completion(body)
            return AIResponse(
                provider=self.name,
                model=settings.GROQ_MODEL,
                status="ok",
                text=text,
                prompt_tokens=usage.get("prompt_tokens"),
                completion_tokens=usage.get("completion_tokens"),
                latency_ms=int((time.monotonic() - start) * 1000),
                http_status=http_status,
            )
        except Exception as exc:
            logger.warning("Groq generate_text failed: %s", type(exc).__name__)
            return self._map_exception(exc, start)

    async def generate_structured_output(
        self,
        system_prompt: str,
        user_prompt: str,
        schema_cls: Type[BaseModel],
    ) -> AIResponse:
        if not self.is_configured():
            return AIResponse(
                provider=self.name,
                model=settings.GROQ_MODEL,
                status="unconfigured",
                error_message="GROQ_API_KEY is not configured on the backend.",
            )
        start = time.monotonic()
        schema_prompt = (
            f"{system_prompt}\nReturn only valid JSON matching this schema:\n"
            f"{json.dumps(schema_cls.model_json_schema(), ensure_ascii=False)}"
        )
        payload = {
            "model": settings.GROQ_MODEL,
            "messages": [
                {"role": "system", "content": schema_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": 0.2,
        }
        try:
            body, http_status = await self._post_with_retries(payload)
            text, usage = self._extract_completion(body)
            cleaned = text.strip()
            if cleaned.startswith("```"):
                cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.DOTALL).strip()
            validated = schema_cls.model_validate_json(cleaned)
            return AIResponse(
                provider=self.name,
                model=settings.GROQ_MODEL,
                status="ok",
                data=validated.model_dump(),
                prompt_tokens=usage.get("prompt_tokens"),
                completion_tokens=usage.get("completion_tokens"),
                latency_ms=int((time.monotonic() - start) * 1000),
                http_status=http_status,
            )
        except Exception as exc:
            logger.warning("Groq generate_structured_output failed: %s", type(exc).__name__)
            return self._map_exception(exc, start)


class HuggingFaceProvider(AIProvider):
    name = "huggingface"

    def is_configured(self) -> bool:
        return bool(settings.HUGGINGFACE_API_KEY and settings.HUGGINGFACE_API_KEY.strip())

    async def health_check(self) -> Dict[str, Any]:
        return {
            "provider": self.name,
            "configured": self.is_configured(),
            "model": settings.HUGGINGFACE_MODEL,
        }

    async def generate_text(self, system_prompt: str, user_prompt: str) -> AIResponse:
        if not self.is_configured():
            return AIResponse(
                provider=self.name,
                model=settings.HUGGINGFACE_MODEL,
                status="unconfigured",
                error_message="HUGGINGFACE_API_KEY is not configured on the backend.",
            )
        start = time.monotonic()
        url = f"https://api-inference.huggingface.co/models/{settings.HUGGINGFACE_MODEL}"
        headers = {"Authorization": f"Bearer {settings.HUGGINGFACE_API_KEY}"}
        prompt = f"System: {system_prompt}\nUser: {user_prompt}\nAssistant:"
        try:
            async with httpx.AsyncClient(timeout=settings.AI_REQUEST_TIMEOUT_SECONDS) as client:
                resp = await client.post(url, headers=headers, json={"inputs": prompt, "parameters": {"max_new_tokens": 512}})
                resp.raise_for_status()
                body = resp.json()
                generated = body[0]["generated_text"] if isinstance(body, list) else str(body)
                return AIResponse(
                    provider=self.name,
                    model=settings.HUGGINGFACE_MODEL,
                    status="ok",
                    text=generated,
                    latency_ms=int((time.monotonic() - start) * 1000),
                )
        except Exception as exc:
            return AIResponse(
                provider=self.name,
                model=settings.HUGGINGFACE_MODEL,
                status="error",
                error_message=_redact_secrets(str(exc)),
                latency_ms=int((time.monotonic() - start) * 1000),
            )

    async def generate_structured_output(
        self,
        system_prompt: str,
        user_prompt: str,
        schema_cls: Type[BaseModel],
    ) -> AIResponse:
        text_resp = await self.generate_text(
            system_prompt + " Respond strictly with valid JSON matching the requested schema.",
            user_prompt,
        )
        if text_resp.status != "ok" or not text_resp.text:
            return text_resp
        try:
            start_idx = text_resp.text.find("{")
            end_idx = text_resp.text.rfind("}")
            parsed_raw = text_resp.text[start_idx : end_idx + 1] if start_idx != -1 and end_idx != -1 else text_resp.text
            validated = schema_cls.model_validate(json.loads(parsed_raw))
            text_resp.data = validated.model_dump()
            return text_resp
        except Exception as exc:
            text_resp.status = "invalid_response"
            text_resp.error_message = f"Structured JSON validation failed: {exc}"
            return text_resp


class AIService:
    def __init__(self) -> None:
        self.groq = GroqProvider()
        self.gemini = GeminiProvider()
        self.huggingface = HuggingFaceProvider()
        self._live_generation_provider: Optional[str] = None
        self._last_generation_status: Optional[str] = None
        self._last_generation_provider: Optional[str] = None

    def get_active_provider(self) -> Optional[AIProvider]:
        providers = {
            "groq": self.groq,
            "gemini": self.gemini,
            "huggingface": self.huggingface,
        }
        primary = providers.get(settings.AI_PRIMARY_PROVIDER.strip().lower())
        return primary if primary and primary.is_configured() else None

    async def status(self) -> Dict[str, Any]:
        providers = {
            "groq": self.groq,
            "gemini": self.gemini,
            "huggingface": self.huggingface,
        }
        primary = providers.get(settings.AI_PRIMARY_PROVIDER.strip().lower())
        if not primary or not primary.is_configured():
            operating_mode = "provider-unavailable"
        elif self._last_generation_provider == primary.name and self._last_generation_status == "ok":
            operating_mode = f"live-{primary.name}"
        elif self._last_generation_provider != primary.name:
            operating_mode = "provider-unverified"
        else:
            operating_mode = "provider-unavailable"
        return {
            "configured": bool(primary and primary.is_configured()),
            "active_provider": primary.name if primary else "none",
            "active_model": (
                settings.GROQ_MODEL if primary and primary.name == "groq" else
                settings.GEMINI_MODEL if primary and primary.name == "gemini" else
                settings.HUGGINGFACE_MODEL if primary and primary.name == "huggingface" else
                "none"
            ),
            "live_generation_succeeded": bool(
                primary and self._live_generation_provider == primary.name
            ),
            "operating_mode": operating_mode,
            "mode_label": operating_mode,
            "providers": {
                "groq": await self.groq.health_check(),
                "gemini": await self.gemini.health_check(),
                "huggingface": await self.huggingface.health_check(),
            },
        }

    async def generate_structured(
        self,
        system_prompt: str,
        user_prompt: str,
        schema_cls: Type[BaseModel],
        user_id: Optional[int] = None,
    ) -> AIResponse:
        if user_id is not None and not ai_rate_limiter.allow(user_id):
            self._last_generation_status = "rate_limited"
            self._last_generation_provider = settings.AI_PRIMARY_PROVIDER.strip().lower()
            return AIResponse(
                provider="none",
                model="rate-limited",
                status="rate_limited",
                error_message="Per-user AI request rate limit exceeded. Using deterministic fallback.",
            )
        active = self.get_active_provider()
        if not active:
            self._last_generation_status = "unconfigured"
            configured_provider = settings.AI_PRIMARY_PROVIDER.strip().lower()
            self._last_generation_provider = configured_provider
            return AIResponse(
                provider=(
                    configured_provider
                    if configured_provider in ("groq", "gemini", "huggingface")
                    else "none"
                ),
                model=(
                    settings.GROQ_MODEL if configured_provider == "groq" else
                    settings.GEMINI_MODEL if configured_provider == "gemini" else
                    settings.HUGGINGFACE_MODEL if configured_provider == "huggingface" else
                    "deterministic-rubric"
                ),
                status="unconfigured",
                error_message=(
                    f"{configured_provider.upper()} is not configured; using deterministic Python engine."
                    if configured_provider in ("groq", "gemini", "huggingface")
                    else "No supported primary AI provider is configured; using deterministic Python engine."
                ),
            )
        response = await active.generate_structured_output(system_prompt, user_prompt, schema_cls)
        self._last_generation_status = response.status
        self._last_generation_provider = active.name
        if response.status == "ok":
            self._live_generation_provider = active.name
        return response


ai_service = AIService()
