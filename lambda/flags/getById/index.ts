// lambda/flags/getById/index.ts
// GET /v1/flags/{id} — Get a feature flag by ID
import { DynamoDB } from 'aws-sdk';
import { success, error } from '../../shared/response';

const dynamo = new DynamoDB.DocumentClient();
const TABLE = process.env.TABLE_NAME!;

export const handler = async (event: AWSLambda.APIGatewayProxyEvent) => {
  try {
    const id = event.pathParameters?.id;
    if (!id) {
      return error('Flag ID is required', 400);
    }

    const result = await dynamo.get({
      TableName: TABLE,
      Key: { id },
    }).promise();

    if (!result.Item) {
      return error(`Feature flag '${id}' not found`, 404);
    }

    // Map DynamoDB string booleans back to actual booleans for the response
    const flag = mapItem(result.Item);

    return success({ flag });
  } catch (err) {
    console.error('Get flag error:', err);
    return error('Internal server error', 500);
  }
};

// Maps DynamoDB stored item (string booleans for GSI) back to proper FeatureFlag shape
export function mapItem(item: Record<string, unknown>) {
  return {
    id: item.id,
    enabled: item.enabledBool ?? item.enabled === 'true',
    description: item.description,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    deleted: item.deletedBool ?? item.deleted === 'true',
  };
}
