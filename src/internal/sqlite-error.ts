const SQLITE_CORRUPT = 11;

export type ErrorKind = "sqlite" | "transport" | "cancelled" | "timeout" | "limit" | "misuse" | "unsupported" | "internal";
export type UnsupportedClassification = "temporary" | "permanent";

export class JSQLiteError extends Error {
  readonly kind: ErrorKind;
  readonly code: number | null;
  readonly extendedCode: number | null;
  readonly unsupportedClassification: UnsupportedClassification | null;
  override readonly cause?: unknown;

  constructor(kind: ErrorKind, message: string, options: { code?: number; extendedCode?: number; unsupportedClassification?: UnsupportedClassification; cause?: unknown } = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "JSQLiteError";
    this.kind = kind;
    this.code = kind === "sqlite" ? (options.code ?? SQLITE_CORRUPT) : null;
    this.extendedCode = kind === "sqlite" ? (options.extendedCode ?? this.code) : null;
    this.unsupportedClassification = kind === "unsupported" ? (options.unsupportedClassification ?? "temporary") : null;
    if (options.cause !== undefined) this.cause = options.cause;
  }
}
