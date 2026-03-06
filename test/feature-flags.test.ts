// test/feature-flags.test.ts
// Unit tests for all Lambda handlers using Jest

import { handler as createHandler }    from '../lambda/flags/create/index';
import { handler as getByIdHandler }   from '../lambda/flags/getById/index';
import { handler as listHandler }      from '../lambda/flags/list/index';
import { handler as updateHandler }    from '../lambda/flags/update/index';
import { handler as deleteHandler }    from '../lambda/flags/delete/index';
import { handler as enableHandler }    from '../lambda/flags/enable/index';
import { handler as disableHandler }   from '../lambda/flags/disable/index';
import { handler as bulkFetchHandler } from '../lambda/flags/bulkFetch/index';
import { handler as restoreHandler }   from '../lambda/flags/restore/index';

// ─────────────────────────────────────────────────────────────
// Mock AWS SDK DynamoDB.DocumentClient
// ─────────────────────────────────────────────────────────────
const mockPut    = jest.fn();
const mockGet    = jest.fn();
const mockScan   = jest.fn();
const mockQuery  = jest.fn();
const mockUpdate = jest.fn();
const mockBatchGet = jest.fn();

jest.mock('aws-sdk', () => ({
  DynamoDB: {
    DocumentClient: jest.fn().mockImplementation(() => ({
      put:      (params: unknown) => ({ promise: () => mockPut(params) }),
      get:      (params: unknown) => ({ promise: () => mockGet(params) }),
      scan:     (params: unknown) => ({ promise: () => mockScan(params) }),
      query:    (params: unknown) => ({ promise: () => mockQuery(params) }),
      update:   (params: unknown) => ({ promise: () => mockUpdate(params) }),
      batchGet: (params: unknown) => ({ promise: () => mockBatchGet(params) }),
    })),
  },
}));

// Set required environment variables
process.env.TABLE_NAME = 'ffs-dynamodb-test';
process.env.ENVIRONMENT = 'test';

// Helper to build fake API Gateway event
const buildEvent = (overrides: Partial<AWSLambda.APIGatewayProxyEvent> = {}): AWSLambda.APIGatewayProxyEvent => ({
  httpMethod: 'GET',
  path: '/',
  pathParameters: null,
  queryStringParameters: null,
  headers: {},
  multiValueHeaders: {},
  multiValueQueryStringParameters: null,
  isBase64Encoded: false,
  body: null,
  requestContext: {} as AWSLambda.APIGatewayEventRequestContext,
  resource: '',
  stageVariables: null,
  ...overrides,
});

const sampleFlag = {
  id: 'flag-001',
  enabled: 'false',
  enabledBool: false,
  description: 'Dark mode toggle',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
  deleted: 'false',
  deletedBool: false,
};

beforeEach(() => {
  jest.clearAllMocks();
});

// ─────────────────────────────────────────────────────────────
// CREATE
// ─────────────────────────────────────────────────────────────
describe('Create Feature Flag', () => {
  it('creates a flag successfully and returns 201', async () => {
    mockPut.mockResolvedValue({});

    const event = buildEvent({
      httpMethod: 'POST',
      body: JSON.stringify({ description: 'New feature flag' }),
    });

    const res = await createHandler(event);
    expect(res.statusCode).toBe(201);

    const body = JSON.parse(res.body);
    expect(body.success).toBe(true);
    expect(body.data.flag.description).toBe('New feature flag');
    expect(body.data.flag.enabled).toBe(false);
    expect(body.data.flag.deleted).toBe(false);
  });

  it('returns 400 when description is missing', async () => {
    const event = buildEvent({ body: JSON.stringify({ enabled: true }) });
    const res = await createHandler(event);
    expect(res.statusCode).toBe(400);
  });

  it('returns 400 when body is missing', async () => {
    const event = buildEvent({ body: null });
    const res = await createHandler(event);
    expect(res.statusCode).toBe(400);
  });

  it('returns 409 when flag ID already exists', async () => {
    const conditionalError = Object.assign(new Error('Conflict'), {
      code: 'ConditionalCheckFailedException',
    });
    mockPut.mockRejectedValue(conditionalError);

    const event = buildEvent({
      body: JSON.stringify({ id: 'existing-flag', description: 'Duplicate' }),
    });
    const res = await createHandler(event);
    expect(res.statusCode).toBe(409);
  });
});

