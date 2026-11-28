import type { ExprNode, SelectNode } from "./parse.ts";

type BoundOp =
  | { code: "Integer"; p1: bigint; p2: number }
  | { code: "Binary"; op: "!="; p1: number; p2: number; p3: number; affinity: "numeric"; collation: "binary" }
  | { code: "Copy" | "IfNot"; p1: number; p2: number }
  | { code: "MustBeInt"; p1: number }
  | { code: "OffsetLimit"; p1: number; p2: number; p3: number };

export interface SelectBoundsEmitter {
  /** Append in the caller's instruction buffer and return the instruction address. */
  emit(op: BoundOp): number;
  register(): number;
  expression(node: ExprNode): number;
}

interface LimitGuard { count: number; ifZero: number }
export interface LimitRegisters extends LimitGuard { offset?: number; combined: number; capacity: number }

// expr.c:sqlite3CodeSubselect normalizes Mem/Exists X to X<>0 with
// numeric affinity before SELECT integer admission. Set keeps the raw count.
// The caller owns the destination initializer and any absent-LIMIT default.
export function emitScalarLimitRegisters(select: Pick<SelectNode,"limit">, out: SelectBoundsEmitter): LimitGuard | undefined {
  if (!select.limit) return undefined;
  const value = out.expression(select.limit);
  const zero = out.register();
  const count = out.register();
  out.emit({code:"Integer",p1:0n,p2:zero});
  out.emit({code:"Binary",op:"!=",p1:value,p2:zero,p3:count,affinity:"numeric",collation:"binary"});
  out.emit({code:"MustBeInt",p1:count});
  const ifZero = out.emit({code:"IfNot",p1:count,p2:0});
  return {count,ifZero};
}

// select.c:computeLimitRegisters. This translation uses MustBeInt/IfNot
// even for literal LIMIT. The guard precedes OFFSET emission; the caller
// patches it to the right continuation and owns staging and counter reuse.
export function emitLimitRegisters(
  select: Pick<SelectNode,"limit"|"offset">,
  out: SelectBoundsEmitter,
  scalarDestination = false,
): LimitRegisters | undefined {
  if (!select.limit) return undefined;
  let guard = scalarDestination ? emitScalarLimitRegisters(select,out) : undefined;
  if (!guard) {
    const value = out.expression(select.limit);
    // Never decrement the expression's (possibly cached subquery) register.
    const count = out.register();
    out.emit({code:"Copy",p1:value,p2:count});
    out.emit({code:"MustBeInt",p1:count});
    const ifZero = out.emit({code:"IfNot",p1:count,p2:0});
    guard = {count,ifZero};
  }
  const {count,ifZero} = guard;
  let offset: number | undefined;
  if (select.offset) {
    const value = out.expression(select.offset);
    offset = out.register();
    out.emit({code:"Copy",p1:value,p2:offset});
    out.emit({code:"MustBeInt",p1:offset});
  }
  const combined = out.register();
  if (offset === undefined) {
    out.emit({code:"Copy",p1:count,p2:combined});
  } else {
    out.emit({code:"OffsetLimit",p1:count,p2:combined,p3:offset});
  }
  const capacity = out.register();
  out.emit({code:"Copy",p1:combined,p2:capacity});
  return {count,...(offset===undefined?{}:{offset}),combined,capacity,ifZero};
}
