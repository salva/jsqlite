import {JSQLiteError} from './sqlite-error.ts';
import type {ReprepareContext} from './reprepare.ts';
import type {MemAffinity} from "./mem.ts";
import type { BuiltinCollation } from "./comparison.ts";
// select.c:sqlite3SelectDestInit and selectInnerLoop SRT_Output/SRT_Mem/
// SRT_Exists. Program construction keeps addresses and register ranges within
// one prepare; a destination is consumed while emitting, not after publication.
export type TableDestination = Readonly<{kind:"table"; cursor:number; width:number; record:number; rowid:number}>;
export function selectTableDestination<Op extends {readonly code:string}>(builder:SelectProgramBuilder<Op>,cursor:number,width:number):TableDestination {
  return {kind:"table",cursor,width,record:builder.register(),rowid:builder.register()};
}
export function openSelectTable<Op extends {readonly code:string}>(builder:SelectProgramBuilder<Op>,cursor:number,width:number):TableDestination {
  builder.ops.push({code:"OpenEphemeral",p1:cursor,tableColumns:width} as unknown as Op);
  return selectTableDestination(builder,cursor,width);
}
export type CoroutineDestination = Readonly<{
  kind:"coroutine";
  register:number;
  first:number;
  // Resolved ORDER prefix in the delivered row layout, not a promise about
  // the consumer's comparison flags. A negative slot is not a result column.
  orderedResultSlots?:(slots:readonly number[])=>void;
}>;

export function publishCoroutineOrder(destination:SelectDest,slots:readonly number[]):void {
  if(destination.kind==='coroutine'&&slots.length)destination.orderedResultSlots?.(slots);
}

