import {KeyInfo, type BuiltinCollation} from './comparison.ts';
import type {SelectNode} from './parse.ts';
import type {Op} from './program.ts';
import type {DatabaseEncoding} from './record.ts';
import type {LimitRegisters} from './select-bounds.ts';
import {emitSelectDestination, publishCoroutineOrder, type SelectDest, type SelectProgramBuilder} from './select-program.ts';

type EmitRow = (first:number,count:number)=>void;
export type CompoundMergeOrder = readonly {resultIndex:number;collation:BuiltinCollation;desc:boolean;nullsLarge:boolean}[];
export type OrderedLeafEmitter = (arm:SelectNode,destination:SelectDest,armIndex:number,order:CompoundMergeOrder,capacity:number|undefined,cleanup:Op[])=>boolean;
export type CompoundArmEmitter = (arm:SelectNode,emitRow:EmitRow,destination:SelectDest,armIndex:number)=>void;

export type CompoundTailEmitter = (arm:SelectNode,destination:SelectDest,limit:LimitRegisters|undefined,stops:number[])=>boolean;

interface CompoundMergeBindings {
  readonly encoding: DatabaseEncoding;
  readonly terms: readonly {collation:BuiltinCollation}[];
  readonly keyInfo: KeyInfo;
  readonly order: CompoundMergeOrder;
  readonly hasPreparedArms: boolean;
  readonly orderedAllPositioned: boolean;
  readonly directArmDestination?: boolean;
  readonly directSingletonArms?: boolean;
  readonly retainedSorters?: number[];
  emitBounds(): LimitRegisters | undefined;
  isSingletonProducer(arm:SelectNode): boolean;
  emitArm?: CompoundArmEmitter;
  emitOrderedLeaf?: OrderedLeafEmitter;
  emitTailArm?: CompoundTailEmitter;
  emitScalarArm(arm:SelectNode,emitRow:EmitRow): void;
  emitUnordered?(destination:SelectDest): void;
}

