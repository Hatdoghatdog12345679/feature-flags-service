// lambda/flags/bulkFetch/index.ts
// POST /v1/flags/bulk — Bulk fetch feature flags by array of IDs
import { DynamoDB } from 'aws-sdk';
import { success, error } from '../../shared/response';
import { mapItem } from '../getById/index';

const dynamo = new DynamoDB.DocumentClient();

export const handler = async (event: AWSLambda.APIGatewayProxyEvent) => {
  try {
    if (!event.body) return error('Request body is required', 400);

    const body: { ids: string[] } = JSON.parse(event.body);

    if (!Array.isArray(body.ids) || body.ids.length === 0) {
      return error('ids must be a non-empty array of strings', 400);
    }

    // DynamoDB BatchGetItem supports max 100 items per request
    if (body.ids.length > 100) {
      return error('Maximum 100 IDs per bulk fetch request', 400);
    }

    const keys = body.ids.map(id => ({ id }));

    const table = process.env.TABLE_NAME!;
    const result = await dynamo.batchGet({
      RequestItems: {
        [table]: { Keys: keys },
      },
    }).promise();

    const items = (result.Responses?.[table] || []) as Record<string, unknown>[];
    const flags = items.map(mapItem);

    // Report any IDs not found
    const foundIds = new Set(flags.map((f: Record<string, unknown>) => f.id));
    const notFound = body.ids.filter(id => !foundIds.has(id));

    return success({
      flags,
      count: flags.length,
      ...(notFound.length > 0 && { notFound }),
    });
  } catch (err) {
    console.error('Bulk fetch flags error:', err);
    return error('Internal server error', 500);
  }
};
