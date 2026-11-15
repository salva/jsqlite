import type {ParseLimits} from './parse.ts';
/** prepare.c sqlite3InitCallback shares the connection's immutable limits.
 * Separate from schema/resolve execution modules to avoid initialization cycles. */
export const schemaParseLimits: unique symbol = Symbol('schemaParseLimits');
export interface SchemaParseLimitCarrier {
  readonly [schemaParseLimits]?: ParseLimits;
}