// ─────────────────────────────────────────────────────────────
// GET BY ID
// ─────────────────────────────────────────────────────────────
describe('Get Feature Flag By ID', () => {
  it('returns a flag when it exists', async () => {
    mockGet.mockResolvedValue({ Item: sampleFlag });

    const event = buildEvent({ pathParameters: { id: 'flag-001' } });
    const res = await getByIdHandler(event);

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.data.flag.id).toBe('flag-001');
    expect(body.data.flag.enabled).toBe(false);
  });

  it('returns 404 when flag does not exist', async () => {
    mockGet.mockResolvedValue({ Item: undefined });

    const event = buildEvent({ pathParameters: { id: 'nonexistent' } });
    const res = await getByIdHandler(event);
    expect(res.statusCode).toBe(404);
  });

  it('returns 400 when ID is missing', async () => {
    const event = buildEvent({ pathParameters: null });
    const res = await getByIdHandler(event);
    expect(res.statusCode).toBe(400);
  });
});

// ─────────────────────────────────────────────────────────────
// LIST
// ─────────────────────────────────────────────────────────────
describe('List Feature Flags', () => {
  it('returns a list of non-deleted flags', async () => {
    mockScan.mockResolvedValue({ Items: [sampleFlag] });

    const event = buildEvent({ queryStringParameters: null });
    const res = await listHandler(event);

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.data.count).toBe(1);
    expect(Array.isArray(body.data.flags)).toBe(true);
  });

  it('filters by enabled status', async () => {
    mockQuery.mockResolvedValue({ Items: [sampleFlag] });

    const event = buildEvent({ queryStringParameters: { enabled: 'false' } });
    const res = await listHandler(event);
    expect(res.statusCode).toBe(200);
  });
});

