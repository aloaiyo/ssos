# infra — AWS CDK

계정 `186681393503`. 지금은 클릭 프로토타입 정적 호스팅 스택 하나만 있습니다. 서버(EC2) 스택은 백엔드 단계(P2)에서 더합니다.

| 스택 | 리전 | 만드는 것 |
|---|---|---|
| `SsosProtoSiteStack` | us-east-1 | 비공개 S3 버킷 · CloudFront(OAC · HTTPS 전용 · SPA 경로 index.html · `/app/` 경로 재작성 함수) · ACM 인증서 `proto.ssos.click` · Route53 A/AAAA `proto` |

- 호스티드 존 `ssos.click` 은 `ssos_only` 가 쓰는 기존 존을 **조회만** 합니다(`cdk.context.json` 캐시). 존의 와일드카드 `*.ssos.click`·apex·MX 는 건드리지 않습니다. DNS 에서는 구체 레코드가 와일드카드보다 우선하므로 `proto` 만 이 배포로 갑니다.
- 스택 전체를 us-east-1 에 둡니다. CloudFront 인증서가 us-east-1 에 있어야 하고, 크로스리전 참조는 인증서 교체 때 낡은 값을 물어 배포가 실패한 이력이 있어(ssos_only) 피합니다.

## 검사

```bash
npm ci
npm run check     # = npm test(스택 단언·계정 고정) && tsc --noEmit && cdk synth — 자격 증명 없이도 된다
```

## 배포 (사람이 확인한 뒤에만)

자동 배포는 없습니다. 아래는 사용자가 배포를 요청했을 때의 절차입니다.

1. `npx cdk diff SsosProtoSiteStack` 로 새로 생기는 리소스만 있는지 봅니다(Route53 은 `proto` A/AAAA 추가뿐이어야 합니다).
2. CloudFront 는 다른 배포에 `*.ssos.click` 이 있어도 더 구체적인 `proto.ssos.click` 을 새 배포에 붙일 수 있습니다. 배포가 `CNAMEAlreadyExists` 로 실패하면 멈추고 원인을 확인합니다(ssos_only 배포를 고치지 않습니다).
3. `npx cdk deploy SsosProtoSiteStack`
4. 프로토타입 업로드 — 순서대로. 한 버킷에 두 빌드가 함께 산다.

   | 경로 | 무엇 | 빌드한 리포 |
   |---|---|---|
   | `/app/` | 회원 앱(Flutter 웹) | `ssos_flutter` |
   | `/` · `/web` · `/v` · `/att` · `/m` · `/pay` · `/g` · `/join` | 랜딩 · 운영자 웹 · 앱 없이 쓰는 링크(Vue 한 빌드) | `ssos_web` |

   ```bash
   # ① 회원 앱(ssos_flutter 리포) — 파일 이름에 해시가 없어 전부 매번 재검증한다.
   flutter build web --release --base-href /app/ --no-web-resources-cdn
   aws s3 sync build/web s3://<BucketName>/app --delete --cache-control 'no-cache'

   # ② 운영자 웹(ssos_web 리포) — 해시가 붙은 assets/ 만 1년 캐시, 나머지는 매번 재검증.
   #    옛 index.html 을 쥔 브라우저가 지워진 자산을 찾다 빈 화면이 되지 않게 assets/ 는 지우지 않고 쌓아 둔다.
   #    🔴 --exclude 'app/*' 를 빼면 --delete 가 ① 의 회원 앱을 통째로 지운다.
   npm run build
   aws s3 sync prototype/dist/assets s3://<BucketName>/assets \
     --cache-control 'public,max-age=31536000,immutable'
   aws s3 sync prototype/dist s3://<BucketName> --delete \
     --exclude 'assets/*' --exclude 'app/*' --cache-control 'no-cache'

   # ③ 무효화
   aws cloudfront create-invalidation --distribution-id <DistributionId> --paths '/*'
   ```
   `<BucketName>`·`<DistributionId>` 는 스택 출력값입니다.

   ① 의 빌드 용량(2026-12-21 · ssos_flutter `ccd9ceb` · Flutter 3.47.1 · 위 명령 그대로 · 압축 전):

   | 무엇 | 크기 | 참고 |
   |---|---|---|
   | `build/web` 전체 | 47.1 MiB(49,382,774 B · 파일 47개) | S3 에 올라가는 양 |
   | `canvaskit/` | 36.1 MiB(37,850,268 B) | 렌더러 묶음 여러 벌 — 브라우저는 이 중 하나(`canvaskit.wasm` 6.9 MiB · gzip 2.8 MiB, 또는 `chromium/canvaskit.wasm`)만 받는다 |
   | `main.dart.js` | 4.3 MiB(4,522,621 B) | gzip -9 1.2 MiB(1,286,148 B) |

   스택은 `compress: true` 라 `main.dart.js` 같은 텍스트는 압축돼 내려간다(wasm 이 압축되는지는 CloudFront 압축 대상 형식에 달렸다 — 첫 방문 실측은 하지 않았다). `assets/`(글꼴·계약 JSON)는 6.6 MiB(6,939,272 B). `--no-web-resources-cdn` 이라 canvaskit 을 gstatic 대신 이 버킷에서 받는다.

   - `/app/` 경로 주소(`/app/sessions/…`)는 S3 에 파일이 없어 CloudFront Function `functions/app-rewrite.js` 가 `/app/index.html` 로 재작성합니다(Flutter 정적 폴더 `/app/assets/`·`/app/canvaskit/`·`/app/icons/` 는 확장자가 없어도 그대로 — 예: `/app/assets/NOTICES`). 그 밖 경로의 403/404 는 Vue `/index.html` 로 돌려줍니다.
   - `/app` → `/app/` 301 은 쿼리 값을 다시 인코딩하지 않고 그대로 잇습니다. CloudFront 가 값을 인코딩된 원문으로 넘긴다는 판단은 AWS 공식 예제에서 끌어낸 간접 근거라, 함수를 처음 배포한 뒤 한 번 확인합니다: `curl -sI 'https://proto.ssos.click/app?m=a%20b&q=%ED%95%9C'` 의 `location` 이 `/app/?m=a%20b&q=%ED%95%9C` 이어야 합니다. `a%2520b` 가 나오거나 공백이 드러나면 아래 되돌리기로 함수를 되돌립니다.
   - 함수만 배포하고 ① 을 아직 안 올렸으면 `/app/index.html` 이 없어 Vue 폴백이 뜹니다(끊김 없음).
   - 회원 앱이 사라졌다면 ② 를 `--exclude 'app/*'` 없이 돌린 것입니다 — ① 을 다시 올리면 복구됩니다.

되돌리기: 회원 앱만 내리려면 버킷의 `app/` 접두어를 지우고 무효화합니다(함수는 남아도 `/app/index.html` 이 없으면 Vue 로 떨어집니다). 새 Vue 빌드에는 `/app/*` 화면이 없으므로, 회원 앱 화면까지 예전으로 돌리려면 이전 ssos_web 빌드를 ② 명령으로 다시 올린 뒤 무효화합니다. 함수까지 없애려면 이 커밋을 되돌리고 `npx cdk deploy`. 스택 전체는 `npx cdk destroy SsosProtoSiteStack` — 버킷 내용까지 지웁니다(빌드 산출물뿐이라 다시 올리면 됩니다).
ACM 이 존에 만든 DNS 검증 CNAME(`_….proto.ssos.click`) 한 줄은 CloudFormation 리소스가 아니라 남습니다 — 필요하면 Route53 에서 손으로 지웁니다(존은 ssos_only 와 함께 씁니다).
