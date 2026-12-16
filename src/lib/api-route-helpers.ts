import { authenticateRequest, type Principal } from "./api-auth";
import { ApiProblemError, problemResponse } from "./problem";
import { EvaluationInputError } from "./run-evaluation";

export async function authenticate(headers: Headers): Promise<Principal> {
  const store = await import("./store");
  return authenticateRequest(headers, {
    findByHash: (hash) => store.findApiKeyByHash(hash),
    touch: (id) => store.touchApiKey(id),
  });
}

export function toProblemResponse(error: unknown): Response {
  if (error instanceof ApiProblemError) return problemResponse(error);
  if (error instanceof EvaluationInputError)
    return problemResponse(
      new ApiProblemError(
        error.status,
        error.status === 413 ? "Audio too large" : "Invalid request",
        error.message,
      ),
    );
  console.error(error);
  return problemResponse(
    new ApiProblemError(500, "Internal error", "Could not execute the request."),
  );
}
