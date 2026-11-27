import assert from "node:assert/strict";
import { parseSql } from "../../src/internal/parse.ts";
import { compileScalarSelect, programOpcodeNames } from "../../src/internal/vdbe.ts";

function program(sql) {
  const parsed=parseSql(sql);
  assert.equal(parsed.statement?.kind,"select");
  return compileScalarSelect(parsed.statement,"utf-8");
}
const opcodes = sql => programOpcodeNames(program(sql));
for (const sql of ["SELECT abs(-2)","SELECT min('a' COLLATE nocase,'B')"]) {
  const names=opcodes(sql);
  assert.ok(names.includes("Function"),`${sql}: ${names}`);
  assert.ok(!names.includes("Expression"),`${sql}: ${names}`);
}
assert.ok(opcodes("SELECT min('a' COLLATE nocase,'B')").includes("CollSeq"));
// SQLite expr.c:exprCodeTargetAndOr emits only the selected operand and And(r,r,out)
// after sqlite3ExprSimplifiedAndOr. It does not emit an ABS call behind a guard.
for (const [sql, value] of [
  ["SELECT 0 AND abs(-9223372036854775808)", 0n],
  ["SELECT abs(-9223372036854775808) AND 0", 0n],
  ["SELECT 1 OR abs(-9223372036854775808)", 1n],
  ["SELECT abs(-9223372036854775808) OR 1", 1n],
]) {
  const ops = program(sql).ops;
  const names = ops.map(op => op.code);
  for (const absent of ["Function", "PureFunc", "ShortCircuit", "Expression"]) {
    assert.ok(!names.includes(absent), `${sql}: unexpected ${absent}: ${names}`);
  }
  const normalizers = ops.filter(op => op.code === "Boolean");
  assert.equal(normalizers.length, 1, sql);
  const [normalize] = normalizers;
  assert.equal(normalize.kind, "and", sql);
  assert.equal(normalize.p1, normalize.p2, sql);
  const at = ops.indexOf(normalize);
  assert.ok(ops.slice(0, at).some(op =>
    op.code === "Integer" && op.p1 === value && op.p2 === normalize.p1),
  `${sql}: selected integer must feed Boolean`);
  const rowAt = names.indexOf("ResultRow");
  assert.ok(rowAt > at, sql);
  assert.equal(ops[rowAt].p2, 1, sql);
  // The scalar result destination may copy the normalized register to the row.
  let result = ops[rowAt].p1;
  for (const op of ops.slice(at + 1, rowAt).reverse()) {
    if (op.code === "Copy" && op.p2 === result) result = op.p1;
  }
  assert.equal(result, normalize.p3, `${sql}: ResultRow must read normalized value`);
}
assert.ok(opcodes("SELECT coalesce(1,abs(-9223372036854775808))").includes("NotNull"));
assert.ok(opcodes("SELECT CASE WHEN 1 THEN 2 ELSE abs(-9223372036854775808) END").includes("Goto"));
const limitNames=opcodes("SELECT 1 LIMIT '2' OFFSET 1");
for(const name of ["MustBeInt","OffsetLimit","IfNot","IfPos","ResultRow","DecrJumpZero"]) assert.ok(limitNames.includes(name),`LIMIT opcode ${name}: ${limitNames}`);
assert.ok(!limitNames.includes("ComputeLimit"),`synthetic LIMIT opcode survived: ${limitNames}`);
assert.ok(limitNames.indexOf("MustBeInt")<limitNames.indexOf("ResultRow"));
console.log(JSON.stringify({schema:"jsqlite-expression-opcodes-ts/1",outcome:"pass",checks:[
  "Function", "CollSeq", "no-Expression", "projected-and-or-omits-abs-and-guard",
  "projected-and-or-same-input-Boolean-to-ResultRow", "NotNull", "Goto",
  "LIMIT:MustBeInt,OffsetLimit,IfNot,IfPos,ResultRow,DecrJumpZero",
  "LIMIT:no-ComputeLimit", "LIMIT:MustBeInt-before-ResultRow",
]}));
