# DeepSeek API suitability for OffScript

**Verified:** 2026-07-13
**Scope:** Official DeepSeek API documentation, status page, and legal/privacy policies only.

## Recommendation

DeepSeek is suitable as OffScript's primary itinerary-planning model. Use `deepseek-v4-flash` with thinking disabled for the normal generation, reflow, Plan B, and tweak flows; reserve `deepseek-v4-pro` for an opt-in quality tier or a retry when the Flash result fails validation. DeepSeek describes Flash as faster and highly cost-effective, with performance close to Pro on simpler agent tasks, while both current models support the same 1M context, 384K maximum output, JSON output, and tool calls ([V4 release](https://api-docs.deepseek.com/news/news260424/), [models and pricing](https://api-docs.deepseek.com/quick_start/pricing/)).

Do **not** use the model as the source of truth for current opening hours, closures, prices, travel times, weather, or reservation availability. OffScript should retrieve those facts from appropriate live services, attach source URLs and retrieval timestamps, then ask DeepSeek to rank and assemble them. This follows from DeepSeek's own warning that model output may not be factually accurate and from the Chat Completions tool contract, where the application—not the model—executes external tools ([privacy policy](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html?locale=en_US), [tool calls](https://api-docs.deepseek.com/guides/tool_calls/)).

## Current API surface

| Item | Verified value | OffScript decision |
|---|---|---|
| OpenAI-format base URL | `https://api.deepseek.com` | Use from the Cloudflare/server function only. |
| Chat endpoint | `POST /chat/completions` | Existing OpenAI-style request/response handling can be adapted. |
| Anthropic-format base URL | `https://api.deepseek.com/anthropic` | Available, but unnecessary for the core planner. |
| Authentication | `Authorization: Bearer $DEEPSEEK_API_KEY` | Store the key as a server secret; never send it to the browser. |
| Current model IDs | `deepseek-v4-flash`, `deepseek-v4-pro` | Configure the model through an environment variable with Flash as the default. |
| Retiring aliases | `deepseek-chat`, `deepseek-reasoner` cease on 2026-07-24 at 15:59 UTC | Do not ship either legacy name. |

DeepSeek calls its API OpenAI/Anthropic compatible and documents use through the corresponding SDKs. Compatibility is not identity: the DeepSeek schema uses `max_tokens`, exposes `thinking` and `reasoning_effort`, returns `reasoning_content` in thinking mode, and documents `system`, `user`, `assistant`, and `tool` messages rather than OpenAI's newer `developer` role ([first API call](https://api-docs.deepseek.com/), [Chat Completions reference](https://api-docs.deepseek.com/api/create-chat-completion/), [thinking mode](https://api-docs.deepseek.com/guides/thinking_mode)).

### Recommended request profile

- `model: "deepseek-v4-flash"`
- `thinking: { "type": "disabled" }` for normal product flows; this reduces latency and avoids exposing or replaying reasoning state.
- `response_format: { "type": "json_object" }`
- A system prompt containing the word `json`, plus a complete example of the expected itinerary shape.
- A conservative explicit `max_tokens` sized for the requested trip, rather than relying on the 384K model maximum.
- A pseudonymous `user_id` derived server-side; never an email, name, or other personal identifier.

## JSON and structured output

