import { test } from 'node:test'
import { App } from 'aws-cdk-lib'
import { Match, Template } from 'aws-cdk-lib/assertions'
import { ProtoSiteStack } from '../lib/proto-site-stack'

function synth(): Template {
  const app = new App()
  const stack = new ProtoSiteStack(app, 'TestProto', {
    env: { account: '186681393503', region: 'us-east-1' },
    zoneName: 'ssos.click',
    recordName: 'proto',
  })
  return Template.fromStack(stack)
}

test('버킷은 공개 접근을 전부 막는다', () => {
  synth().hasResourceProperties('AWS::S3::Bucket', {
    PublicAccessBlockConfiguration: {
      BlockPublicAcls: true,
      BlockPublicPolicy: true,
      IgnorePublicAcls: true,
      RestrictPublicBuckets: true,
    },
  })
})

test('CloudFront 는 OAC 로 버킷을 읽고 proto.ssos.click 만 받는다', () => {
  const t = synth()
  t.resourceCountIs('AWS::CloudFront::OriginAccessControl', 1)
  t.hasResourceProperties('AWS::CloudFront::Distribution', {
    DistributionConfig: Match.objectLike({
      Aliases: ['proto.ssos.click'],
      DefaultRootObject: 'index.html',
      ViewerCertificate: Match.objectLike({ MinimumProtocolVersion: 'TLSv1.2_2021' }),
    }),
  })
})

test('인증서는 proto.ssos.click 하나만 DNS 로 검증한다', () => {
  synth().hasResourceProperties('AWS::CertificateManager::Certificate', {
    DomainName: 'proto.ssos.click',
    ValidationMethod: 'DNS',
    SubjectAlternativeNames: Match.absent(),
  })
})

test('DNS 는 구체 레코드 proto 만 추가한다(와일드카드·apex 를 건드리지 않는다)', () => {
  const t = synth()
  const records = t.findResources('AWS::Route53::RecordSet')
  const names = Object.values(records).map((r) => (r as { Properties: { Name: string } }).Properties.Name)
  // 인증서 검증 레코드는 Certificate 리소스가 직접 만든다(RecordSet 아님)
  for (const name of names) {
    if (name !== 'proto.ssos.click.') throw new Error(`예상 밖 레코드: ${name}`)
  }
  t.resourceCountIs('AWS::Route53::RecordSet', 2) // A + AAAA
})

test('SPA 경로는 index.html 로 돌려준다', () => {
  synth().hasResourceProperties('AWS::CloudFront::Distribution', {
    DistributionConfig: Match.objectLike({
      CustomErrorResponses: Match.arrayWith([
        Match.objectLike({ ErrorCode: 403, ResponseCode: 200, ResponsePagePath: '/index.html' }),
        Match.objectLike({ ErrorCode: 404, ResponseCode: 200, ResponsePagePath: '/index.html' }),
      ]),
    }),
  })
})

test('공개 프로토타입은 검색 색인을 막고 보안 헤더를 붙인다', () => {
  const t = synth()
  t.hasResourceProperties('AWS::CloudFront::ResponseHeadersPolicy', {
    ResponseHeadersPolicyConfig: Match.objectLike({
      CustomHeadersConfig: {
        Items: [{ Header: 'X-Robots-Tag', Value: 'noindex, nofollow', Override: true }],
      },
      SecurityHeadersConfig: Match.objectLike({
        ContentTypeOptions: { Override: true },
        FrameOptions: { FrameOption: 'SAMEORIGIN', Override: true },
        ReferrerPolicy: { ReferrerPolicy: 'strict-origin-when-cross-origin', Override: true },
        StrictTransportSecurity: Match.objectLike({ AccessControlMaxAgeSec: 31536000 }),
      }),
    }),
  })
  t.hasResourceProperties('AWS::CloudFront::Distribution', {
    DistributionConfig: Match.objectLike({
      DefaultCacheBehavior: Match.objectLike({ ResponseHeadersPolicyId: Match.objectLike({ Ref: Match.anyValue() }) }),
    }),
  })
})

test('기본 동작의 viewer-request 에 /app 경로 재작성 함수를 붙인다', () => {
  const t = synth()
  t.resourceCountIs('AWS::CloudFront::Function', 1)
  t.hasResourceProperties('AWS::CloudFront::Function', {
    AutoPublish: true,
    FunctionConfig: Match.objectLike({ Runtime: 'cloudfront-js-2.0' }),
    FunctionCode: Match.stringLikeRegexp("/app/index.html"),
  })
  t.hasResourceProperties('AWS::CloudFront::Distribution', {
    DistributionConfig: Match.objectLike({
      DefaultCacheBehavior: Match.objectLike({
        FunctionAssociations: [
          Match.objectLike({ EventType: 'viewer-request', FunctionARN: Match.anyValue() }),
        ],
      }),
      // 동작을 따로 만들지 않는다 — 캐시·헤더 정책은 기본 동작 그대로
      CacheBehaviors: Match.absent(),
    }),
  })
})
