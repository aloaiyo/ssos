// CloudFront Function (cloudfront-js-2.0, viewer-request)
// 회원 앱(Flutter 웹)은 /app/ 아래에서 경로 주소(/app/sessions/…)를 쓴다.
// S3 에는 그런 파일이 없으므로 새로고침·주소 직접 입력·알림 딥링크가 Flutter 의 index.html 로 가게 한다.
// - /app            → 301 /app/ (쿼리 유지)
// - /app/ 아래 경로  → 마지막 조각에 '.' 이 없으면 /app/index.html 로 재작성(파일 요청은 그대로)
// - 그 밖           → 그대로(운영자 웹 Vue 의 403/404 → /index.html 폴백이 처리)
// 경로 id 에는 '.' 을 쓰지 않는다(ssos_web contract 규칙).
function encodeQuery(querystring) {
  var parts = []
  var keys = Object.keys(querystring)
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i]
    var entry = querystring[key]
    var values = entry.multiValue ? entry.multiValue : [entry]
    for (var j = 0; j < values.length; j++) {
      parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(values[j].value))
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
      headers: { location: { value: '/app/' + encodeQuery(request.querystring || {}) } },
    }
  }

  if (uri.indexOf('/app/') === 0) {
    var last = uri.substring(uri.lastIndexOf('/') + 1)
    if (last.indexOf('.') === -1) {
      request.uri = '/app/index.html'
    }
  }
  return request
}
