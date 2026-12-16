// Hand-maintained OpenAPI 3.1 description of the REST v1 surface. Kept in
// code (not a YAML file) so handlers and docs cannot drift apart silently —
// the v1 route tests assert the documented paths exist.
export const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: "Oyente API",
    version: "1.0.0",
    description:
      "Send one audio excerpt to one to four audio-capable models and get structured first-listen analysis back. Stateless per request: send audio as base64, name models, and supply a template or prompt. Errors use RFC 9457 problem+json.",
  },
  servers: [{ url: "/" }],
  security: [{ ApiKeyAuth: [] }],
  components: {
    securitySchemes: {
      ApiKeyAuth: {
        type: "apiKey",
        in: "header",
        name: "X-API-Key",
        description:
          "Oyente API key (oy_...), or Authorization: Bearer <key>. Mint keys with `npm run -s oyente -- keys create`. Scopes: listen:run, runs:read, discovery:read.",
      },
    },
    schemas: {
      Problem: {
        type: "object",
        required: ["title", "status", "detail"],
        properties: {
          type: { type: "string" },
          title: { type: "string" },
          status: { type: "integer" },
          detail: { type: "string" },
        },
      },
      ModelRef: {
        oneOf: [
          { type: "string" },
          {
            type: "object",
            required: ["id"],
            properties: {
              id: { type: "string", example: "google/gemini-3.8-flash" },
              provider: { type: "string" },
            },
          },
        ],
      },
      CreateEvaluationRequest: {
        type: "object",
        required: ["audio", "durationSeconds", "models"],
        properties: {
          audio: {
            type: "object",
            required: ["base64"],
            properties: {
              base64: { type: "string", description: "Base64-encoded excerpt (max ~20 MiB decoded)." },
              format: { type: "string", enum: ["mp3", "wav", "flac", "ogg", "m4a", "aac"], default: "mp3" },
              name: { type: "string" },
              mimeType: { type: "string" },
            },
          },
          durationSeconds: { type: "number", maximum: 120 },
          startSeconds: { type: "number", default: 0 },
          endSeconds: { type: "number", description: "Defaults to durationSeconds." },
          models: { type: "array", minItems: 1, maxItems: 4, items: { $ref: "#/components/schemas/ModelRef" } },
          template: { type: "string", description: "Prompt template label (exactly one of template/prompt)." },
          prompt: { type: "string", description: "Custom prompt (exactly one of template/prompt)." },
          contextId: { type: "string", description: "Group related runs (e.g. mix-critique-revise loops)." },
          contextText: { type: "string", description: "Background data appended to the prompt, delimited as untrusted context." },
          temperature: { type: "number", minimum: 0, maximum: 2 },
          maxTokens: { type: "integer", minimum: 1 },
          reasoning: {
            type: "object",
            description:
              "Reasoning budget preference (exactly one of effort/maxTokens). Omit for the auto policy: ~50% of maxTokens, catalog-gated per model. Efforts are clamped to each model's catalog-supported list; exact budgets convert to the nearest effort bucket on effort-only models.",
            properties: {
              effort: { type: "string", enum: ["none", "minimal", "low", "medium", "high", "xhigh", "max"] },
              maxTokens: { type: "integer", minimum: 1 },
            },
          },
        },
      },
      Response: {
        type: "object",
        properties: {
          model: { type: ["string", "null"] },
          status: { type: "string", enum: ["success", "failure"] },
          error: { type: ["string", "null"] },
          finishReason: { type: ["string", "null"] },
          latencyMs: { type: ["number", "null"] },
          usage: {
            type: ["object", "null"],
            properties: {
              promptTokens: { type: ["integer", "null"] },
              completionTokens: { type: ["integer", "null"] },
              costUsd: { type: ["number", "null"] },
            },
          },
          summary: { type: ["string", "null"] },
          observations: { type: "array", items: { type: "string" } },
          interpretations: { type: "array", items: { type: "string" } },
          uncertainties: { type: "array", items: { type: "string" } },
        },
      },
      Evaluation: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          status: { type: "string" },
          mock: { type: "boolean" },
          contextId: { type: ["string", "null"] },
          costUsdTotal: { type: "number" },
          responses: { type: "array", items: { $ref: "#/components/schemas/Response" } },
        },
      },
    },
  },
  paths: {
    "/api/v1/evaluations": {
      post: {
        summary: "Run one excerpt against 1–4 models",
        parameters: [
          {
            name: "Idempotency-Key",
            in: "header",
            required: false,
            schema: { type: "string" },
            description: "Retry-safe: same key + same body returns the original run with 200.",
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/CreateEvaluationRequest" },
            },
          },
        },
        responses: {
          "201": { description: "Created", content: { "application/json": { schema: { $ref: "#/components/schemas/Evaluation" } } } },
          "402": { description: "API-key spend limit reached", content: { "application/problem+json": { schema: { $ref: "#/components/schemas/Problem" } } } },
          "409": { description: "Idempotency-Key reused with a different body", content: { "application/problem+json": { schema: { $ref: "#/components/schemas/Problem" } } } },
          default: { description: "Error", content: { "application/problem+json": { schema: { $ref: "#/components/schemas/Problem" } } } },
        },
      },
      get: {
        summary: "List evaluations visible to this key (scope: runs:read)",
        responses: { "200": { description: "OK" } },
      },
    },
    "/api/v1/evaluations/{id}": {
      get: {
        summary: "Fetch one evaluation (scope: runs:read)",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: {
          "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Evaluation" } } } },
          "404": { description: "Not found (or not owned by this key)", content: { "application/problem+json": { schema: { $ref: "#/components/schemas/Problem" } } } },
        },
      },
    },
    "/api/v1/models": {
      get: {
        summary: "List audio-capable OpenRouter models (scope: discovery:read)",
        responses: { "200": { description: "OK" } },
      },
    },
    "/api/v1/templates": {
      get: {
        summary: "List prompt templates (scope: discovery:read)",
        responses: { "200": { description: "OK" } },
      },
    },
    "/api/v1/usage": {
      get: {
        summary: "This key's spend against its limit",
        responses: { "200": { description: "OK" } },
      },
    },
    "/api/v1/openapi.json": {
      get: {
        summary: "This document",
        security: [],
        responses: { "200": { description: "OK" } },
      },
    },
  },
} as const;