export type SelectDest = TableDestination | Readonly<{kind:"queue";cursor:number;history?:number;priority?:Readonly<{indexes:readonly number[];first:number}>}>|CoroutineDestination|Readonly<{kind:"ephemeral";cursor:number}>|Readonly<{kind:"output"}>|Readonly<{kind:"sorter";cursor:number; keyCount?:number; capacity?:number; keys?:Readonly<{first:number; indexes:readonly number[]}>}>|Readonly<{kind:"mem"|"exists"; register:number; found?:number; width?:number}>|Readonly<{kind:"set"; cursor:number; packedRegister?:number; width?:number; affinities?:readonly MemAffinity[]}>|Readonly<{kind:"aggregate-expression"; register:number; name:"count"|"sum"|"avg"|"total"|"min"|"max"|"group_concat"|"string_agg"; collation:BuiltinCollation; emitArgument?:(first:number,count:number)=>readonly number[]; emitWhereSkips?:(first:number,count:number)=>readonly number[]; emitFilter?:(first:number,count:number)=>number; distinctCursor?:number; order?:Readonly<{cursor:number; emitKeys:(first:number,count:number)=>readonly number[]; keyStart:number; payload:number}>}>;
// vdbeaux.c:sqlite3VdbeNoJumpsOutsideSubrtn permits an escaped target
// only when its consecutive Return chain reaches the owning return register.
// TS has no Noop/Explain opcodes. This is verification, not target rewriting.
export function reachesOwningReturn(ops:readonly {readonly code:string;readonly p1?:unknown}[],target:number,returnRegister:number):boolean {
  if(!Number.isSafeInteger(target)||target<0)return false;
  for(let at=target;at<ops.length;at++){
    const op=ops[at]!;
    if(op.code!=="Return")return false;
    if(op.p1===returnRegister)return true;
  }
  return false;
}
export class SelectProgramBuilder<Op extends {readonly code:string}> {
  readonly ops:Op[]=[];
  /** where.c shared construction frontier, including selected arm replanning. */
  readonly wherePlanBudget:{reprepare?:ReprepareContext;remaining:bigint;readonly progressCheck?:(()=>void)|undefined};
  constructor(progressCheck?:(()=>void)|undefined,reprepare?:ReprepareContext){this.wherePlanBudget={remaining:20000n,progressCheck,...(reprepare?{reprepare}:{})};}
  registers=0;
  cursors=0;
  private labels=new Map<number,number>();
  private pending:{at:number;label:number;resolve:(op:Op,pc:number)=>Op}[]=[];
  private nextLabel=0;
  private validations:((ops:readonly Op[])=>void)[]=[];
  // Validate only settled addresses, including late enclosing-owner labels.
  validateResolved(validate:(ops:readonly Op[])=>void):void {this.validations.push(validate);}
  register():number{return ++this.registers;}
  range(count:number):number {if(!Number.isSafeInteger(count)||count<1)throw new RangeError("invalid register range");const first=this.registers+1;this.registers+=count;return first;}
  cursor():number{return this.cursors++;}
  // Reserve fixed cursor ranges of producers not yet migrated to nTab ownership.
  reserveCursorsThrough(last:number):void {if(!Number.isSafeInteger(last)||last<0)throw new RangeError("invalid cursor");this.cursors=Math.max(this.cursors,last+1);}
  label():number{return ++this.nextLabel;}
  mark(label:number):void {if(this.labels.has(label))throw new Error("duplicate label");this.labels.set(label,this.ops.length);}
  emit(op:Op):number{return this.ops.push(op)-1;}
  jump(label:number,op:Op,resolve:(op:Op,pc:number)=>Op):void {this.patch(this.emit(op),label,resolve);}
  patch(at:number,label:number,resolve:(op:Op,pc:number)=>Op):void {this.pending.push({at,label,resolve});}
  // Resolve one closed producer boundary without publishing/freezing the
  // enclosing Vdbe (RIGHT interior validation consumes numeric targets).
  resolveLabel(label:number):void {
    const pc=this.labels.get(label);if(pc===undefined)throw new Error("unresolved SELECT label");
    this.pending=this.pending.filter(entry=>{if(entry.label!==label)return true;this.ops[entry.at]=entry.resolve(this.ops[entry.at]!,pc);return false;});
  }
  finish():readonly Op[]{for(const {at,label,resolve} of this.pending){const pc=this.labels.get(label);if(pc===undefined)throw new Error("unresolved SELECT label");this.ops[at]=resolve(this.ops[at]!,pc);}for(const validate of this.validations)validate(this.ops);return Object.freeze(this.ops);}
}
export function emitSelectDestination<Op extends {readonly code:string}>(ops:Op[],dest:SelectDest,first:number,count:number):void {
  // Validate the destination before emitting even its first affinity opcode.
  // select.c SRT_Set requires nResultCol affinities; SRT_Mem copies one
  // contiguous nResultCol range. Invalid construction is an internal typed
  // error, not a partially published program or a public RangeError.
  const invalid=(message:string):never=>{throw new JSQLiteError('internal',message);};
  if(!Number.isSafeInteger(count)||count<1)invalid("invalid SELECT destination count");
  if(dest.kind==="mem"||dest.kind==="set"){
    const width=dest.width??1;
    if(!Number.isSafeInteger(width)||width<1)invalid("invalid SELECT destination width");
    if(count!==width)invalid("SELECT destination width mismatch");
    if(dest.kind==="set"&&dest.packedRegister!==undefined&&(!Number.isSafeInteger(dest.packedRegister)||dest.packedRegister<1||(dest.packedRegister>=first&&dest.packedRegister<first+count)))invalid("invalid SELECT packed record register");
    if(dest.kind==="set"&&dest.affinities&&(dest.affinities.length!==width||dest.affinities.some(affinity=>!['blob','text','numeric','integer','real','flexnum'].includes(affinity))))invalid("invalid SELECT destination affinity vector");
  }
  if(dest.kind==="queue"){
    // select.c:selectInnerLoop SRT_[Dist]Fifo / SRT_[Dist]Queue.
    // History owns all admitted rows, not merely pending queue entries.
    const duplicate=dest.history===undefined?-1:ops.push({code:"Found",p1:dest.history,keyStart:first,keyCount:count,jump:0} as unknown as Op)-1;
    if(dest.history!==undefined)ops.push({code:"IdxInsert",p1:dest.history,keyStart:first,keyCount:count} as unknown as Op);
    if(dest.priority){
      dest.priority.indexes.forEach((index,i)=>ops.push({code:"Copy",p1:first+index,p2:dest.priority!.first+i} as unknown as Op));
      ops.push({code:"PriorityInsert",p1:dest.cursor,keyStart:dest.priority.first,keyCount:dest.priority.indexes.length,payloadStart:first,payloadCount:count} as unknown as Op);
    }else ops.push({code:"FifoInsert",p1:dest.cursor,keyStart:first,keyCount:count} as unknown as Op);
    if(duplicate>=0)(ops[duplicate] as unknown as {jump:number}).jump=ops.length;
  }
  else if(dest.kind==="coroutine"){
    for(let i=0;i<count;i++)ops.push({code:"Copy",p1:first+i,p2:dest.first+i} as unknown as Op);
    ops.push({code:"Yield",p1:dest.register,p2:0} as unknown as Op);
  }
  else if(dest.kind==="table") {
    if(count!==dest.width)invalid("SELECT table destination width mismatch");
    ops.push({code:"MakeRecord",p1:first,p2:count,p3:dest.record} as unknown as Op,
      {code:"NewRowid",p1:dest.cursor,p2:dest.rowid} as unknown as Op,
      {code:"Insert",p1:dest.cursor,p2:dest.record,p3:dest.rowid} as unknown as Op);
  }
  else if(dest.kind==="ephemeral")ops.push({code:"IdxInsert",p1:dest.cursor,keyStart:first,keyCount:count} as unknown as Op);
  else if(dest.kind==="output")ops.push({code:"ResultRow",p1:first,p2:count} as unknown as Op);
  else if(dest.kind==="sorter"){
    const keys=dest.keys;
    keys?.indexes.forEach((index,i)=>ops.push({code:"Copy",p1:first+index,p2:keys.first+i} as unknown as Op));
    ops.push({code:"SorterInsert",p1:dest.cursor,keyStart:keys?.first??first,keyCount:keys?.indexes.length??dest.keyCount??count,payload:first,payloadCount:count,...(dest.capacity===undefined?{}:{topN:dest.capacity})} as unknown as Op);
  }
  else if(dest.kind==="aggregate-expression"){
    // select.c:sqlite3Select applies outer WHERE before updateAccumulator;
    // the aggregate FILTER is a separate, later gate for this function.
    const rejects=dest.emitWhereSkips?.(first,count)??[];
    const filter=dest.emitFilter?.(first,count);
    const skip=filter===undefined?-1:ops.push({code:"IfNot",p1:filter,p2:0} as unknown as Op)-1;
    const keys=dest.order?.emitKeys(first,count);
    if(keys)keys.forEach((key,index)=>ops.push({code:"Copy",p1:key,p2:dest.order!.keyStart+index} as unknown as Op));
    const arguments_=dest.emitArgument?.(first,count)??[];
    const argument=arguments_[0];
    const duplicate=argument===undefined||dest.distinctCursor===undefined?-1:ops.push({code:"Found",p1:dest.distinctCursor,keyStart:argument,keyCount:1,jump:0} as unknown as Op)-1;
    if(duplicate>=0)ops.push({code:"IdxInsert",p1:dest.distinctCursor!,keyStart:argument!,keyCount:1} as unknown as Op);
    if(dest.order){
      arguments_.forEach((value,index)=>ops.push({code:"Copy",p1:value,p2:dest.order!.payload+index} as unknown as Op));
      ops.push({code:"SorterInsert",p1:dest.order.cursor,keyStart:dest.order.keyStart,keyCount:keys!.length,payload:dest.order.payload,payloadCount:arguments_.length} as unknown as Op);
    }else ops.push({code:"AggStep",name:dest.name,args:[...arguments_],p2:dest.register,collation:dest.collation} as unknown as Op);
    if(duplicate>=0)(ops[duplicate] as unknown as {jump:number}).jump=ops.length;
    if(skip>=0)(ops[skip] as unknown as {p2:number}).p2=ops.length;
    for(const reject of rejects)(ops[reject] as unknown as {p2:number}).p2=ops.length;
  }
  else if(dest.kind==="set"){if(dest.affinities)for(let i=0;i<count;i++)ops.push({code:"Affinity",p1:first+i,affinity:dest.affinities[i]} as unknown as Op);if(dest.packedRegister!==undefined){ops.push({code:"MakeRecord",p1:first,p2:count,p3:dest.packedRegister} as unknown as Op);ops.push({code:"IdxInsert",p1:dest.cursor,p2:dest.packedRegister,keyStart:first,keyCount:count,consumeRecord:true} as unknown as Op);}else ops.push({code:"IdxInsert",p1:dest.cursor,keyStart:first,keyCount:count} as unknown as Op);}
  else if(dest.kind==="exists")ops.push({code:"Integer",p1:1n,p2:dest.register} as unknown as Op);
  else {for(let i=0;i<count;i++)if(first+i!==dest.register+i)ops.push({code:"Copy",p1:first+i,p2:dest.register+i} as unknown as Op);if(dest.found!==undefined)ops.push({code:"Integer",p1:1n,p2:dest.found} as unknown as Op);}
}
