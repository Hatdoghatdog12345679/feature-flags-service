// lambda/flags/create/index.ts
// POST /v1/flags — Create a new feature flag
import { DynamoDB } from 'aws-sdk';
import { v4 as uuidv4 } from 'uuid';
import { success, error } from '../../shared/response';
import { CreateFlagBody, FeatureFlag } from '../../shared/types';

const dynamo = new DynamoDB.DocumentClient();
const TABLE = process.env.TABLE_NAME!;

export const handler = async (event: AWSLambda.APIGatewayProxyEvent) => {
  try {
    if (!event.body) {
      return error('Request body is required', 400);
    }

    const body: CreateFlagBody = JSON.parse(event.body);

    if (!body.description || typeof body.description !== 'string') {
      return error('description is required and must be a string', 400);
    }

    const now = new Date().toISOString();
    const item: FeatureFlag = {
      id: body.id || uuidv4(),
      enabled: body.enabled ?? false,   // default: disabled
      description: body.description.trim(),
      createdAt: now,
      updatedAt: now,
      deleted: false,
    };

    // ACID: ConditionExpression prevents overwriting an existing flag
    // attribute_not_exists(id) ensures Atomicity + Consistency
    await dynamo.put({
      TableName: TABLE,
      Item: {
        ...item,
        // GSI keys must be strings in DynamoDB
        enabled: item.enabled.toString(),
        deleted: item.deleted.toString(),
        // Store original booleans separately for application use
        enabledBool: item.enabled,
        deletedBool: item.deleted,
      },
      ConditionExpression: 'attribute_not_exists(id)',
    }).promise();

    return success({ flag: item }, 201);
  } catch (err: unknown) {
    if ((err as { code?: string }).code === 'ConditionalCheckFailedException') {
      return error('A feature flag with this ID already exists', 409);
    }
    console.error('Create flag error:', err);
    return error('Internal server error', 500);
  }
};
