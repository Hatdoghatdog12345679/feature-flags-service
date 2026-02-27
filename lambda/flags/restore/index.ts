// lambda/flags/restore/index.ts
// PATCH /v1/flags/{id}/restore — Restore a soft-deleted feature flag
import { DynamoDB } from 'aws-sdk';
import { success, error } from '../../shared/response';

const dynamo = new DynamoDB.DocumentClient();
const TABLE = process.env.TABLE_NAME!;

export const handler = async (event: AWSLambda.APIGatewayProxyEvent) => {
  try {
    const id = event.pathParameters?.id;
    if (!id) return error('Flag ID is required', 400);

    const now = new Date().toISOString();

    // ACID: ConditionExpression ensures item exists AND IS deleted (can only restore deleted flags)
    await dynamo.update({
      TableName: TABLE,
      Key: { id },
      UpdateExpression: 'SET deleted = :deleted, deletedBool = :deletedBool, updatedAt = :updatedAt',
      ExpressionAttributeValues: {
        ':deleted': 'false',
        ':deletedBool': false,
        ':updatedAt': now,
        ':isDeleted': 'true',
      },
      ConditionExpression: 'attribute_exists(id) AND deleted = :isDeleted',
    }).promise();

    // Fetch and return restored item
    const result = await dynamo.get({ TableName: TABLE, Key: { id } }).promise();
    const flag = {
      id: result.Item!.id,
      enabled: result.Item!.enabledBool,
      description: result.Item!.description,
      createdAt: result.Item!.createdAt,
      updatedAt: result.Item!.updatedAt,
      deleted: result.Item!.deletedBool,
    };

    return success({ message: `Feature flag '${id}' has been restored`, flag });
  } catch (err: unknown) {
    if ((err as { code?: string }).code === 'ConditionalCheckFailedException') {
      return error('Feature flag not found or is not deleted', 404);
    }
    console.error('Restore flag error:', err);
    return error('Internal server error', 500);
  }
};
