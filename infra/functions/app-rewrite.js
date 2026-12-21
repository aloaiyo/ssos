// CloudFront Function (cloudfront-js-2.0, viewer-request)
// 회원 앱(Flutter 웹)은 /app/ 아래에서 경로 주소(/app/sessions/…)를 쓴다.
// S3 에는 그런 파일이 없으므로 새로고침·주소 직접 입력·알림 딥링크가 Flutter 의 index.html 로 가게 한다.
// - /app            → 301 /app/ (쿼리 유지)
// - /app/ 아래 경로  → 마지막 조각에 '.' 이 없으면 /app/index.html 로 재작성(파일 요청은 그대로)
//   단 Flutter 빌드 정적 폴더(/app/assets/ · /app/canvaskit/ · /app/icons/)는 확장자가 없어도 파일이라 그대로
//   (예: 라이선스 화면이 읽는 /app/assets/NOTICES)
// - 그 밖           → 그대로(운영자 웹 Vue 의 403/404 → /index.html 폴백이 처리)
// 경로 id 에는 '.' 을 쓰지 않는다(ssos_web contract 규칙).
var STATIC_DIRS = ['/app/assets/', '/app/canvaskit/', '/app/icons/']

function isStatic(uri) {
  for (var i = 0; i < STATIC_DIRS.length; i++) {
    if (uri.indexOf(STATIC_DIRS[i]) === 0) return true
  }
  return false
}

// 근거: https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/functions-event-structure.html
//       (querystring 객체 · multiValue 는 같은 이름이 여러 번 올 때만 · 값 없는 키는 value '')
//       https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/example_cloudfront_functions_normalize_query_string_parameters_section.html
//       (AWS 예제가 key + '=' + value 를 인코딩 없이 이어 붙인다 — 값이 원문이라는 뜻)
function serializeQuery(querystring) {
  var parts = []
  var keys = Object.keys(querystring)
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i]
    var entry = querystring[key]
    var values = entry.multiValue ? entry.multiValue : [entry]
    for (var j = 0; j < values.length; j++) {
      // 키·값은 요청에 온 원문(퍼센트 인코딩 그대로)이라 다시 인코딩하지 않는다(이중 인코딩 방지).
      // 값이 빈 키(?debug)는 키만 남긴다. `?a=` 도 `?a` 로 나간다 — 이벤트에서 둘을 구분할 수 없다.
      var value = values[j].value
      parts.push(value === '' ? key : key + '=' + value)
    }
  }
  return parts.length ? '?' + parts.join('&') : ''
}

function handler(event) {
  var request = event.request
  var uri = request.uri

  if (uri === '/app') {
    return {
      statusCode: 301,
      statusDescription: 'Moved Permanently',
      headers: { location: { value: '/app/' + serializeQuery(request.querystring || {}) } },
    }
  }

  if (uri.indexOf('/app/') === 0 && !isStatic(uri)) {
    var last = uri.substring(uri.lastIndexOf('/') + 1)
    if (last.indexOf('.') === -1) {
      request.uri = '/app/index.html'
    }
  }
  return request
}
