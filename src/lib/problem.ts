// RFC 9457 problem details for the REST v1 surface. Throw ApiProblemError
// anywhere in a v1 handler; the route converts it to application/problem+json.
export class ApiProblemError extends Error {
  status: number;
  title: string;
  extra?: Record<string, unknown>;
  constructor(status: number, title: string, detail: string, extra?: Record<string, unknown>) {
    super(detail);
    this.name = "ApiProblemError";
    this.status = status;
    this.title = title;
    this.extra = extra;
  }
}

export function problemResponse(error: ApiProblemError) {
  return new Response(
    JSON.stringify({
      type: "about:blank",
      title: error.title,
      status: error.status,
      detail: error.message,
      ...error.extra,
    }),
    {
      status: error.status,
      headers: { "Content-Type": "application/problem+json" },
    },
  );
}

export const badRequest = (detail: string, extra?: Record<string, unknown>) =>
  new ApiProblemError(400, "Invalid request", detail, extra);
export const unauthorized = (detail: string) =>
  new ApiProblemError(401, "Authentication required", detail);
export const forbidden = (detail: string) =>
  new ApiProblemError(403, "Insufficient scope", detail);
export const notFound = (detail: string) =>
  new ApiProblemError(404, "Not found", detail);
export const paymentRequired = (detail: string) =>
  new ApiProblemError(402, "Spend limit reached", detail);
export const conflict = (detail: string) =>
  new ApiProblemError(409, "Conflict", detail);
