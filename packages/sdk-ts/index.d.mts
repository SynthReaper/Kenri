/** A JSON object whose keys are defined by the rulepack or the caller. */
export type JsonObject = Record<string, unknown>;

/** Input identifiers mapped to eligibility values. */
export type Inputs = Record<string, unknown>;

export interface ApiErrorDetail {
  field?: string;
  code?: string;
  message?: string;
}

export declare class KenriApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ApiErrorDetail[];
  constructor(status: number, code: string, message: string, details?: ApiErrorDetail[]);
}

export declare class KenriWasmError extends Error {
  readonly code: string;
  constructor(message: string, code?: string);
}

export interface SchemeListParams {
  jurisdiction?: string;
  category?: string;
  q?: string;
  page?: number;
  per_page?: number;
}

export interface PaginationMeta {
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
}

export interface SchemeListResponse {
  data: JsonObject[];
  meta: PaginationMeta;
}

export type DecisionOutcome = 'eligible' | 'ineligible' | 'needs_info' | 'not_in_force';

export interface Decision {
  scheme_id: string;
  version: string;
  status: string;
  as_of: string;
  outcome: DecisionOutcome;
  missing_inputs: string[];
  criteria: JsonObject[];
  verify: JsonObject[];
  hints?: JsonObject[];
  assurance: string;
  rulepack_digest: string;
  decision_digest: string;
}

export type InteractionType = 'excludes' | 'passported_by' | 'requires_not' | 'offset_note';

export interface InteractionResult {
  type: InteractionType;
  scheme_id: string;
  criterion_id?: string;
  note?: string;
  result: number;
}

export interface BundleDecision extends Decision {
  interactions?: InteractionResult[];
}

export interface EvaluateResponse {
  data: Decision;
}

export interface ScreenResponse {
  data: Decision[];
}

export interface EvaluateBundleResponse {
  data: BundleDecision[];
}

/** The documented `POST /v1/packets` body. */
export interface PacketRequest {
  scheme_id: string;
  version: string;
  inputs?: Inputs;
  as_of: string;
  consent: boolean;
}

export interface RequestOptions {
  /** Per-request timeout override in milliseconds; 0 or null disables it. */
  timeoutMs?: number | null;
  /** Optional cancellation signal for this request. */
  signal?: AbortSignal;
  /** Maximum retries on HTTP 429/503 for this request. */
  maxRetries?: number;
}

export interface EvaluateRequestOptions extends RequestOptions {
  /** Include rule-level evaluation hints in the response when supported. */
  includeHints?: boolean;
}

export interface ScreenRequestOptions extends EvaluateRequestOptions {
  /** Restrict screening to one jurisdiction; empty or omitted screens all of them. */
  jurisdiction?: string;
}

export interface KenriClientOptions {
  /** Per-request timeout in milliseconds; 0 or null disables it. Default 10000. */
  timeoutMs?: number | null;
  /** Maximum retries on HTTP 429/503. Default 2. */
  maxRetries?: number;
  /** Initial exponential backoff delay in milliseconds. Default 100. */
  retryBaseDelayMs?: number;
  /** Maximum exponential backoff delay in milliseconds. Default 2000. */
  maxRetryDelayMs?: number;
}

export declare class KenriClient {
  constructor(baseUrl: string, fetchImpl?: typeof fetch, options?: KenriClientOptions);
  baseUrl: string;
  fetch: typeof fetch;
  timeoutMs: number | null;
  maxRetries: number;
  retryBaseDelayMs: number;
  maxRetryDelayMs: number;
  listSchemes(params?: SchemeListParams, options?: RequestOptions): Promise<SchemeListResponse>;
  /** The API documents no response schema for this route; the body is passed through. */
  getSchemeVersions(id: string, options?: RequestOptions): Promise<JsonObject>;
  evaluate(rulepack: JsonObject, inputs: Inputs, asOf: string, options?: EvaluateRequestOptions): Promise<EvaluateResponse>;
  screen(rulepacks: JsonObject[], inputs: Inputs, asOf: string, options?: ScreenRequestOptions): Promise<ScreenResponse>;
  evaluateBundle(rulepacks: JsonObject[], inputs: Inputs, asOf: string, options?: EvaluateRequestOptions): Promise<EvaluateBundleResponse>;
  generatePacket(
    schemeId: string,
    version: string,
    inputs: Inputs,
    asOf: string,
    consent: boolean,
    options?: RequestOptions,
  ): Promise<JsonObject>;
}

export type WasmEvaluator = (rulepackJson: string, inputsJson: string, asOf: string, optionsJson?: string) => string;
export type WasmBundleEvaluator = (
  rulepacksJson: string,
  inputsJson: string,
  asOf: string,
  optionsJson?: string,
) => string;
export type WasmScreener = (
  rulepacksJson: string,
  jurisdiction: string,
  inputsJson: string,
  asOf: string,
  optionsJson?: string,
) => string;

export type WasmSimulator = (
  rulepackJson: string,
  inputsJson: string,
  from: string,
  to: string,
  step: string,
) => string;

export interface SimulationTransition {
  date: string;
  from_outcome: DecisionOutcome;
  to_outcome: DecisionOutcome;
}

export interface Simulation {
  from: string;
  to: string;
  step: string;
  points: { as_of: string; outcome: DecisionOutcome }[];
  transitions: SimulationTransition[];
  cliffs: (SimulationTransition & { timing: 'retroactive' | 'upcoming'; kind: 'loss' | 'gain' })[];
  retroactive_cliff_dates: string[];
  upcoming_cliff_dates: string[];
}

export interface LocalEvaluateOptions {
  provenances?: Record<string, string>;
  includeHints?: boolean;
}

export interface LocalScreenOptions extends LocalEvaluateOptions {
  jurisdiction?: string;
}

export interface KenriLocalClientOptions {
  /** Optional custom async loader returning the WASM evaluator function. */
  loadEngine?: (options?: { expectedSha256?: string }) => Promise<WasmEvaluator>;
  /** Optional pre-initialized WASM evaluator function. */
  evaluator?: WasmEvaluator;
  /** Optional batch WASM screener function (defaults to globalThis.kenriScreen when loaded). */
  screener?: WasmScreener;
  /** Optional WASM interaction bundle evaluator function (defaults to globalThis.kenriEvaluateBundle when loaded). */
  bundleEvaluator?: WasmBundleEvaluator;
  /** Provide alongside a custom engine to enable local simulation. */
  simulator?: WasmSimulator;
  /** Optional SHA-256 hex digest (with or without `sha256:` prefix) to verify the loaded WASM binary. */
  expectedSha256?: string;
}

export declare class KenriLocalClient {
  constructor(options?: KenriLocalClientOptions);
  /** Inclusive date range. The engine defaults to daily steps when omitted. */
  simulate(rulepack: JsonObject, inputs: Inputs, from: string, to: string, step?: string): Promise<{ data: Simulation }>;
  evaluate(rulepack: JsonObject, inputs: Inputs, asOf: string, options?: LocalEvaluateOptions): Promise<EvaluateResponse>;
  evaluateBundle(rulepacks: JsonObject[], inputs: Inputs, asOf: string, options?: LocalEvaluateOptions): Promise<EvaluateBundleResponse>;
  screen(rulepacks: JsonObject[], inputs: Inputs, asOf: string, options?: LocalScreenOptions): Promise<ScreenResponse>;
}
