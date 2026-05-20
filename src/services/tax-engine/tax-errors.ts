export type TaxEngineErrorCode =
  | "INVALID_INPUT"
  | "MISSING_STATE_DATA"
  | "NEGATIVE_INCOME"
  | "UNSUPPORTED_SCENARIO";

export class TaxEngineError extends Error {
  readonly code: TaxEngineErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(
    code: TaxEngineErrorCode,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "TaxEngineError";
    this.code = code;
    this.details = details;
  }
}

export class InvalidTaxInputError extends TaxEngineError {
  constructor(message: string, details?: Record<string, unknown>) {
    super("INVALID_INPUT", message, details);
  }
}

export class MissingStateDataError extends TaxEngineError {
  constructor(stateCode: string) {
    super("MISSING_STATE_DATA", `No tax data is available for state ${stateCode}.`, {
      stateCode,
    });
  }
}

export class NegativeIncomeError extends TaxEngineError {
  constructor(amount: number) {
    super("NEGATIVE_INCOME", "Income sources cannot contain negative amounts.", {
      amount,
    });
  }
}

export class UnsupportedScenarioError extends TaxEngineError {
  constructor(message: string, details?: Record<string, unknown>) {
    super("UNSUPPORTED_SCENARIO", message, details);
  }
}
