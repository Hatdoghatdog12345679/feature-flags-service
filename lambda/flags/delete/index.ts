// lambda/flags/delete/index.ts
// DELETE /v1/flags/{id} — Soft delete a feature flag (sets deleted=true)
import { DynamoDB } from 'aws-sdk';
import { success, error } from '../../shared/response';

const dynamo = new DynamoDB.DocumentClient();
const TABLE = process.env.TABLE_NAME!;

export const handler = async (event: AWSLambda.APIGatewayProxyEvent) => {
  try {
    const id = event.pathParameters?.id;
    if (!id) return error('Flag ID is required', 400);

    const now = new Date().toISOString();

    // Soft delete: set deleted=true and disable the flag
    // ACID: ConditionExpression ensures item exists AND isn't already deleted
    await dynamo.update({
      TableName: TABLE,
      Key: { id },
      UpdateExpression: 'SET deleted = :deleted, deletedBool = :deletedBool, enabled = :disabled, enabledBool = :disabledBool, updatedAt = :updatedAt',
      ExpressionAttributeValues: {
        ':deleted': 'true',
        ':deletedBool': true,
        ':disabled': 'false',
        ':disabledBool': false,
        ':updatedAt': now,
        ':notDeleted': 'false',
      },
      ConditionExpression: 'attribute_exists(id) AND deleted = :notDeleted',
    }).promise();

    // 204 No Content — standard for successful DELETE
    return {
      statusCode: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type,Authorization',
      },
      body: '',
    };
  } catch (err: unknown) {
    if ((err as { code?: string }).code === 'ConditionalCheckFailedException') {
      return error('Feature flag not found or already deleted', 404);
    }
    console.error('Delete flag error:', err);
    return error('Internal server error', 500);
  }
};
