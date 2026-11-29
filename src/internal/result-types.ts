// Shared public value and provenance contracts; the facade re-exports them.
export type SqliteValue = null | bigint | number | string | Uint8Array;

export interface ColumnMetadata { readonly name: string; readonly declaredType: string | null; readonly database: string | null; readonly table: string | null; readonly origin: string | null; }
