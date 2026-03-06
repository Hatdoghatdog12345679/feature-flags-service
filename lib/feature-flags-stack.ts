import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import { Construct } from 'constructs';
import * as path from 'path';

const PROJECT_CALLSIGN = 'ffs'; // feature-flags-service

export interface FeatureFlagsStackProps extends cdk.StackProps {
  environment: string;
}

export class FeatureFlagsStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: FeatureFlagsStackProps) {
    super(scope, id, props);

    const { environment } = props;
    const isProd = environment === 'prod';

    // ─────────────────────────────────────────────────────────────
    // DynamoDB Table
    // Naming convention: {projectcallsign}-dynamodb-{env}
    // ─────────────────────────────────────────────────────────────
    const table = new dynamodb.Table(this, 'FeatureFlagsTable', {
      tableName: `${PROJECT_CALLSIGN}-dynamodb-${environment}`,
      partitionKey: { name: 'id', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecovery: isProd,
      encryption: isProd
        ? dynamodb.TableEncryption.CUSTOMER_MANAGED
        : dynamodb.TableEncryption.AWS_MANAGED,
      removalPolicy: isProd
        ? cdk.RemovalPolicy.RETAIN
        : cdk.RemovalPolicy.DESTROY,
      stream: dynamodb.StreamViewType.NEW_AND_OLD_IMAGES,
    });

    // GSI: query by enabled status
    table.addGlobalSecondaryIndex({
      indexName: 'EnabledIndex',
      partitionKey: { name: 'enabled', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // GSI: query non-deleted flags
    table.addGlobalSecondaryIndex({
      indexName: 'DeletedIndex',
      partitionKey: { name: 'deleted', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // ─────────────────────────────────────────────────────────────
    // Shared Lambda environment variables
    // ─────────────────────────────────────────────────────────────
    const sharedEnv = {
      TABLE_NAME: table.tableName,
      ENVIRONMENT: environment,
      REGION: this.region,
    };

    // Common Lambda configuration (best practice from guide)
    const commonLambdaProps = {
      runtime: lambda.Runtime.NODEJS_20_X,
      architecture: lambda.Architecture.ARM_64, // Graviton2: ~20% cheaper
      memorySize: 256,
      timeout: cdk.Duration.seconds(30),
      tracing: lambda.Tracing.ACTIVE,
      logRetention: logs.RetentionDays.ONE_MONTH,
    };

    // Helper to create Lambda with DLQ
    const createLambda = (
      id: string,
      handlerPath: string,
      functionName: string,
      extraEnv?: Record<string, string>
    ) => {
      const dlq = new sqs.Queue(this, `${id}DLQ`, {
        queueName: `${PROJECT_CALLSIGN}-${functionName}-dlq-${environment}`,
        retentionPeriod: cdk.Duration.days(14),
      });

      // Package entire project root; compiled JS lives in dist and
      // node_modules contains dependencies including aws-sdk.
      const assetRoot = path.join(__dirname, '..');
      const handler = `dist/lambda/${handlerPath}/index.handler`;

      return new lambda.Function(this, id, {
        ...commonLambdaProps,
        functionName: `${PROJECT_CALLSIGN}-${functionName}-${environment}`,
        handler,
        code: lambda.Code.fromAsset(assetRoot, {
          exclude: [
            'cdk.out',
            'node_modules/.cache',
            'test',
            '**/*.ts',
            '**/*.md',
            '.git',
          ],
        }),
        environment: { ...sharedEnv, ...extraEnv },
        deadLetterQueue: dlq,
      });
    };

    // ─────────────────────────────────────────────────────────────
    // Lambda Functions (one per operation)
    // Naming: {projectcallsign}-lambda-{env}
    // ─────────────────────────────────────────────────────────────
    const createFn      = createLambda('CreateFlagFn',      'flags/create',      'lambda-create-flag');
    const getByIdFn     = createLambda('GetFlagByIdFn',     'flags/getById',     'lambda-get-flag');
    const listFn        = createLambda('ListFlagsFn',        'flags/list',        'lambda-list-flags');
    const updateFn      = createLambda('UpdateFlagFn',      'flags/update',      'lambda-update-flag');
    const deleteFn      = createLambda('DeleteFlagFn',      'flags/delete',      'lambda-delete-flag');
    const enableFn      = createLambda('EnableFlagFn',      'flags/enable',      'lambda-enable-flag');
    const disableFn     = createLambda('DisableFlagFn',     'flags/disable',     'lambda-disable-flag');
    const bulkFetchFn   = createLambda('BulkFetchFlagsFn',  'flags/bulkFetch',   'lambda-bulk-fetch-flags');
    const restoreFn     = createLambda('RestoreFlagFn',     'flags/restore',     'lambda-restore-flag');

    // ─────────────────────────────────────────────────────────────
    // Least-privilege IAM grants per the guide
    // ─────────────────────────────────────────────────────────────
    table.grantWriteData(createFn);
    table.grantReadData(getByIdFn);
    table.grantReadData(listFn);
    table.grantReadData(bulkFetchFn);
    table.grantReadWriteData(updateFn);
    table.grantReadWriteData(deleteFn);   // needs GetItem + UpdateItem (soft delete)
    table.grantReadWriteData(enableFn);   // needs GetItem + UpdateItem
    table.grantReadWriteData(disableFn);  // needs GetItem + UpdateItem
    table.grantReadWriteData(restoreFn);  // needs GetItem + UpdateItem

    // ─────────────────────────────────────────────────────────────
    // API Gateway (REST API)
    // Naming: {projectcallsign}-apigw-{env}
    // ─────────────────────────────────────────────────────────────
    const apiLogGroup = new logs.LogGroup(this, 'ApiLogs', {
      logGroupName: `${PROJECT_CALLSIGN}-logs-apigw-${environment}`,
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const api = new apigateway.RestApi(this, 'FeatureFlagsApi', {
      restApiName: `${PROJECT_CALLSIGN}-apigw-${environment}`,
      description: 'Feature Flags Service CRUD API',
      defaultCorsPreflightOptions: {
        allowOrigins: apigateway.Cors.ALL_ORIGINS,
        allowMethods: apigateway.Cors.ALL_METHODS,
        allowHeaders: ['Content-Type', 'Authorization'],
      },
      deployOptions: {
        stageName: environment,
        loggingLevel: apigateway.MethodLoggingLevel.INFO,
        dataTraceEnabled: true,
        tracingEnabled: true,
        metricsEnabled: true,
        accessLogDestination: new apigateway.LogGroupLogDestination(apiLogGroup),
        accessLogFormat: apigateway.AccessLogFormat.clf(),
      },
    });

    // ─────────────────────────────────────────────────────────────
    // Routes: /v1/flags
    // REST design: plural nouns, versioned, proper HTTP verbs
    // ─────────────────────────────────────────────────────────────
    // Request validation models and validator
    const requestValidator = new apigateway.RequestValidator(this, 'RequestValidator', {
      restApi: api,
      requestValidatorName: 'body-and-params',
      validateRequestBody: true,
      validateRequestParameters: true,
    });

    const createFlagModel = api.addModel('CreateFlagModel', {
      contentType: 'application/json',
      modelName: 'CreateFlagModel',
      schema: {
        type: apigateway.JsonSchemaType.OBJECT,
        required: ['description'],
        properties: {
          id: { type: apigateway.JsonSchemaType.STRING },
          description: { type: apigateway.JsonSchemaType.STRING },
          enabled: { type: apigateway.JsonSchemaType.BOOLEAN },
        },
      },
    });

    const updateFlagModel = api.addModel('UpdateFlagModel', {
      contentType: 'application/json',
      modelName: 'UpdateFlagModel',
      schema: {
        type: apigateway.JsonSchemaType.OBJECT,
        properties: {
          description: { type: apigateway.JsonSchemaType.STRING },
          enabled: { type: apigateway.JsonSchemaType.BOOLEAN },
        },
      },
    });

    const v1 = api.root.addResource('v1');
    const flags = v1.addResource('flags');

    // GET  /v1/flags        — List all (non-deleted) flags
    // POST /v1/flags        — Create a new flag
    flags.addMethod('GET',  new apigateway.LambdaIntegration(listFn));
    flags.addMethod('POST', new apigateway.LambdaIntegration(createFn), {
      requestValidator,
      requestModels: { 'application/json': createFlagModel },
    });

    // Bulk fetch: POST /v1/flags/bulk
    const bulk = flags.addResource('bulk');
    bulk.addMethod('POST', new apigateway.LambdaIntegration(bulkFetchFn));

    // Single flag: /v1/flags/{id}
    const flagById = flags.addResource('{id}');
    flagById.addMethod('GET',    new apigateway.LambdaIntegration(getByIdFn), {
      requestValidator,
      requestParameters: { 'method.request.path.id': true },
    });
    flagById.addMethod('PUT',    new apigateway.LambdaIntegration(updateFn), {
      requestValidator,
      requestParameters: { 'method.request.path.id': true },
      requestModels: { 'application/json': updateFlagModel },
    });
    flagById.addMethod('DELETE', new apigateway.LambdaIntegration(deleteFn), {
      requestValidator,
      requestParameters: { 'method.request.path.id': true },
    });

    // Actions: /v1/flags/{id}/enable  &  /v1/flags/{id}/disable
    const enableResource  = flagById.addResource('enable');
    const disableResource = flagById.addResource('disable');
    const restoreResource = flagById.addResource('restore');

    enableResource.addMethod('PATCH',  new apigateway.LambdaIntegration(enableFn));
    disableResource.addMethod('PATCH', new apigateway.LambdaIntegration(disableFn));
    restoreResource.addMethod('PATCH', new apigateway.LambdaIntegration(restoreFn));

    // ─────────────────────────────────────────────────────────────
    // CloudFront Distribution
    // ─────────────────────────────────────────────────────────────
    const distribution = new cloudfront.Distribution(this, 'FeatureFlagsCDN', {
      comment: `${PROJECT_CALLSIGN}-cloudfront-${environment}`,
      defaultBehavior: {
        origin: new origins.RestApiOrigin(api),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
        cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED, // Flags need real-time values
        originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER,
      },
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100, // US, Canada, Europe only — cost savings
    });

    // ─────────────────────────────────────────────────────────────
    // Stack Outputs
    // ─────────────────────────────────────────────────────────────
    new cdk.CfnOutput(this, 'ApiUrl', {
      value: api.url,
      description: 'API Gateway URL',
      exportName: `${PROJECT_CALLSIGN}-api-url-${environment}`,
    });

    new cdk.CfnOutput(this, 'CloudFrontUrl', {
      value: `https://${distribution.distributionDomainName}`,
      description: 'CloudFront Distribution URL',
      exportName: `${PROJECT_CALLSIGN}-cloudfront-url-${environment}`,
    });

    new cdk.CfnOutput(this, 'DynamoDBTableName', {
      value: table.tableName,
      description: 'DynamoDB Table Name',
      exportName: `${PROJECT_CALLSIGN}-table-name-${environment}`,
    });
  }
}
