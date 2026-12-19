"""테니스 동호회 운영 서비스 API 진입점."""

from fastapi import FastAPI

app = FastAPI(title="ssos", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    """서버가 요청을 받을 수 있는지 알려 준다.

    Returns:
        항상 ``{"status": "ok"}``.
    """
    return {"status": "ok"}
