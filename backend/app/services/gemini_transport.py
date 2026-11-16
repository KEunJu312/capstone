"""Bounded Gemini requests shared by drafting and service guidance."""
import json
import logging
import time
import uuid
from email.utils import parsedate_to_datetime

import requests


class Unavailable(ValueError):
    pass


def generate(payload, config, operation, before_attempt=None):
    key, model = config
    request_id = uuid.uuid4().hex[:12]
    started = time.monotonic()
    logger = logging.getLogger(__name__)
    for attempt in range(2):
        if before_attempt:
            before_attempt()
        delay, retry, status = 1.0, False, None
        try:
            with requests.post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                               headers={"x-goog-api-key": key}, json=payload,
                               timeout=(3, 10), stream=True, allow_redirects=False) as response:
                status = response.status_code
                logger.info("gemini_response operation=%s request=%s attempt=%d status=%d", operation, request_id, attempt + 1, status)
                if status != 200:
                    retry = status in (429, 500, 502, 503, 504)
                    header = response.headers.get("Retry-After")
                    if isinstance(header, str):
                        try:
                            delay = max(1.0, float(header))
                        except ValueError:
                            try:
                                delay = max(1.0, parsedate_to_datetime(header).timestamp() - time.time())
                            except (ValueError, TypeError, OverflowError):
                                retry = False
                    # Long quota waits belong to a later user request, not a blocked web worker.
                    retry = retry and delay <= 2
                    raise Unavailable("provider_status")
                raw = bytearray()
                for chunk in response.iter_content(8192):
                    raw.extend(chunk)
                    if len(raw) > 150000 or time.monotonic() - started > 28:
                        raise Unavailable("response_limit")
                candidate = json.loads(raw)["candidates"][0]
                if not isinstance(candidate, dict) or candidate.get("finishReason") != "STOP":
                    raise Unavailable("incomplete_response")
                parts = candidate["content"]["parts"]
                if not isinstance(parts, list) or any(not isinstance(part, dict) for part in parts):
                    raise Unavailable("invalid_parts")
                return "".join(part.get("text", "") for part in parts if not part.get("thought"))
        except (requests.Timeout, requests.ConnectionError):
            retry, reason = True, "connection_or_timeout"
        except (requests.RequestException, ValueError, KeyError, IndexError, TypeError) as error:
            reason = str(error) if type(error) is Unavailable else "invalid_response"
        logger.warning("gemini_attempt_failed operation=%s request=%s attempt=%d status=%s reason=%s retry=%s elapsed_ms=%d",
                       operation, request_id, attempt + 1, status, reason,
                       retry and attempt == 0, int((time.monotonic() - started) * 1000))
        if not retry or attempt or time.monotonic() - started + delay > 15:
            raise Unavailable("AI 응답을 받지 못했습니다. 입력한 내용은 유지됩니다. 잠시 후 다시 시도해 주세요.") from None
        time.sleep(delay)
    raise Unavailable("AI 응답을 받지 못했습니다.")
