# ssos — 테니스 동호회 운영 서비스 백엔드

FastAPI 백엔드와 AWS 인프라(CDK)를 담는 리포입니다. 웹·클릭 프로토타입은 `aloaiyo/ssos_web`, 앱은 `aloaiyo/ssos_flutter` 에 있습니다.

옛 코드(Vuetify + Tortoise 버전)는 태그·브랜치 `archive/legacy-2026-12` 에 그대로 남아 있습니다. 참고할 문서만 `docs/legacy/` 에 옮겼습니다.

## 구성

| 경로 | 내용 |
|---|---|
| `app/` | FastAPI 앱 (`app.main:app`) |
| `tests/` | pytest |
| `infra/` | AWS CDK(TypeScript) — 지금은 클릭 프로토타입 정적 호스팅 스택(`proto.ssos.click`)만 |
| `docs/legacy/` | 옛 리포에서 보관한 설정·도메인 문서 |

## 로컬 실행

[uv](https://docs.astral.sh/uv/) 가 필요합니다(파이썬 3.12 은 uv 가 받습니다).

```bash
uv sync
uv run uvicorn app.main:app --reload
curl http://127.0.0.1:8000/health   # {"status":"ok"}
```

## 검사 (CI 가 없어서 PR 전에 로컬에서 돌립니다)

```bash
uv run ruff check . && uv run pytest -q
cd infra && npm ci && npm run check   # 스택 단언 테스트 · 타입 검사 · synth
```

## 배포

자동 배포는 없습니다. 인프라는 `cdk deploy` 를 사람이 확인한 뒤에만 실행합니다. 자세한 절차는 `infra/README.md` 를 봅니다.
