import asyncio
from io import BytesIO
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import UploadFile

from app.services.documents import UploadTooLargeError, read_upload_limited


def test_bounded_upload_reader_accepts_exact_limit_and_rejects_over_limit():
    exact_limit = UploadFile(filename="limit.txt", file=BytesIO(b"12345678"))
    assert asyncio.run(read_upload_limited(exact_limit, 8)) == b"12345678"

    oversized = UploadFile(filename="large.txt", file=BytesIO(b"123456789"))
    with pytest.raises(UploadTooLargeError):
        asyncio.run(read_upload_limited(oversized, 8))


def test_bounded_upload_reader_surfaces_interrupted_stream():
    upload = UploadFile(filename="partial.txt", file=BytesIO())
    with patch.object(upload, "read", new=AsyncMock(side_effect=[b"partial", OSError("stream interrupted")])) as read:
        with pytest.raises(OSError, match="stream interrupted"):
            asyncio.run(read_upload_limited(upload, 32))
    assert read.await_count == 2
