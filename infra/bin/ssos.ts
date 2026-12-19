#!/usr/bin/env node
import { App } from 'aws-cdk-lib'
import { ProtoSiteStack } from '../lib/proto-site-stack'

const app = new App()

// 자격 증명이 없어도 synth 되도록 계정을 고정한다(호스티드 존 조회 결과는 cdk.context.json 캐시).
// 계정 ID 는 비밀이 아니다. 다른 계정에 배포하려면 이 값과 cdk.context.json 을 바꾼다.
const account = process.env.CDK_DEFAULT_ACCOUNT ?? '186681393503'

// 클릭 프로토타입 — proto.ssos.click. CloudFront 인증서 때문에 us-east-1.
new ProtoSiteStack(app, 'SsosProtoSiteStack', {
  env: { account, region: 'us-east-1' },
  zoneName: 'ssos.click',
  recordName: 'proto',
  description: '테니스 동호회 서비스 클릭 프로토타입 정적 호스팅(proto.ssos.click)',
})
