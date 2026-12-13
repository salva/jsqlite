import type { Op } from './program.ts';
import { withWidthDiagnostics, type WidthDiagnostics } from './expression-compiler.ts';
import type { LimitRegisters } from './select-bounds.ts';
import { emitSelectDestination, type SelectDest, type SelectProgramBuilder } from './select-program.ts';

type Projection = { register: number; name: string };
type SingletonOwner = {
  destination?: SelectDest;
  sharedLimit?: LimitRegisters;
  scalarPrepared?: boolean;
  widthDiagnostics?: WidthDiagnostics | undefined;
  unorderedArmOffset?: number | undefined;
  emitRow: (first: number, count: number) => void;
};

// select.c:computeLimitRegisters/selectInnerLoop and where.c's constant-row
// candidate. Open the body before the caller builds its expression context.
// The setup jump keeps EList allocation/diagnostics first during compilation,
// while executing bounds and WHERE before entering that body.
export function beginSingletonSelect(builder: SelectProgramBuilder<Op>) {
  const ops = builder.ops;
  const setup = ops.length;
  ops.push({ code: 'Goto', p2: 0 });
  const body = ops.length;
  const patch = (at: number, target: number) => { (ops[at] as { p2: number }).p2 = target; };

  return function emitSingletonSelect<T>(options: {
    result: readonly T[];
    distinct: boolean;
    owner: SingletonOwner | undefined;
    compileProjection: (expression: T, diagnostics: WidthDiagnostics) => Projection;
    projectionName: (expression: T) => string;
    compileBounds: () => LimitRegisters | undefined;
    compileWhere: (() => number) | undefined;
  }): Projection[] {
    const { result, distinct, owner, compileProjection, projectionName, compileBounds, compileWhere } = options;
    const exists = owner?.destination?.kind === 'exists';
    // Resolution and parameter retention already ran even for Exists.
    const project = (diagnostics: WidthDiagnostics) => result.map(expression => compileProjection(expression, diagnostics));
    const expressions = exists
      ? result.map(expression => ({ register: 0, name: projectionName(expression) }))
      : owner?.widthDiagnostics ? project(owner.widthDiagnostics) : withWidthDiagnostics(project);
    const bodyExit = ops.length;
    ops.push({ code: 'Goto', p2: 0 });
    patch(setup, ops.length);

    // CodeSubselect may already have normalized LIMIT and emitted its guard.
    const limit = owner?.sharedLimit ?? (owner?.scalarPrepared ? undefined : compileBounds());
    let whereSkip: number | undefined;
    if (compileWhere) {
      const predicate = compileWhere();
      whereSkip = ops.length;
      ops.push({ code: 'IfNot', p1: predicate, p2: 0 });
    }
    const offset = owner?.unorderedArmOffset ?? limit?.offset;
    const distinctBeforeOffset = distinct && !exists;
    let offsetSkip: number | undefined;
    const emitOffset = () => {
      if (offset === undefined) return;
      offsetSkip = ops.length;
      ops.push({ code: 'IfPos', p1: offset, p2: 0, p3: 1 });
    };
    if (!distinctBeforeOffset) emitOffset();
    ops.push({ code: 'Goto', p2: body });
    patch(bodyExit, ops.length);
    // DISTINCT UNIQUE does not filter the sole candidate, but its OFFSET
    // runs after EList and before copying into a destination such as Mem.
    if (distinctBeforeOffset) emitOffset();

    const first = builder.range(expressions.length);
    if (!exists) expressions.forEach(({ register }, index) => ops.push({ code: 'Copy', p1: register, p2: first + index }));
    if (owner) owner.emitRow(first, expressions.length);
    else emitSelectDestination(ops, { kind: 'output' }, first, expressions.length);
    if (limit) ops.push({ code: 'DecrJumpZero', p1: limit.count, p2: ops.length + 1 });

    // For a borrowed builder the caller supplies the continuation, not Halt.
    const exit = ops.length;
    if (!owner) ops.push({ code: 'Halt' });
    if (whereSkip !== undefined) patch(whereSkip, exit);
    if (limit) patch(limit.ifZero, exit);
    if (offsetSkip !== undefined) patch(offsetSkip, exit);
    return expressions;
  };
}
