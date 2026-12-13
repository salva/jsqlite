import {ReprepareContext} from './reprepare.ts';
import type {Mem} from './mem.ts';
import { sqliteAsciiFold } from './sqlite-case.ts';
import { NameResolutionError, expandAndResolveSelect, resolveOrdinaryUnionAll } from './resolve.ts';
import { JSQLiteError } from '../index.ts';
import type { SelectNode } from "./parse.ts";
import type { SchemaGraph } from "./schema.ts";
import type { BtreeDatabase } from "./btree.ts";
import type { Program } from './program.ts';
import { SelectProgramBuilder, emitSelectDestination, type SelectDest } from "./select-program.ts";
import { compileRecursiveCompoundSelect, compileAggregateSelect, compileCteUnionAll, compileOrderedCteUnionAll, compileMultipleRecursiveCtes, compileRecursiveJoinedSelect, compileRecursiveAggregateSelect, compileRecursiveCteSelect, compileRecursiveWindowSelect, compileScalarSelect, compileTableSelect, selectHasAggregate, selectHasWindow, supportsUngroupedTableAggregateAll, prepareOrderedPhysicalCompoundArms } from "./vdbe.ts";

/**
 * Production SELECT program entry. The graph has already passed public parse,
 * schema acquisition, CTE lowering and whole-graph admission. The recursive
 * generators return undefined only when their shape is not theirs; once chosen,
 * any compilation error must propagate rather than try a different generator.
 *
 * select.c:sqlite3Select / selectInnerLoop separate resolution, destination and
 * code generation. Admitted production generators consume the enclosing builder,
 * parameters and destination; specialized algorithms retain their source-shaped
 * schedules. Publication belongs to the enclosing entry, not relocated child
 * Programs. This construction ownership is separate from VM execution control.
 */
