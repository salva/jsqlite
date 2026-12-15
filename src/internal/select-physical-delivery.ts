import {emitOrderedDistinct, type OrderedDistinctState} from './select-delivery.ts';
import type {LimitRegisters} from './select-bounds.ts';
import type {SelectDest,SelectProgramBuilder} from './select-program.ts';
import type {Op} from './vdbe.ts';

type SortTailBuilder=Pick<SelectProgramBuilder<Op>,'ops'|'jump'|'label'|'mark'>;
type ScanRowBuilder=Pick<SelectProgramBuilder<Op>,'ops'|'jump'|'range'|'register'|'label'|'mark'|'patch'>;
type PhysicalDelivery={
  sorterCursor:number|undefined;
  resultStart:number;
  count:number;
  limit:Pick<LimitRegisters,'count'|'capacity'|'offset'>|undefined;
  producerExit:number;
  publish:()=>void;
};

// select.c selectInnerLoop / pushOntoSorter. The caller emits residual tests
// before this row and owns WHERE continuation and covering rewrites after it.
export function emitPhysicalScanRow<T>(builder:ScanRowBuilder,delivery:PhysicalDelivery,row:{
  scanNext:number;
  direct:boolean;
  distinct:boolean;
  distinctCursor:number;
  previousDistinct?:OrderedDistinctState|undefined;
  destinationKind:SelectDest['kind'];
  order:readonly {expression:T;resultIndex?:number}[];
  loadResult:(index:number)=>void;
  loadOrderExpression:(expression:T)=>number;
}):void {
  const {ops}=builder;
  const {sorterCursor,resultStart,count,limit,producerExit,publish}=delivery;
  const {scanNext,direct,distinct,distinctCursor,previousDistinct,destinationKind,order,loadResult,loadOrderExpression}=row;
  const boundedLoad=sorterCursor!==undefined&&limit!==undefined&&!distinct&&
    (destinationKind==='output'||destinationKind==='coroutine'||destinationKind==='mem'||destinationKind==='set');
  const keyStart=sorterCursor===undefined?undefined:builder.range(order.length);
  const loadedResults=new Set<number>();
  const loadOrder=()=>{
    order.forEach((term,i)=>{
      if(term.resultIndex!==undefined){
        if(boundedLoad&&!loadedResults.has(term.resultIndex)){
          loadResult(term.resultIndex);
          loadedResults.add(term.resultIndex);
        }
        ops.push({code:'Copy',p1:resultStart+term.resultIndex,p2:keyStart!+i});
      }else{
        const source=loadOrderExpression(term.expression);
        ops.push({code:'Copy',p1:source,p2:keyStart!+i});
      }
    });
  };
  let admittedSlot:number|undefined;
  if(boundedLoad){
    // select.c:pushOntoSorter tests keys before makeSorterRecord loads
    // the rest of the row. Result expressions used by ORDER are loaded once.
    loadOrder();
    admittedSlot=builder.register();
    builder.jump(scanNext,{code:'SorterAdmit',p1:sorterCursor!,keyStart:keyStart!,keyCount:order.length,capacity:limit.capacity,slot:admittedSlot,jump:0},(op,pc)=>({...op,jump:pc} as Op));
  }
  for(let i=0;i<count;i++){if(!loadedResults.has(i))loadResult(i);}
  if(previousDistinct)emitOrderedDistinct(builder,previousDistinct,resultStart,count,scanNext);
  else if(distinct){builder.jump(scanNext,{code:"Found",p1:distinctCursor,keyStart:resultStart,keyCount:count,jump:0},(op,pc)=>({...op,jump:pc} as Op));ops.push({code:"IdxInsert",p1:distinctCursor,keyStart:resultStart,keyCount:count});}
  if(sorterCursor!==undefined){
    if(!boundedLoad)loadOrder();
    ops.push({code:'SorterInsert',p1:sorterCursor,keyStart:keyStart!,keyCount:order.length,payload:resultStart,payloadCount:count,
      ...(admittedSlot!==undefined?{admittedSlot}:limit?{topN:limit.capacity}:{})});
  }
  if(direct){
    if(limit?.offset!==undefined)builder.jump(scanNext,{code:"IfPos",p1:limit.offset,p2:0,p3:1},(op,pc)=>({...op,p2:pc} as Op));
    publish();
    if(limit)builder.jump(producerExit,{code:"DecrJumpZero",p1:limit.count,p2:0},(op,pc)=>({...op,p2:pc} as Op));
  }
}

// select.c generateSortTail, after WHERE end. OFFSET skips payload reload
// in both delivery paths; this tail also closes the ordinary producer's sorter slot.
export function emitPhysicalSortTail(builder:SortTailBuilder,delivery:PhysicalDelivery,sortTail:number):number {
  const {ops}=builder;
  const {sorterCursor,resultStart,count,limit,producerExit,publish}=delivery;
  if(sorterCursor!==undefined){
    builder.mark(sortTail);
    const drain=builder.label(),drainNext=builder.label();
    builder.jump(producerExit,{code:"SorterSort",p1:sorterCursor,emptyJump:0},(op,pc)=>({...op,emptyJump:pc} as Op));
    builder.mark(drain);
    if(limit?.offset!==undefined)builder.jump(drainNext,{code:"IfPos",p1:limit.offset,p2:0,p3:1},(op,pc)=>({...op,p2:pc} as Op));
    ops.push({code:"SorterData",p1:sorterCursor,p2:resultStart,count:count});
    publish();
    if(limit)builder.jump(producerExit,{code:"DecrJumpZero",p1:limit.count,p2:0},(op,pc)=>({...op,p2:pc} as Op));
    builder.mark(drainNext);builder.jump(drain,{code:"SorterNext",p1:sorterCursor,p2:0},(op,pc)=>({...op,p2:pc} as Op));
  }
  builder.mark(producerExit);
  const exit=ops.length;
  if(sorterCursor!==undefined)ops.push({code:"PrivateCursorClose",p1:sorterCursor});
  return exit;
}
