import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// CloudFront Function 은 모듈이 아니라 전역 handler 하나다 — 파일 글자 그대로 평가해 handler 를 꺼낸다.
type Qs = Record<string, { value: string; multiValue?: { value: string }[] }>
interface Req { uri: string; querystring: Qs; method: string; headers: Record<string, unknown> }
type Res = { statusCode: number; statusDescription: string; headers: Record<string, { value: string }> }

const source = readFileSync(join(__dirname, '..', 'functions', 'app-rewrite.js'), 'utf8')
// eslint-disable-next-line @typescript-eslint/no-implied-eval
const handler = new Function(`${source}\nreturn handler`)() as (e: { request: Req }) => Req | Res

function run(uri: string, querystring: Qs = {}) {
  return handler({ request: { uri, querystring, method: 'GET', headers: {} } })
}

test('경로 표: Flutter 경로는 /app/index.html 로, 파일과 Vue 경로는 그대로', () => {
  const table: [string, string][] = [
    ['/app/', '/app/index.html'],
    ['/app/home', '/app/index.html'],
    ['/app/sessions/s-2026-12-26', '/app/index.html'],
    ['/app/sessions/s1/matches/board', '/app/index.html'],
    ['/app/main.dart.js', '/app/main.dart.js'],
    ['/app/assets/fonts/Pretendard-Bold.otf', '/app/assets/fonts/Pretendard-Bold.otf'],
    ['/app/canvaskit/canvaskit.wasm', '/app/canvaskit/canvaskit.wasm'],
    // Flutter 빌드 정적 폴더는 확장자가 없어도 파일이다(라이선스 화면이 읽는 NOTICES 등)
    ['/app/assets/NOTICES', '/app/assets/NOTICES'],
    ['/app/canvaskit/chromium/LICENSE', '/app/canvaskit/chromium/LICENSE'],
    ['/app/icons/Icon-192', '/app/icons/Icon-192'],
    ['/app/assets', '/app/index.html'],
    // 이름 앞부분만 같은 폴더는 정적 폴더가 아니다(접두어는 끝 슬래시까지 비교)
    ['/app/assets-x/home', '/app/index.html'],
    ['/app/iconsets/a', '/app/index.html'],
    ['/app/index.html', '/app/index.html'],
    // 경계: 끝 슬래시 · 중간 조각에만 점 · 대소문자(경로는 대소문자를 가린다)
    ['/app/sessions/', '/app/index.html'],
    ['/app/v1.2/home', '/app/index.html'],
    ['/App/home', '/App/home'],
    ['/', '/'],
    ['/index.html', '/index.html'],
    ['/web/ledger', '/web/ledger'],
    ['/v/s1', '/v/s1'],
    ['/assets/index-abc.js', '/assets/index-abc.js'],
    ['/apple', '/apple'],
    ['/application/x', '/application/x'],
  ]
  for (const [input, want] of table) {
    const out = run(input) as Req
    assert.equal(out.uri, want, input)
  }
})

// 이벤트의 querystring 값은 요청에 온 원문(퍼센트 인코딩 그대로)이다 — 입력도 원문으로 넣는다.
// 근거: AWS 공식 예제(쿼리 정규화)가 key + '=' + value 를 다시 인코딩하지 않고 이어 붙인다.
test('/app 은 /app/ 으로 301 — 쿼리는 원문 그대로 유지한다(이중 인코딩 없음)', () => {
  const out = run('/app', {
    tools: { value: '0' },
    m: { value: 'a%20b' },
    q: { value: '%ED%95%9C%2B1' },
  }) as Res
  assert.equal(out.statusCode, 301)
  assert.equal(out.headers.location.value, '/app/?tools=0&m=a%20b&q=%ED%95%9C%2B1')
  const bare = run('/app') as Res
  assert.equal(bare.headers.location.value, '/app/')
})

test('같은 키가 여러 번 온 쿼리도 전부 유지한다', () => {
  const out = run('/app', { k: { value: '1', multiValue: [{ value: '1' }, { value: '2' }] } }) as Res
  assert.equal(out.headers.location.value, '/app/?k=1&k=2')
})

test('값 없는 키는 키만 남긴다', () => {
  const out = run('/app', { debug: { value: '' }, m: { value: '1' } }) as Res
  assert.equal(out.headers.location.value, '/app/?debug&m=1')
})

test('같은 키 여러 번 + 원문 인코딩 값도 그대로', () => {
  const out = run('/app', { k: { value: 'a%26b', multiValue: [{ value: 'a%26b' }, { value: '' }] } }) as Res
  assert.equal(out.headers.location.value, '/app/?k=a%26b&k')
})