function compileSelectInner(
  select: SelectNode,
  schema: SchemaGraph,
  database: BtreeDatabase,
  encoding: Program["encoding"],
  maxRows: number,
  maxWorkUnits: number,
  maxResultBytes: number,
  privateStateLimits: Program["privateStateLimits"],
  recursive: boolean,
  progressCheck?:()=>void,
  reprepare?:ReprepareContext,
): Program {
  if (recursive) {
    const compound=compileRecursiveCompoundSelect(select,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits);
    if(compound)return compound;
    // Specialized recursive consumers retain their current admission. A
    // selected compiler error is terminal; only undefined declines the branch.
    {
      const builder = new SelectProgramBuilder<Program["ops"][number]>(progressCheck,reprepare);
      const parameters = { maximum: 0, names: [] as (string | null)[], named: new Map<string, number>() };
      const destination: SelectDest = { kind: "output" };
      const windowProgram = compileRecursiveWindowSelect(select, schema, database, maxRows, maxWorkUnits, maxResultBytes, privateStateLimits, { builder, parameters, destination });
      if (windowProgram) {
        builder.ops.push({ code: "Halt" });
        return Object.freeze({ ...windowProgram, ops: builder.finish(), registers: builder.registers, parameters: Object.freeze(parameters.names.map(name => Object.freeze({ name }))) });
      }
    }
    {
      const builder = new SelectProgramBuilder<Program["ops"][number]>(progressCheck,reprepare);
      const parameters = { maximum: 0, names: [] as (string | null)[], named: new Map<string, number>() };
      const joined = compileRecursiveJoinedSelect(select,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{builder,parameters,destination:{kind:'output'}});
      if(joined){builder.ops.push({code:'Halt'});return Object.freeze({...joined,ops:builder.finish(),registers:builder.registers});}
    }
    // The ordinary recursive aggregate consumer shares enclosing Parse allocation and output.
    // Admission declines before emission; selected diagnostics are terminal.
    {
      const builder = new SelectProgramBuilder<Program["ops"][number]>(progressCheck,reprepare);
      const parameters = { maximum: 0, names: [] as (string | null)[], named: new Map<string, number>() };
      const destination: SelectDest = { kind: "output" };
      const aggregateProgram = compileRecursiveAggregateSelect(select, schema, database, maxRows, maxWorkUnits, maxResultBytes, privateStateLimits, { builder, parameters, destination });
      if (aggregateProgram) {
        builder.ops.push({ code: "Halt" });
        return Object.freeze({ ...aggregateProgram, ops: builder.finish(), registers: builder.registers, parameters: Object.freeze(parameters.names.map(name => Object.freeze({ name }))) });
      }
    }
    {
      const builder = new SelectProgramBuilder<Program["ops"][number]>(progressCheck,reprepare);
      const parameters = { maximum: 0, names: [] as (string | null)[], named: new Map<string, number>() };
      const destination: SelectDest = { kind: "output" };
      const multipleProgram = compileMultipleRecursiveCtes(select, encoding, maxWorkUnits, maxResultBytes, privateStateLimits, maxRows, { builder, parameters, destination, schema, database });
      if (multipleProgram) {
        builder.ops.push({ code: "Halt" });
        return Object.freeze({ ...multipleProgram, ops: builder.finish(), registers: builder.registers, parameters: Object.freeze(parameters.names.map(name => Object.freeze({ name }))) });
      }
    }
    // generateWithRecursiveQuery consumes the enclosing Parse/Vdbe and dest.
    // Reserve the current VM's physical zero convention before queue/history
    // allocation, just as the standalone producer did; do not remap WHERE.
    const builder = new SelectProgramBuilder<Program["ops"][number]>(progressCheck,reprepare);
    builder.reserveCursorsThrough(0);
    const parameters = { maximum: 0, names: [] as (string | null)[], named: new Map<string, number>() };
    const destination: SelectDest = { kind: "output" };
    const produced = compileRecursiveCteSelect(select, encoding, maxWorkUnits, maxResultBytes, privateStateLimits, maxRows, false, { builder, parameters, destination, schema, database });
    builder.ops.push({ code: "Halt" });
    return Object.freeze({ ...produced, ops: builder.finish(), registers: builder.registers, parameters: Object.freeze(parameters.names.map(name => Object.freeze({ name }))) });
  }
  // select.c:sqlite3Select dispatches a compound to multiSelect before
  // coding the rightmost arm's aggregate. Each arm owns its own aggregate
  // context; the rightmost expression must not classify the whole compound.
  // For bounded Output, admit the same ordinary table aggregate arms as the
  // retained coroutine. multiSelect owns the bounds, not either accumulator.
  const boundedTableAggregateAll = !!(select.limit || select.offset) && supportsUngroupedTableAggregateAll(select);
  if (select.hasCompound && !select.orderBy.length && select.arms.slice(1).every(arm=>arm.operatorFromPrior==='union-all') && select.arms.every(arm=>arm.origin==='select') &&
      ((!select.limit && !select.offset) || boundedTableAggregateAll)) {
    // multiSelect receives the enclosing Parse/Vdbe and output destination.
    // Existing arm producers (including c's aggregate carriers) append to this
    // owner. Admission is complete before emission; exceptions are terminal.
    const builder = new SelectProgramBuilder<Program["ops"][number]>(progressCheck,reprepare);
    const parameters = { maximum: 0, names: [] as (string | null)[], named: new Map<string, number>() };
    const destination: SelectDest = { kind: "output" };
    let linkedPlan;
    if (boundedTableAggregateAll) {
      try { linkedPlan = resolveOrdinaryUnionAll(select, schema); }
      catch (error) { if (error instanceof NameResolutionError) throw new JSQLiteError("sqlite", error.message, {code:1, extendedCode:error.extendedCode}); throw error; }
    }
    const compiled = compileCteUnionAll(select, schema, database, maxRows, maxWorkUnits, maxResultBytes, privateStateLimits, { builder, parameters, destination, ...(linkedPlan ? { linkedPlan } : {}) });
    if (compiled) {
      builder.ops.push({ code: "Halt" });
      return Object.freeze({ ops: builder.finish(), registers: builder.registers, encoding,
        columns: compiled.columns, parameters: Object.freeze(parameters.names.map(name => Object.freeze({ name }))),
        database, maxRows, maxWorkUnits, maxResultBytes, privateStateLimits });
    }
    // A pre-emission admission decline retains specialized legacy ownership.
    // No caught compiler error is permitted to enter that route.
    return compileTableSelect(select, schema, database, maxRows, maxWorkUnits, maxResultBytes, privateStateLimits);
  }
  // select.c:sqlite3Select dispatches the compound before any arm's
  // SF_Aggregate production. Keep this bounded ordered composer in that owner.
  if (select.hasCompound && select.arms.some(arm=>arm.from.items.length) && !select.limit && !select.offset && select.arms.slice(1).every(arm=>arm.operatorFromPrior==='union-all') && select.orderBy.length===1 && select.result.length===1) {
    const builder = new SelectProgramBuilder<Program["ops"][number]>(progressCheck,reprepare);
    const parameters = { maximum: 0, names: [] as (string | null)[], named: new Map<string, number>() };
    const destination: SelectDest = { kind: "output" };
    // Admission may decline on ORDER shape after preparing the terms. The
    // table fallback consumes the same bound ELists, not a second name walk.
    let compoundArms: ReturnType<typeof prepareOrderedPhysicalCompoundArms>;
    const prepareCompoundArms = () => compoundArms ??= prepareOrderedPhysicalCompoundArms(select, schema);
    const owner = { builder, parameters, destination, prepareCompoundArms };
    const compiled = compileOrderedCteUnionAll(select, schema, database, maxRows, maxWorkUnits, maxResultBytes, privateStateLimits, owner);
    if (compiled) {
      builder.ops.push({ code: "Halt" });
      return Object.freeze({ ops: builder.finish(), registers: builder.registers, encoding,
        columns: compiled.columns, parameters: Object.freeze(parameters.names.map(name => Object.freeze({ name }))),
        database, maxRows, maxWorkUnits, maxResultBytes, privateStateLimits });
    }
    return compileTableSelect(select, schema, database, maxRows, maxWorkUnits, maxResultBytes, privateStateLimits, undefined, compoundArms);
  }
  // Existing transient/window/set entry owners still prepare their own graphs.
  // For physical ordinary entry, resolved aggregate depth—not nested spelling—
  // selects the enclosing AggInfo path. Do not publish resolver errors raw.
  const hasNestedSelect=(node:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>):boolean=>node.kind==='reduction'&&(((node.signature==='expr ::= LP select RP'||node.signature==='expr ::= EXISTS LP select RP'||node.signature==='expr ::= expr in_op LP select RP')&&node.children.some(child=>child.kind==='reduction'&&child.signature.startsWith('select ::=')&&child.semantic&&typeof child.semantic==='object'&&'kind' in child.semantic&&child.semantic.kind==='select'&&selectHasAggregate(child.semantic as SelectNode)))||node.children.some(hasNestedSelect));
  const resolveLexical=()=>{try{return expandAndResolveSelect(select,schema);}catch(error){if(error instanceof NameResolutionError)throw new JSQLiteError("sqlite",error.message,{code:1,extendedCode:error.extendedCode});throw error;}};
  const hasTransientSelect=(node:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>):boolean=>node.kind==='reduction'&&((!!node.semantic&&typeof node.semantic==='object'&&'kind' in node.semantic&&node.semantic.kind==='select'&&!!((node.semantic as SelectNode).from.derived||(node.semantic as SelectNode).from.cteDerived?.length))||node.children.some(hasTransientSelect));
  const lexicalPlan = select.from.items.length>0&&!select.result.some(expression=>expression.reduction&&hasTransientSelect(expression.reduction))&&select.result.some(expression=>expression.reduction&&hasNestedSelect(expression.reduction))&&!selectHasAggregate(select)&&!select.hasGroupBy&&!select.hasHaving&&!select.hasCompound&&!select.hasValues&&!select.from.derived&&!select.from.cteDerived?.length ? resolveLexical() : undefined;
  // A lexical plan has the resolver's pre-HAVING/WHERE/ORDER snapshot.
  // The final aggregate-use map also contains calls that cannot classify SELECT.
  const aggregate = lexicalPlan?.aggregateSelect ?? (selectHasAggregate(select) || select.hasGroupBy || select.hasHaving);
  const window = selectHasWindow(select);
  const jsonTableAggregate = aggregate && select.from.items.length === 1 &&
    ["json_each", "json_tree", "jsonb_each", "jsonb_tree"].includes(select.from.items[0]!.tableName.toLowerCase());
  if (aggregate && !window && !jsonTableAggregate) {
    // Aggregate analysis/capture/finalization consumes the enclosing Parse/Vdbe.
    // The physical WHERE range remains reserved until its callers migrate.
    const builder = new SelectProgramBuilder<Program["ops"][number]>(progressCheck,reprepare);
    builder.reserveCursorsThrough(30);
    const parameters = { maximum: 0, names: [] as (string | null)[], named: new Map<string, number>() };
    const destination: SelectDest = { kind: "output" };
    const produced = compileAggregateSelect(select, schema, database, maxRows, maxWorkUnits, maxResultBytes, privateStateLimits, { builder, ops: builder.ops, parameters, destination });
    builder.ops.push({ code: "Halt" });
    return Object.freeze({ ...produced, ops: builder.finish(), registers: builder.registers, parameters: Object.freeze(parameters.names.map(name => Object.freeze({ name }))) });
  }
  // Only the ordinary physical window consumer below has migrated here.
  // Retained/JSON/CTE specializations keep their live preparation contracts.
  if (selectHasWindow(select) && !select.hasCompound && !select.with && !select.from.derived && !select.from.cteDerived?.length && !select.from.flattenedDerived && select.from.items.length === 1 && !select.from.items[0]!.arguments && !select.from.items[0]!.databaseName && schema.tables.has(sqliteAsciiFold(select.from.items[0]!.tableName))) {
    const builder = new SelectProgramBuilder<Program["ops"][number]>(progressCheck,reprepare);
    builder.reserveCursorsThrough(30);
    const parameters = { maximum: 0, names: [] as (string | null)[], named: new Map<string, number>() };
    const destination: SelectDest = { kind: "output" };
    const produced = compileTableSelect(select, schema, database, maxRows, maxWorkUnits, maxResultBytes, privateStateLimits, { builder, parameters, destination });
    builder.ops.push({ code: "Halt" });
    return Object.freeze({ ...produced, ops: builder.finish(), registers: builder.registers, parameters: Object.freeze(parameters.names.map(name => Object.freeze({ name }))) });
  }
  if (select.from.items.length || select.where) {
    const builder = new SelectProgramBuilder<Program["ops"][number]>(progressCheck,reprepare);
    builder.reserveCursorsThrough(30);
    const parameters = { maximum: 0, names: [] as (string | null)[], named: new Map<string, number>() };
    const destination: SelectDest = { kind: "output" };
    const produced = compileTableSelect(select, schema, database, maxRows, maxWorkUnits, maxResultBytes, privateStateLimits, { builder, parameters, destination });
    // Every admitted table-entry branch consumes this enclosing Parse.
    if (produced.ops !== builder.ops) throw new JSQLiteError("internal", "table producer did not consume enclosing builder");
    builder.ops.push({ code: "Halt" });
    return Object.freeze({ ...produced, ops: builder.finish(), registers: builder.registers, parameters: Object.freeze(parameters.names.map(name => Object.freeze({ name }))) });
  }
  // select.c:multiSelect/selectInnerLoop consume the enclosing allocation and
  // destination even for zero-source arms. Early window/CTE consumers forward
  // this same owner; selected errors cannot publish or retry a child Program.
  const builder = new SelectProgramBuilder<Program["ops"][number]>(progressCheck,reprepare);
  const parameters = { maximum: 0, names: [] as (string | null)[], named: new Map<string, number>() };
  const destination: SelectDest = { kind: "output" };
  const emitRow = (first: number, count: number) => emitSelectDestination(builder.ops, destination, first, count);
  const produced = compileScalarSelect(select, encoding, maxWorkUnits, maxResultBytes, privateStateLimits, schema, database, maxRows, { builder, parameters, emitRow, destination });
  builder.ops.push({ code: "Halt" });
  return Object.freeze({ ...produced, ops: builder.finish(), registers: builder.registers, parameters: Object.freeze(parameters.names.map(name => Object.freeze({ name }))) });
}

export function compileSelect(select:SelectNode,schema:SchemaGraph,database:BtreeDatabase,encoding:Program["encoding"],maxRows:number,maxWorkUnits:number,maxResultBytes:number,privateStateLimits:Program["privateStateLimits"],recursive:boolean,progressCheck?:()=>void,bindings?:readonly Mem[]):Program {
 const context=new ReprepareContext(select,bindings);
 const program=compileSelectInner(select,schema,database,encoding,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,recursive,progressCheck,context);
 return Object.freeze({...program,expmask:context.mask});
}
