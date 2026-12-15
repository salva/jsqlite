import type {KeyInfo} from './comparison.ts';
import type {LimitRegisters} from './select-bounds.ts';
import type {SelectDest,SelectProgramBuilder} from './select-program.ts';
import type {Op} from './program.ts';

export type OrderedDistinctState={first:number;seen:number;keyInfo:KeyInfo};

// select.c:codeDistinct, WHERE_DISTINCT_ORDERED. Compare projected keys
// using the result collations and NULL equality before bounds/delivery.
export function emitOrderedDistinct(builder:Pick<SelectProgramBuilder<Op>,'ops'|'jump'|'label'|'mark'|'patch'>,state:OrderedDistinctState,first:number,count:number,next:number):void {
  const save=builder.label();
  builder.jump(save,{code:'IfNot',p1:state.seen,p2:0},(op,pc)=>({...op,p2:pc} as Op));
  const compare=builder.ops.length;
  builder.ops.push({code:'CompareJump',left:state.first,right:first,count,keyInfo:state.keyInfo,less:0,equal:0,greater:0});
  builder.mark(save);
  builder.patch(compare,save,(op,pc)=>({...op,less:pc,greater:pc} as Op));
  builder.patch(compare,next,(op,pc)=>({...op,equal:pc} as Op));
  for(let i=0;i<count;i++)builder.ops.push({code:'Copy',p1:first+i,p2:state.first+i});
  builder.ops.push({code:'Integer',p1:1n,p2:state.seen});
}

type DeliveryBuilder=Pick<SelectProgramBuilder<Op>,'ops'|'register'|'label'|'jump'|'mark'|'resolveLabel'|'patch'>;

// select.c selectInnerLoop / generateSortTail: SELECT owns delivery, WHERE
// owns positioning/continuation. No runtime VDBE policy or source identity here.
export function createSelectDelivery(builder:DeliveryBuilder,row:{
  first:number;count:number;destination:SelectDest;
  limit?:Pick<LimitRegisters,'count'|'offset'|'capacity'>|undefined;
  compoundStops?:number[]|undefined;distinctCursor?:number|undefined;previousDistinct?:OrderedDistinctState|undefined;
  sort?:{cursor:number;keyCount:number;emitKeys:()=>number;deferPayload?:()=>void}|undefined;
  emitProjection?:(()=>void)|undefined;
  emitPositionedRow?:(()=>void)|undefined;
},emitSelectDestination:(ops:Op[],dest:SelectDest,first:number,count:number)=>void) {
  // The caller supplies the shared destination emitter: select-program.ts
  // currently reaches the public error class through index.ts.
  const ops=builder.ops,exit=builder.label(),producerStops=new Set<number>();
  let distinctAt:number|undefined;
  const offset=(next:number):void=>{
    if(row.limit?.offset!==undefined)builder.jump(next,{code:'IfPos',p1:row.limit.offset,p2:0,p3:1},(op,pc)=>({...op,p2:pc} as Op));
  };
  const stopAfterRow=(inline:boolean):void=>{
    if(row.limit){
      if(row.compoundStops){row.compoundStops.push(ops.length);ops.push({code:'DecrJumpZero',p1:row.limit.count,p2:0});}
      else {
        if(inline)producerStops.add(ops.length);
        builder.jump(exit,{code:'DecrJumpZero',p1:row.limit.count,p2:0},(op,pc)=>({...op,p2:pc} as Op));
      }
    }
    if(row.destination.kind==='mem'||row.destination.kind==='exists'){
      if(inline)producerStops.add(ops.length);
      builder.jump(exit,{code:'Goto',p2:0},(op,pc)=>({...op,p2:pc} as Op));
    }
  };
  return {
    producerStops,
    innerLoop():void {
      const next=builder.label();
      // select.c:selectInnerLoop: skip qualified unsorted ALL input before EList.
      const earlyOffset=!row.sort&&row.distinctCursor===undefined&&!row.previousDistinct&&row.emitProjection!==undefined;
      if(earlyOffset)offset(next);
      if(row.sort?.deferPayload&&row.limit){
        const keyStart=row.sort.emitKeys(),slot=builder.register();
        builder.jump(next,{code:'SorterAdmit',p1:row.sort.cursor,keyStart,keyCount:row.sort.keyCount,capacity:row.limit.capacity,slot,jump:0},(op,pc)=>({...op,jump:pc} as Op));
        row.sort.deferPayload();
        ops.push({code:'SorterInsert',p1:row.sort.cursor,keyStart,keyCount:row.sort.keyCount,admittedSlot:slot,payload:row.first,payloadCount:row.count});
        builder.mark(next);builder.resolveLabel(next);
        return;
      }
      row.emitProjection?.();
      if(row.previousDistinct)emitOrderedDistinct(builder,row.previousDistinct,row.first,row.count,next);
      else if(row.distinctCursor!==undefined){
        distinctAt=ops.length;
        ops.push({code:'Found',p1:row.distinctCursor,keyStart:row.first,keyCount:row.count,jump:0},{code:'IdxInsert',p1:row.distinctCursor,keyStart:row.first,keyCount:row.count});
      }
      if(row.sort){
        const keyStart=row.sort.emitKeys();
        ops.push({code:'SorterInsert',p1:row.sort.cursor,keyStart,keyCount:row.sort.keyCount,payload:row.first,payloadCount:row.count,...(row.limit?{topN:row.limit.capacity}:{})});
      }else {
        if(!earlyOffset)offset(next);
        if(row.emitPositionedRow)row.emitPositionedRow();
        else emitSelectDestination(ops,row.destination,row.first,row.count);
        stopAfterRow(true);
      }
      builder.mark(next);builder.resolveLabel(next);
    },
    continueAt(pc:number):void {
      if(distinctAt!==undefined)(ops[distinctAt] as {jump:number}).jump=pc;
    },
    sortTail():void {
      if(!row.sort)return;
      const drain=builder.label(),next=builder.label();
      builder.jump(exit,{code:'SorterSort',p1:row.sort.cursor,emptyJump:0},(op,pc)=>({...op,emptyJump:pc} as Op));
      builder.mark(drain);offset(next);
      ops.push({code:'SorterData',p1:row.sort.cursor,p2:row.first,count:row.count});
      emitSelectDestination(ops,row.destination,row.first,row.count);stopAfterRow(false);
      builder.mark(next);builder.jump(drain,{code:'SorterNext',p1:row.sort.cursor,p2:0},(op,pc)=>({...op,p2:pc} as Op));
      builder.resolveLabel(drain);builder.resolveLabel(next);
    },
    finish():number {
      const end=ops.length;builder.mark(exit);builder.resolveLabel(exit);return end;
    },
  };
}
