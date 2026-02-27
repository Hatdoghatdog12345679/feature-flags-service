// lambda/flags/disable/index.ts
// PATCH /v1/flags/{id}/disable — Disable a feature flag
import { DynamoDB } from 'aws-sdk';
import { success, error } from '../../shared/response';

const dynamo = new DynamoDB.DocumentClient();
const TABLE = process.env.TABLE_NAME!;

export const handler = async (event: AWSLambda.APIGatewayProxyEvent) => {
  try {
    const id = event.pathParameters?.id;
    if (!id) return error('Flag ID is required', 400);

    const now = new Date().toISOString();

    // ACID: Ensure flag exists and is not deleted before disabling
    await dynamo.update({
      TableName: TABLE,
      Key: { id },
      UpdateExpression: 'SET enabled = :enabled, enabledBool = :enabledBool, updatedAt = :updatedAt',
      ExpressionAttributeValues: {
        ':enabled': 'false',
        ':enabledBool': false,
        ':updatedAt': now,
        ':notDeleted': 'false',
      },
      ConditionExpression: 'attribute_exists(id) AND deleted = :notDeleted',
    }).promise();

    return success({ message: `Feature flag '${id}' has been disabled`, id, enabled: false });
  } catch (err: unknown) {
    if ((err as { code?: string }).code === 'ConditionalCheckFailedException') {
      return error('Feature flag not found or has been deleted', 404);
    }
    console.error('Disable flag error:', err);
    return error('Internal server error', 500);
  }
};
