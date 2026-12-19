import { CfnOutput, Duration, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib'
import * as acm from 'aws-cdk-lib/aws-certificatemanager'
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront'
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins'
import * as route53 from 'aws-cdk-lib/aws-route53'
import * as targets from 'aws-cdk-lib/aws-route53-targets'
import * as s3 from 'aws-cdk-lib/aws-s3'
import { Construct } from 'constructs'
import { join } from 'node:path'

export interface ProtoSiteStackProps extends StackProps {
  /** 기존 Route53 호스티드 존 이름(ssos_only 스택이 쓰는 존을 조회만 한다). */
  readonly zoneName: string
  /** 존 아래에 추가할 구체 레코드 이름. `proto` → `proto.ssos.click`. */
  readonly recordName: string
}

/**
 * 클릭 프로토타입 정적 호스팅: 비공개 S3 버킷 + CloudFront(OAC) + ACM + Route53.
 *
 * CloudFront 인증서는 us-east-1 에서만 쓸 수 있어 스택 전체를 us-east-1 에 둔다
 * (크로스리전 참조를 피한다 — ssos_only 에서 인증서 교체 때 export 가 낡아 배포가 실패한 이력).
 *
 * 존의 와일드카드 `*.ssos.click`(ssos_only 소유)은 건드리지 않는다. DNS 는 구체 레코드가
 * 와일드카드보다 우선하므로 `proto` A/AAAA 만 추가하면 이 배포로 간다.
 */
export class ProtoSiteStack extends Stack {
  constructor(scope: Construct, id: string, props: ProtoSiteStackProps) {
    super(scope, id, props)

    const siteDomain = `${props.recordName}.${props.zoneName}`
    const zone = route53.HostedZone.fromLookup(this, 'Zone', { domainName: props.zoneName })

    const bucket = new s3.Bucket(this, 'SiteBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_ENFORCED,
      // 프로토타입은 빌드 산출물만 담는다 — 스택을 지우면 함께 지운다.
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    })

    const certificate = new acm.Certificate(this, 'SiteCert', {
      domainName: siteDomain,
      validation: acm.CertificateValidation.fromDns(zone),
    })

    // SPA: 모르는 경로는 index.html 로 돌려 클라이언트 라우터가 처리한다.
    const spaFallback = (httpStatus: number): cloudfront.ErrorResponse => ({
      httpStatus,
      responseHttpStatus: 200,
      responsePagePath: '/index.html',
      ttl: Duration.seconds(0),
    })

    // 관리형 SECURITY_HEADERS 와 같은 보안 헤더 + 검색 색인 차단.
    // 목 데이터 프로토타입이 정식 서비스 도메인(ssos.click) 하위 주소로 검색에 잡히지 않게 한다.
    const headers = new cloudfront.ResponseHeadersPolicy(this, 'SiteHeaders', {
      comment: `${siteDomain} 보안 헤더 + noindex`,
      securityHeadersBehavior: {
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.SAMEORIGIN, override: true },
        referrerPolicy: {
          referrerPolicy: cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
          override: true,
        },
        strictTransportSecurity: {
          accessControlMaxAge: Duration.days(365),
          includeSubdomains: false,
          override: true,
        },
        xssProtection: { protection: true, modeBlock: true, override: true },
      },
      customHeadersBehavior: {
        customHeaders: [{ header: 'X-Robots-Tag', value: 'noindex, nofollow', override: true }],
      },
    })

    // 회원 앱(Flutter 웹 /app/)의 경로 주소를 /app/index.html 로 보낸다(functions/app-rewrite.js).
    // 위 403/404 폴백은 Vue(/index.html)용이라 /app/ 아래 새로고침에 Vue 가 뜨는 것을 막는다.
    const appRewrite = new cloudfront.Function(this, 'AppRewrite', {
      comment: '/app 경로 주소를 Flutter index.html 로',
      code: cloudfront.FunctionCode.fromFile({ filePath: join(__dirname, '..', 'functions', 'app-rewrite.js') }),
      runtime: cloudfront.FunctionRuntime.JS_2_0,
    })

    const distribution = new cloudfront.Distribution(this, 'SiteDistribution', {
      comment: `클릭 프로토타입 ${siteDomain}`,
      domainNames: [siteDomain],
      certificate,
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
      defaultRootObject: 'index.html',
      priceClass: cloudfront.PriceClass.PRICE_CLASS_200,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: headers,
        compress: true,
        functionAssociations: [{ function: appRewrite, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }],
      },
      errorResponses: [spaFallback(403), spaFallback(404)],
    })

    const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribution))
    new route53.ARecord(this, 'SiteA', { zone, recordName: props.recordName, target })
    new route53.AaaaRecord(this, 'SiteAAAA', { zone, recordName: props.recordName, target })

    new CfnOutput(this, 'SiteUrl', { value: `https://${siteDomain}` })
    new CfnOutput(this, 'BucketName', { value: bucket.bucketName })
    new CfnOutput(this, 'DistributionId', { value: distribution.distributionId })
  }
}
