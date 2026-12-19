# infra — AWS CDK

계정 `186681393503`. 지금은 클릭 프로토타입 정적 호스팅 스택 하나만 있습니다. 서버(EC2) 스택은 백엔드 단계(P2)에서 더합니다.

| 스택 | 리전 | 만드는 것 |
|---|---|---|
| `SsosProtoSiteStack` | us-east-1 | 비공개 S3 버킷 · CloudFront(OAC · HTTPS 전용 · SPA 경로 index.html) · ACM 인증서 `proto.ssos.click` · Route53 A/AAAA `proto` |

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
4. 프로토타입 업로드(ssos_web 리포에서 빌드한 `prototype/dist`):
   ```bash
   # 해시가 붙은 assets/ 만 1년 캐시, 나머지(index.html · favicon 등 public/ 파일)는 매번 재검증한다.
   # 옛 index.html 을 쥔 브라우저가 지워진 자산을 찾다 빈 화면이 되지 않게 assets/ 는 지우지 않고 쌓아 둔다.
   aws s3 sync prototype/dist/assets s3://<BucketName>/assets \
     --cache-control 'public,max-age=31536000,immutable'
   aws s3 sync prototype/dist s3://<BucketName> --delete --exclude 'assets/*' --cache-control 'no-cache'
   aws cloudfront create-invalidation --distribution-id <DistributionId> --paths '/*'
   ```
   `<BucketName>`·`<DistributionId>` 는 스택 출력값입니다.

되돌리기: `npx cdk destroy SsosProtoSiteStack` — 버킷 내용까지 지웁니다(빌드 산출물뿐이라 다시 올리면 됩니다).
ACM 이 존에 만든 DNS 검증 CNAME(`_….proto.ssos.click`) 한 줄은 CloudFormation 리소스가 아니라 남습니다 — 필요하면 Route53 에서 손으로 지웁니다(존은 ssos_only 와 함께 씁니다).
