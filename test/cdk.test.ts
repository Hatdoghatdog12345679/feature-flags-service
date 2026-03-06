import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { FeatureFlagsStack } from '../lib/feature-flags-stack';

// Snapshot test ensures stack structure stays consistent over time
test('CDK stack snapshot', () => {
  const app = new cdk.App();
  const stack = new FeatureFlagsStack(app, 'SnapshotStack', { environment: 'dev' });
  const template = Template.fromStack(stack);

  expect(template.toJSON()).toMatchSnapshot();
});

// Environment-specific naming tests
test('Resource names include environment context', () => {
  const app = new cdk.App();
  const stack = new FeatureFlagsStack(app, 'EnvTestStack', { environment: 'prod' });
  const template = Template.fromStack(stack);

  // DynamoDB table name should contain production environment suffix
  template.hasResourceProperties('AWS::DynamoDB::Table', {
    TableName: 'ffs-dynamodb-prod',
  });

  // CloudFront distribution comment should reflect environment
  template.hasResourceProperties('AWS::CloudFront::Distribution', {
    DistributionConfig: {
      Comment: 'ffs-cloudfront-prod',
    },
  });
});