Both current models support JSON Output. The documented `response_format` options are `text` and `json_object`; DeepSeek does not document an OpenAI-style `json_schema` response format on the normal Chat Completions endpoint. To get valid JSON, the prompt must explicitly say `json` and should contain an output example. DeepSeek warns that JSON mode can occasionally return empty content and that an undersized `max_tokens` can truncate a document ([JSON Output guide](https://api-docs.deepseek.com/guides/json_mode/), [Chat Completions reference](https://api-docs.deepseek.com/api/create-chat-completion/)).

Therefore OffScript must still:

1. Parse the response as JSON.
2. Validate it against OffScript's own runtime schema.
3. Reject unknown/unsafe URLs and invalid dates, costs, coordinates, or enum values.
4. Retry empty, truncated, or invalid output once with a compact validation-error prompt.
5. Fall back to a usable partial itinerary or a Pro-model repair instead of discarding completed days.

DeepSeek also offers strict JSON-Schema adherence for **tool arguments**, but that feature is Beta, requires `https://api.deepseek.com/beta`, and supports only a documented subset of JSON Schema. It should not be the sole production guarantee for the itinerary response ([strict tool mode](https://api-docs.deepseek.com/guides/tool_calls/)).

## Tool calls and web search

Both V4 models support function tool calls in thinking and non-thinking modes. The normal Chat Completions API accepts up to 128 function definitions, but the model only requests a call; OffScript must execute the function and return its result. DeepSeek explicitly warns that non-strict tool arguments can be invalid JSON or contain hallucinated parameters, so every call needs server-side validation ([Chat Completions reference](https://api-docs.deepseek.com/api/create-chat-completion/), [tool calls](https://api-docs.deepseek.com/guides/tool_calls/)).

DeepSeek documents a native Web Search experience specifically through its **Anthropic interface in Claude Code**. The generic OpenAI-format Chat Completions reference only exposes application-defined function tools and does not publish a general hosted `web_search` tool contract. OffScript should therefore treat provider-hosted web search as unavailable for its production OpenAI-format integration and supply its own search/places/weather/transit functions. If the Anthropic web-search route is evaluated later, it needs a separate proof-of-concept and cost/reliability review ([Claude Code integration](https://api-docs.deepseek.com/quick_start/agent_integrations/claude_code), [Chat Completions reference](https://api-docs.deepseek.com/api/create-chat-completion/)).

For Recommendation Confidence, the model should receive structured evidence such as `sourceUrl`, `fetchedAt`, `field`, `value`, and `provider`; the UI's confidence label must be computed from that evidence, not invented by the model.

## Limits, pricing, and caching

As of verification, both models have a **1M-token context** and a documented **384K-token maximum output**. Prices are per 1M tokens ([models and pricing](https://api-docs.deepseek.com/quick_start/pricing/)):

| Model | Input, cache hit | Input, cache miss | Output | Account concurrency |
|---|---:|---:|---:|---:|
| `deepseek-v4-flash` | $0.0028 | $0.14 | $0.28 | 2,500 |
| `deepseek-v4-pro` | $0.003625 | $0.435 | $0.87 | 500 |

Context caching is enabled automatically. It only helps when later requests reuse persisted complete prefix units, is best-effort, and normally clears unused entries within hours to days. Responses report `prompt_cache_hit_tokens` and `prompt_cache_miss_tokens` ([context caching](https://api-docs.deepseek.com/guides/kv_cache/)). Keep the stable system prompt and schema example at the beginning of every request, with trip-specific content later, to maximize safe prefix reuse.

The limits page describes **concurrency**, not a requests-per-minute or tokens-per-minute quota. Concurrency is account-wide across API keys; exceeding it returns HTTP 429. Capacity increases can be requested from DeepSeek. Passing a pseudonymous `user_id` provides content-safety, KV-cache, and scheduling isolation, but does not give ordinary accounts a separate quota per end user ([rate limit and isolation](https://api-docs.deepseek.com/quick_start/rate_limit/)).

## Reliability requirements

DeepSeek's status page reports **99.85% API uptime for Apr–Jul 2026**, and its terms do not warrant uninterrupted, timely, secure, or error-free service ([service status](https://status.deepseek.com/), [Open Platform terms](https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html)). The API documents 429, 500, and 503 failures, plus an `insufficient_system_resource` completion reason; connections can emit blank-line or SSE keep-alive content while waiting ([error codes](https://api-docs.deepseek.com/quick_start/error_codes), [rate limit and isolation](https://api-docs.deepseek.com/quick_start/rate_limit/), [Chat Completions reference](https://api-docs.deepseek.com/api/create-chat-completion/)).

OffScript should use bounded exponential backoff with jitter for 429/500/503, a total request deadline, idempotency at the application-job level, partial-result persistence, a user-visible retry state, and a provider adapter so another model can be enabled without rewriting product logic. Never automatically retry 400/401/402/422 responses without correcting the request or account state.

## Security and privacy constraints

- DeepSeek's developer terms explicitly prohibit exposing an API key in browser or other client-side code. All requests must pass through OffScript's server/Cloudflare Function ([Open Platform terms, section 2.2](https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html)).
- DeepSeek says Inputs may be collected and used to develop/train its technology, offers a training opt-out right, and directly processes and stores personal data in the People's Republic of China. It says the service is not designed for sensitive personal data ([privacy policy](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html?locale=en_US)).
- OffScript should send only the minimum planning facts. Exclude names, email addresses, booking confirmations, passport data, exact home addresses, medical details, and children's identifying information. Translate accessibility needs into non-identifying planning constraints where possible.
- Disclose the AI provider and cross-border processing in OffScript's privacy notice before production, provide an appropriate consent/legal-basis flow, and complete a jurisdiction-specific privacy review.
- Use a random/pseudonymous `user_id` matching `[a-zA-Z0-9\-_]+` (maximum 512 characters) so DeepSeek can isolate cache and safety handling without receiving identity data ([rate limit and isolation](https://api-docs.deepseek.com/quick_start/rate_limit/)).
- Show that itineraries are AI-generated and may contain errors; verify consequential travel facts immediately before presenting them as current. DeepSeek's terms require an AI-generated-content disclosure and caution against relying on model accuracy ([Open Platform terms](https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html)).

## Go-live acceptance checks

1. Confirm `/models` returns `deepseek-v4-flash` and `deepseek-v4-pro` in the production account.
2. Run a representative 1-, 3-, 7-, and maximum-length trip through the schema validator.
3. Simulate empty JSON, `finish_reason: "length"`, `content_filter`, `insufficient_system_resource`, 429, 500, and 503 responses.
4. Confirm no key or provider response reasoning reaches browser logs, analytics, or shared-trip payloads.
5. Verify all fresh factual claims carry retrieved evidence and that stale evidence visibly lowers Recommendation Confidence.
6. Track per-request token cost, cache-hit ratio, validation-retry rate, latency, provider error rate, and Flash-to-Pro escalation rate.
7. Re-check the official model/pricing page immediately before release because DeepSeek reserves the right to change models and pricing.
