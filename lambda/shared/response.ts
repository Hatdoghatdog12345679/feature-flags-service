// lambda/shared/response.ts
// Consistent API response structure across all Lambda functions

export const corsHeaders = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
};

export const success = (data: unknown, statusCode = 200) => ({
  statusCode,
  headers: corsHeaders,
  body: JSON.stringify({ success: true, data }),
});

export const error = (message: string, statusCode = 400) => ({
  statusCode,
  headers: corsHeaders,
  body: JSON.stringify({ success: false, error: { message } }),
});
