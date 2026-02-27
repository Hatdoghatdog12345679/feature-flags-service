#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import * as dotenv from 'dotenv';
import { FeatureFlagsStack } from '../lib/feature-flags-stack';

dotenv.config();

const app = new cdk.App();

// Environment is passed via CDK context: cdk deploy --context environment=dev
const environment = app.node.tryGetContext('environment');
if (!environment || !['dev', 'prod'].includes(environment)) {
  throw new Error(
    'Environment must be specified via CDK context: --context environment=dev | prod'
  );
}

const awsAccountId = process.env.AWS_ACCOUNT_ID;
const awsRegion = process.env.AWS_REGION || 'ap-northeast-3';

new FeatureFlagsStack(app, `FeatureFlagsStack-${environment}`, {
  environment,
  env: {
    account: awsAccountId,
    region: awsRegion,
  },
  // Add tags for cost allocation — best practice from guide
  tags: {
    Project: 'FeatureFlagsService',
    Environment: environment,
    Owner: 'InternAssignment',
    CostCenter: 'Engineering',
  },
});

app.synth();
