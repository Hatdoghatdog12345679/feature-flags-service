// lambda/flags/update/index.ts
// PUT /v1/flags/{id} — Full update of a feature flag
import { DynamoDB } from 'aws-sdk';
import { success, error } from '../../shared/response';
import { UpdateFlagBody } from '../../shared/types';

const dynamo = new DynamoDB.DocumentClient();
const TABLE = process.env.TABLE_NAME!;

export const handler = async (event: AWSLambda.APIGatewayProxyEvent) => {
  try {
    const id = event.pathParameters?.id;
    if (!id) return error('Flag ID is required', 400);
    if (!event.body) return error('Request body is required', 400);

    const body: UpdateFlagBody = JSON.parse(event.body);

    if (body.description !== undefined && typeof body.description !== 'string') {
      return error('description must be a string', 400);
    }
    if (body.enabled !== undefined && typeof body.enabled !== 'boolean') {
      return error('enabled must be a boolean', 400);
    }

    const now = new Date().toISOString();

    // Build dynamic update expression
    const expressionParts: string[] = ['updatedAt = :updatedAt'];
    const expressionValues: Record<string, unknown> = { ':updatedAt': now };
    const expressionNames: Record<string, string> = {};

    if (body.description !== undefined) {
      expressionParts.push('#desc = :desc');
      expressionValues[':desc'] = body.description.trim();
      expressionNames['#desc'] = 'description'; // 'description' is not reserved, but using alias is safe
    }

    if (body.enabled !== undefined) {
      expressionParts.push('enabled = :enabled, enabledBool = :enabledBool');
      expressionValues[':enabled'] = body.enabled.toString(); // GSI string key
      expressionValues[':enabledBool'] = body.enabled;
    }

    // ACID: attribute_exists(id) ensures we only update existing, non-deleted records
    await dynamo.update({
      TableName: TABLE,
      Key: { id },
      UpdateExpression: `SET ${expressionParts.join(', ')}`,
      ExpressionAttributeValues: {
        ...expressionValues,
        ':notDeleted': 'false',
      },
      ConditionExpression: 'attribute_exists(id) AND deleted = :notDeleted',
      ...(Object.keys(expressionNames).length > 0 && { ExpressionAttributeNames: expressionNames }),
      ReturnValues: 'ALL_NEW',
    }).promise();

    // Fetch and return updated item
    const updated = await dynamo.get({ TableName: TABLE, Key: { id } }).promise();
    const flag = {
      id: updated.Item!.id,
      enabled: updated.Item!.enabledBool,
      description: updated.Item!.description,
      createdAt: updated.Item!.createdAt,
      updatedAt: updated.Item!.updatedAt,
      deleted: updated.Item!.deletedBool,
    };

    return success({ flag });
  } catch (err: unknown) {
    if ((err as { code?: string }).code === 'ConditionalCheckFailedException') {
      return error('Feature flag not found or has been deleted', 404);
    }
    console.error('Update flag error:', err);
    return error('Internal server error', 500);
  }
};