// ─────────────────────────────────────────────────────────────
// UPDATE
// ─────────────────────────────────────────────────────────────
describe('Update Feature Flag', () => {
  it('updates a flag successfully', async () => {
    mockUpdate.mockResolvedValue({});
    mockGet.mockResolvedValue({ Item: { ...sampleFlag, description: 'Updated desc', enabledBool: true, deletedBool: false } });

    const event = buildEvent({
      pathParameters: { id: 'flag-001' },
      body: JSON.stringify({ description: 'Updated desc', enabled: true }),
    });
    const res = await updateHandler(event);
    expect(res.statusCode).toBe(200);
  });

  it('returns 404 when flag not found', async () => {
    const conditionalError = Object.assign(new Error('Not found'), {
      code: 'ConditionalCheckFailedException',
    });
    mockUpdate.mockRejectedValue(conditionalError);

    const event = buildEvent({
      pathParameters: { id: 'ghost' },
      body: JSON.stringify({ description: 'Hello' }),
    });
    const res = await updateHandler(event);
    expect(res.statusCode).toBe(404);
  });

  it('fails to update a flag after it has been deleted', async () => {
    const conditionalError = Object.assign(new Error('Deleted'), {
      code: 'ConditionalCheckFailedException',
    });
    mockUpdate.mockRejectedValue(conditionalError);

    const event = buildEvent({
      pathParameters: { id: 'deleted' },
      body: JSON.stringify({ description: 'Should not work' }),
    });
    const res = await updateHandler(event);
    expect(res.statusCode).toBe(404);
  });

  it('concurrent updates should cause one to fail', async () => {
    // first call succeeds, second fails due to conditional check
    mockUpdate
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(Object.assign(new Error('Conflict'), {
        code: 'ConditionalCheckFailedException',
      }));

    const event = buildEvent({
      pathParameters: { id: 'flag-001' },
      body: JSON.stringify({ description: 'New desc' }),
    });

    const first = await updateHandler(event);
    expect(first.statusCode).toBe(200);

    const second = await updateHandler(event);
    expect(second.statusCode).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────────
// DELETE (SOFT)
// ─────────────────────────────────────────────────────────────
describe('Soft Delete Feature Flag', () => {
  it('soft deletes a flag and returns 204', async () => {
    mockUpdate.mockResolvedValue({});

    const event = buildEvent({
      httpMethod: 'DELETE',
      pathParameters: { id: 'flag-001' },
    });
    const res = await deleteHandler(event);
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
  });

  it('returns 404 if flag already deleted', async () => {
    const conditionalError = Object.assign(new Error('Already deleted'), {
      code: 'ConditionalCheckFailedException',
    });
    mockUpdate.mockRejectedValue(conditionalError);

    const event = buildEvent({ pathParameters: { id: 'gone' } });
    const res = await deleteHandler(event);
    expect(res.statusCode).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────────
// ENABLE
// ─────────────────────────────────────────────────────────────
describe('Enable Feature Flag', () => {
  it('enables a flag successfully', async () => {
    mockUpdate.mockResolvedValue({});

    const event = buildEvent({ pathParameters: { id: 'flag-001' } });
    const res = await enableHandler(event);
    expect(res.statusCode).toBe(200);

    const body = JSON.parse(res.body);
    expect(body.data.enabled).toBe(true);
  });

  it('returns 404 for deleted flag', async () => {
    const conditionalError = Object.assign(new Error('Deleted'), {
      code: 'ConditionalCheckFailedException',
    });
    mockUpdate.mockRejectedValue(conditionalError);

    const event = buildEvent({ pathParameters: { id: 'deleted-flag' } });
    const res = await enableHandler(event);
    expect(res.statusCode).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────────
// DISABLE
// ─────────────────────────────────────────────────────────────
describe('Disable Feature Flag', () => {
  it('disables a flag successfully', async () => {
    mockUpdate.mockResolvedValue({});

    const event = buildEvent({ pathParameters: { id: 'flag-001' } });
    const res = await disableHandler(event);
    expect(res.statusCode).toBe(200);

    const body = JSON.parse(res.body);
    expect(body.data.enabled).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────
// BULK FETCH
// ─────────────────────────────────────────────────────────────
describe('Bulk Fetch Feature Flags', () => {
  it('fetches multiple flags by IDs', async () => {
    mockBatchGet.mockResolvedValue({ Responses: { 'ffs-dynamodb-test': [sampleFlag] } });

    const event = buildEvent({
      body: JSON.stringify({ ids: ['flag-001', 'flag-002'] }),
    });
    const res = await bulkFetchHandler(event);
    expect(res.statusCode).toBe(200);

    const body = JSON.parse(res.body);
    expect(body.data.count).toBe(1);
    expect(body.data.notFound).toContain('flag-002');
  });

  it('returns 400 when more than 100 IDs requested', async () => {
    const ids = Array.from({ length: 101 }, (_, i) => `flag-${i}`);
    const event = buildEvent({ body: JSON.stringify({ ids }) });
    const res = await bulkFetchHandler(event);
    expect(res.statusCode).toBe(400);
  });

  it('returns 400 when ids is empty', async () => {
    const event = buildEvent({ body: JSON.stringify({ ids: [] }) });
    const res = await bulkFetchHandler(event);
    expect(res.statusCode).toBe(400);
  });
});

// ─────────────────────────────────────────────────────────────
// RESTORE
// ─────────────────────────────────────────────────────────────
describe('Restore Deleted Feature Flag', () => {
  it('restores a soft-deleted flag', async () => {
    mockUpdate.mockResolvedValue({});
    mockGet.mockResolvedValue({ Item: { ...sampleFlag, deleted: 'false', deletedBool: false } });

    const event = buildEvent({ pathParameters: { id: 'flag-001' } });
    const res = await restoreHandler(event);
    expect(res.statusCode).toBe(200);

    const body = JSON.parse(res.body);
    expect(body.data.flag.deleted).toBe(false);
  });

  it('returns 404 when flag is not deleted', async () => {
    const conditionalError = Object.assign(new Error('Not deleted'), {
      code: 'ConditionalCheckFailedException',
    });
    mockUpdate.mockRejectedValue(conditionalError);

    const event = buildEvent({ pathParameters: { id: 'active-flag' } });
    const res = await restoreHandler(event);
    expect(res.statusCode).toBe(404);
  });
});
