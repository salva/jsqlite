import type {Expression} from './expression-compiler.ts';
import type {ExprNode} from './parse.ts';
import {orderIntegerOrdinal} from './resolve.ts';

// A legacy literal gate is a route capability boundary, not a resolver.
// Intersect the old lowered shape with reduction identity: TRUEFALSE has a
// bigint payload but no EP_IntValue. COLLATE peeling is caller-specific.
export function legacyLiteralOrderOrdinal(expression:ExprNode,identity:Expression):bigint|null {
  return identity.kind==='literal'&&typeof identity.value==='bigint'?orderIntegerOrdinal(expression):null;
}

export function legacyOrderPosition(expression:ExprNode,peelCollate:boolean,decode:(reduction:NonNullable<ExprNode['reduction']>)=>Expression):bigint|null {
  if(!expression.reduction)return null;
  let identity=decode(expression.reduction);
  if(peelCollate)while(identity.kind==='collate')identity=identity.value;
  return legacyLiteralOrderOrdinal(expression,identity);
}
