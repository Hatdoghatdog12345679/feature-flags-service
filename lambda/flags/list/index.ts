// lambda/flags/list/index.ts
// GET /v1/flags — List all non-deleted feature flags (with optional filters)
import { DynamoDB } from 'aws-sdk';
import { success, error } from '../../shared/response';
import { mapItem } from '../getById/index';

const dynamo = new DynamoDB.DocumentClient();
const TABLE = process.env.TABLE_NAME!;

export const handler = async (event: AWSLambda.APIGatewayProxyEvent) => {
  try {
    const queryParams = event.queryStringParameters || {};

    // Optional filter: ?enabled=true | false
    // Optional filter: ?includeDeleted=true (default: false — only show non-deleted)
    const includeDeleted = queryParams.includeDeleted === 'true';
    const enabledFilter  = queryParams.enabled; // 'true' | 'false' | undefined

    let items: Record<string, unknown>[] = [];

    if (enabledFilter !== undefined) {
      // Use EnabledIndex GSI to filter by enabled status
      const result = await dynamo.query({
        TableName: TABLE,
        IndexName: 'EnabledIndex',
        KeyConditionExpression: 'enabled = :enabledVal',
        ExpressionAttributeValues: {
          ':enabledVal': enabledFilter, // GSI key is stored as string
        },
        // Also filter out deleted items unless explicitly requested
        ...(!includeDeleted && {
          FilterExpression: 'deleted = :notDeleted',
          ExpressionAttributeValues: {
            ':enabledVal': enabledFilter,
            ':notDeleted': 'false',
          },
        }),
      }).promise();
      items = (result.Items || []) as Record<string, unknown>[];
    } else {
      // Scan all items — filter deleted server-side
      const filterExpr = includeDeleted ? undefined : 'deleted = :notDeleted';
      const result = await dynamo.scan({
        TableName: TABLE,
        ...(filterExpr && {
          FilterExpression: filterExpr,
          ExpressionAttributeValues: { ':notDeleted': 'false' },
        }),
      }).promise();
      items = (result.Items || []) as Record<string, unknown>[];
    }

    const flags = items.map(mapItem);

    return success({
      flags,
      count: flags.length,
    });
  } catch (err) {
    console.error('List flags error:', err);
    return error('Internal server error', 500);
  }
};