// select.c multiSelectByMerge / generateOutputSubroutine. Branches share the
// caller's builder; binding and leaf SELECT compilation stay with the caller.
export function emitCompoundMerge(child:SelectNode,builder:SelectProgramBuilder<Op>,destination:SelectDest,{
  encoding,terms,keyInfo,order,hasPreparedArms,orderedAllPositioned,directArmDestination,directSingletonArms,retainedSorters,emitBounds,isSingletonProducer,emitArm,emitOrderedLeaf,emitTailArm,emitScalarArm,emitUnordered,
}:CompoundMergeBindings):void {
    const ops=builder.ops,width=keyInfo.keyFieldCount;
    // select.c convertCompoundSelectToSubquery5502ff: set equality cannot
    // use an alternative ORDER collation. Produce the un-ordered compound
    // with its own merge/duplicate KeyInfo, then sort its surviving payload.
    const ownsArmDelivery=orderedAllPositioned||directArmDestination||retainedSorters!==undefined||emitOrderedLeaf!==undefined;
    if(emitUnordered){
      const cursor=builder.cursor(),row=builder.range(width),keys=builder.range(order.length),coroutine=builder.register();
      retainedSorters?.push(cursor);
      const retainedLimit=retainedSorters===undefined?undefined:emitBounds();
      ops.push({code:'SorterOpen',p1:cursor,keyInfo:new KeyInfo({encoding,totalFieldCount:order.length,keyFieldCount:order.length,terms:order})});
      const init=ops.length;ops.push({code:'InitCoroutine',p1:coroutine,p2:0,p3:ops.length+1});
      emitUnordered({kind:'coroutine',register:coroutine,first:row});
      ops.push({code:'EndCoroutine',p1:coroutine,p2:0});(ops[init] as {p2:number}).p2=ops.length;
      const limit=retainedSorters===undefined?emitBounds():retainedLimit;
      const loop=ops.length;ops.push({code:'Yield',p1:coroutine,p2:0});
      order.forEach((term,index)=>ops.push({code:'Copy',p1:row+term.resultIndex,p2:keys+index}));
      ops.push({code:'SorterInsert',p1:cursor,keyStart:keys,keyCount:order.length,payload:row,payloadCount:width,...(retainedLimit?.capacity===undefined?{}:{topN:retainedLimit.capacity})},{code:'Goto',p2:loop});
      const sort=ops.length;(ops[loop] as {p2:number}).p2=sort;ops.push({code:'SorterSort',p1:cursor,emptyJump:0});
      const read=ops.length;ops.push({code:'SorterData',p1:cursor,p2:row,count:width});
      const skip=limit?.offset!==undefined?ops.length:-1;if(skip>=0)ops.push({code:'IfPos',p1:limit!.offset!,p2:0,p3:1});
      emitSelectDestination(ops,destination,row,width);
      const done=limit?ops.length:-1;if(done>=0)ops.push({code:'DecrJumpZero',p1:limit!.count,p2:0});
      if(skip>=0)(ops[skip] as {p2:number}).p2=ops.length;
      ops.push({code:'SorterNext',p1:cursor,p2:read});const end=ops.length;
      (ops[sort] as {emptyJump:number}).emptyJump=end;
      if(limit){(ops[limit.ifZero] as {p2:number}).p2=end;(ops[done] as {p2:number}).p2=end;}
      if(retainedSorters!==undefined)ops.push({code:'PrivateCursorClose',p1:cursor});
      publishCoroutineOrder(destination,order.map(term=>term.resultIndex));
      return;
    }
    // select.c OP_Permutation maps ORDER terms to payload result slots.
    const mergeOrder=order.length?[...order]:Array.from({length:width},(_,resultIndex)=>({resultIndex,...terms[resultIndex]!,desc:false,nullsLarge:false}));
    // multiSelectByMerge appends missing result ordinals for non-ALL so
    // duplicate rows remain adjacent even when ORDER covers only a prefix.
    if(child.arms.slice(1).some(arm=>arm.operatorFromPrior!=='union-all')){
      for(let resultIndex=0;resultIndex<width;resultIndex++)if(!mergeOrder.some(term=>term.resultIndex===resultIndex))
        mergeOrder.push({resultIndex,...terms[resultIndex]!,desc:false,nullsLarge:false});
    }
    const mergeKeyInfo=new KeyInfo({encoding,totalFieldCount:mergeOrder.length,keyFieldCount:mergeOrder.length,terms:mergeOrder});
    const permutation=mergeOrder.map(term=>term.resultIndex);
    const limit=emitBounds();
    const ownedSorters:number[]=[];
    const leafCleanup:Op[]=[];
    const emitMerge=(firstArm:number,count:number,destination:SelectDest,root:boolean,producerLimit?:number)=>{
    const operator=child.arms[firstArm+count-1]!.operatorFromPrior;
    // select.c BalancedMerge splits only the maximal identical UNION/ALL
    // suffix, retaining mixed-operator left association and immutable links.
    let run=1;
    if(operator==='union'||operator==='union-all')while(run<count&&child.arms[firstArm+count-run]!.operatorFromPrior===operator)run++;
    const rightCount=run>3?Math.ceil(run/2):1,leftCount=count-rightCount;
    const mergeLimit=producerLimit??(root?limit?.capacity:undefined);
    const caps=operator==='union-all'&&mergeLimit!==undefined?[builder.register(),builder.register()]:undefined;
    if(caps){ops.push({code:'Copy',p1:mergeLimit!,p2:caps[0]!},{code:'Copy',p1:mergeLimit!,p2:caps[1]!});}
    const previous=operator==='union-all'?0:builder.range(width),seen=operator==='union-all'?0:builder.register();if(seen)ops.push({code:'Integer',p1:0n,p2:seen});
    const arms=[0,1].map(side=>{
      const branchFirst=side===0?firstArm:firstArm+leftCount,branchCount=side===0?leftCount:rightCount;
      const arm=child.arms[branchFirst]!;
      const returnReg=builder.register(),row=builder.range(width),cursor=builder.cursor();
      const initArm=ops.length;ops.push({code:'InitCoroutine',p1:returnReg,p2:0,p3:ops.length+1});
      if(branchCount>1){
        // multiSelectByMerge recursively compiles pPrior into destA. The
        // prefix already emits sorted keys; never materialize a completed graph.
        emitMerge(branchFirst,branchCount,{kind:'coroutine',register:returnReg,first:row},false,caps?.[side]);
        ops.push({code:'EndCoroutine',p1:returnReg,p2:0});
        (ops[initArm] as {p2:number}).p2=ops.length;
        return {returnReg,row};
      }
      const expressions=arm.result;
      const rowSelect={...child,result:expressions,from:arm.from,where:arm.where,hasDistinct:arm.hasDistinct,hasGroupBy:arm.hasGroupBy,hasHaving:arm.hasHaving,groupBy:arm.groupBy??Object.freeze([]),having:arm.having??null,hasCompound:false,hasValues:!!arm.valuesRows,hasOrderBy:false,orderBy:Object.freeze([]),limit:null,...(ownsArmDelivery?{offset:null,hasLimit:false}:{}),arms:Object.freeze([arm])};
      // A single source-free candidate is already ordered. Demand it via
      // the same coroutine destination, not a private one-row sorter.
      if((ownsArmDelivery||directSingletonArms)&&!rowSelect.from.items.length&&!arm.valuesRows&&!rowSelect.hasGroupBy&&isSingletonProducer(rowSelect)){
        const dest={kind:'coroutine',register:returnReg,first:row} as const;
        if(emitArm)emitArm(rowSelect,()=>{},dest,branchFirst);
        else emitScalarArm(rowSelect,(first,count)=>emitSelectDestination(ops,dest,first,count));
        ops.push({code:'EndCoroutine',p1:returnReg,p2:0});
        (ops[initArm] as {p2:number}).p2=ops.length;
        return {returnReg,row};
      }
      if(child.hasOrderBy&&emitOrderedLeaf?.(rowSelect,
        {kind:'coroutine',register:returnReg,first:row},branchFirst,mergeOrder,caps?.[side],leafCleanup)){
        ops.push({code:'EndCoroutine',p1:returnReg,p2:0});
        (ops[initArm] as {p2:number}).p2=ops.length;
        return {returnReg,row};
      }
      const keys=builder.range(mergeOrder.length);ops.push({code:'SorterOpen',p1:cursor,keyInfo:mergeKeyInfo});
      if(ownsArmDelivery)ownedSorters.push(cursor);
      {
        // select.c: multiSelectByMerge hands each leaf its own iLimit before
        // sqlite3Select emits the arm's store; this is not its publication limit.
        const capacity=caps?.[side];
        const store={kind:'sorter',cursor,keys:{first:keys,indexes:permutation},...(capacity===undefined?{}:{capacity})} as const;
        const emitRow=(first:number,count:number)=>emitSelectDestination(ops,store,first,count);
        // AggInfo emits through SelectDest itself, not the projected row callback.
        if(emitArm)emitArm(rowSelect,emitRow,orderedAllPositioned||directArmDestination?store:{kind:'sorter',cursor,keyCount:width},branchFirst);
        else emitScalarArm(rowSelect,emitRow);
      }
      const sort=ops.length;ops.push({code:'SorterSort',p1:cursor,emptyJump:0},{code:'SorterData',p1:cursor,p2:row,count:width},{code:'Yield',p1:returnReg,p2:0});
      const capEnd=caps?ops.length:-1;if(caps)ops.push({code:'DecrJumpZero',p1:caps[side]!,p2:0});
      ops.push({code:'SorterNext',p1:cursor,p2:sort+1});
      const end=ops.length;if(capEnd>=0)(ops[capEnd] as {p2:number}).p2=end;ops.push({code:'EndCoroutine',p1:returnReg,p2:0});(ops[sort] as {emptyJump:number}).emptyJump=end;(ops[initArm] as {p2:number}).p2=ops.length;
      return {returnReg,row};
    });
    const A=arms[0]!,B=arms[1]!,ends:number[]=[];
    const output=(row:number)=>{
      // generateOutputSubroutine: previous-key suppression precedes OFFSET.
      const unseen=seen?ops.length:-1;if(seen)ops.push({code:'IfNot',p1:seen,p2:0});
      const duplicate=operator==='union-all'?-1:ops.length;if(duplicate>=0)ops.push({code:'CompareGroup',left:row,right:previous,count:width,keyInfo,jump:0});
      if(unseen>=0)(ops[unseen] as {p2:number}).p2=ops.length;
      if(seen){for(let i=0;i<width;i++)ops.push({code:'Copy',p1:row+i,p2:previous+i});ops.push({code:'Integer',p1:1n,p2:seen});}
      const skip=root&&limit?.offset!==undefined?ops.length:-1;if(skip>=0)ops.push({code:'IfPos',p1:limit!.offset!,p2:0,p3:1});
      emitSelectDestination(ops,destination,row,width);
      if(root&&limit){ends.push(ops.length);ops.push({code:'DecrJumpZero',p1:limit.count,p2:0});}
      else if(producerLimit!==undefined){ends.push(ops.length);ops.push({code:'DecrJumpZero',p1:producerLimit,p2:0});}
      if(duplicate>=0)(ops[duplicate] as {jump:number}).jump=ops.length;if(skip>=0)(ops[skip] as {p2:number}).p2=ops.length;
    };
    const startA=ops.length;ops.push({code:'Yield',p1:A.returnReg,p2:0});
    const startB=ops.length;ops.push({code:'Yield',p1:B.returnReg,p2:0});
    const compare=ops.length;ops.push({code:'CompareJump',left:A.row,right:B.row,count:mergeOrder.length,permutation,keyInfo:mergeKeyInfo,less:0,equal:0,greater:0});
    const less=ops.length;if(operator!=='intersect')output(A.row);
    const nextA=ops.length;ops.push({code:'Yield',p1:A.returnReg,p2:0},{code:'Goto',p2:compare});
    const equal=ops.length;if(operator==='intersect'||operator==='union-all')output(A.row);
    const equalNext=ops.length;ops.push({code:'Yield',p1:A.returnReg,p2:0},{code:'Goto',p2:compare});
    const greater=ops.length;if(operator==='union'||operator==='union-all')output(B.row);
    const nextB=ops.length;ops.push({code:'Yield',p1:B.returnReg,p2:0},{code:'Goto',p2:compare});
    const eofA=ops.length;
    if(operator==='union'||operator==='union-all'){
      output(B.row);const advance=ops.length;ops.push({code:'Yield',p1:B.returnReg,p2:0},{code:'Goto',p2:eofA});ends.push(advance);
    }else{ends.push(ops.length);ops.push({code:'Goto',p2:0});}
    const eofB=ops.length;
    if(operator!=='intersect'){
      output(A.row);const advance=ops.length;ops.push({code:'Yield',p1:A.returnReg,p2:0},{code:'Goto',p2:eofB});ends.push(advance);
    }else{ends.push(ops.length);ops.push({code:'Goto',p2:0});}
    // select.c addrEofA_noB: only UNION/ALL positions B after empty A.
    const emptyA=ops.length;
    if(operator==='union'||operator==='union-all'){const emptyAdvance=ops.length;ops.push({code:'Yield',p1:B.returnReg,p2:0},{code:'Goto',p2:eofA});ends.push(emptyAdvance);}
    else{ends.push(ops.length);ops.push({code:'Goto',p2:0});}
    const end=ops.length;
    (ops[startA] as {p2:number}).p2=emptyA;(ops[startB] as {p2:number}).p2=eofB;
    (ops[nextA] as {p2:number}).p2=eofA;(ops[equalNext] as {p2:number}).p2=eofA;(ops[nextB] as {p2:number}).p2=eofB;
    Object.assign(ops[compare]!,{less,equal,greater});for(const at of ends)(ops[at] as {p2:number}).p2=end;
    if(root&&limit)(ops[limit.ifZero] as {p2:number}).p2=end;
    };
    const lastSet=child.hasOrderBy?child.arms.length-1:child.arms.reduce((last,arm,index)=>arm.operatorFromPrior==='union-all'?last:index,0);
    const sequentialAll=hasPreparedArms&&!child.hasOrderBy&&child.arms.every(arm=>!arm.operatorFromPrior||arm.operatorFromPrior==='union-all');
    if(!sequentialAll)emitMerge(0,lastSet+1,destination,true);
    // Both normal EOF and the compound LIMIT exit release arm-local sorters.
    for(const cursor of ownedSorters)ops.push({code:'PrivateCursorClose',p1:cursor});
    ops.push(...leafCleanup);
    // The consumer may stop pulling before reaching the producer's EOF.
    retainedSorters?.push(...ownedSorters);
    // multiSelect TK_ALL: same destination/common LIMIT, sequential right
    // arms after the sorted prefix. Never sort or deduplicate this ALL tail.
    const tailEnds:number[]=[];
    if(limit){tailEnds.push(ops.length);ops.push({code:'IfNot',p1:limit.count,p2:0});}
    for(let armIndex=sequentialAll?0:lastSet+1;armIndex<child.arms.length;armIndex++){
      const arm=child.arms[armIndex]!;
      for(const expressions of arm.valuesRows??[arm.result]){
        const rowSelect={...child,result:expressions,from:arm.from,where:arm.where,hasCompound:false,hasValues:false,hasOrderBy:false,orderBy:Object.freeze([]),limit:null,...(ownsArmDelivery?{offset:null,hasLimit:false}:{}),arms:Object.freeze([{...arm,result:expressions,origin:'select' as const,valuesRows:null}])};
        if(emitTailArm?.(rowSelect,destination,limit,tailEnds))continue;
        if(emitArm){
          // multiSelect TK_ALL tail uses the same linked producer and shared
          // root LIMIT. A coroutine exposes rows before OFFSET/destination;
          // never re-resolve a correlated arm without its NameContext.
          const coroutine=builder.register(),row=builder.range(width),init=ops.length;
          ops.push({code:'InitCoroutine',p1:coroutine,p2:0,p3:ops.length+1});
          emitArm(rowSelect,()=>{}, {kind:'coroutine',register:coroutine,first:row},armIndex);
          ops.push({code:'EndCoroutine',p1:coroutine,p2:0});(ops[init] as {p2:number}).p2=ops.length;
          const loop=ops.length;ops.push({code:'Yield',p1:coroutine,p2:0});
          const skip=limit?.offset!==undefined?ops.length:-1;if(skip>=0)ops.push({code:'IfPos',p1:limit!.offset!,p2:0,p3:1});
          emitSelectDestination(ops,destination,row,width);
          if(limit){tailEnds.push(ops.length);ops.push({code:'DecrJumpZero',p1:limit.count,p2:0});}
          if(skip>=0)(ops[skip] as {p2:number}).p2=ops.length;
          ops.push({code:'Goto',p2:loop});(ops[loop] as {p2:number}).p2=ops.length;
          continue;
        }
        emitScalarArm(rowSelect,(first,count)=>{
          const skip=limit?.offset!==undefined?ops.length:-1;if(skip>=0)ops.push({code:'IfPos',p1:limit!.offset!,p2:0,p3:1});
          emitSelectDestination(ops,destination,first,count);
          if(limit){tailEnds.push(ops.length);ops.push({code:'DecrJumpZero',p1:limit.count,p2:0});}
          if(skip>=0)(ops[skip] as {p2:number}).p2=ops.length;
        });
      }
    }
    const end=ops.length;for(const at of tailEnds)(ops[at] as {p2:number}).p2=end;
    // Native stores a synthesized ORDER on the root for a set operator and
    // extends that root's list for duplicate comparison. A sequential ALL
    // tail and keys appended only inside earlier arms prove no root slots.
    const rootSet=child.arms.at(-1)!.operatorFromPrior!=='union-all';
    if(rootSet||child.hasOrderBy)publishCoroutineOrder(destination,rootSet?permutation:order.map(term=>term.resultIndex));
}
