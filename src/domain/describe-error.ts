/**
 * What is safe to log about an error. Whole errors aren't: database errors
 * carry query parameters, and provider errors carry the request and response.
 */
export function describeError(error: unknown) {
  let root = error;
  while (root instanceof Error) {
    const inner = root.cause ?? ("lastError" in root ? root.lastError : undefined);
    if (!(inner instanceof Error)) break;
    root = inner;
  }
  if (!(root instanceof Error)) return { name: typeof root };
  return {
    name: root.name,
    message: root.message,
    ...("code" in root && { code: root.code }),
    ...("statusCode" in root && { statusCode: root.statusCode }),
  };
}
