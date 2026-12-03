import {columnDefault, type Expression} from './expression-compiler.ts';
import type {Op} from './program.ts';
import type {ResolvedResult, ResolvedSource} from './resolve.ts';

type ResultReduction = NonNullable<ResolvedResult['expression']['reduction']>;

interface PositionedProjection {
  ops:Op[];
  allocate:()=>number;
  range:(count:number)=>number;
  bindColumn:(source:ResolvedSource,column:number)=>Expression;
  compileColumn:(expression:Expression)=>number;
  compileResult:(reduction:ResultReduction)=>number;
  missingResultTree:()=>never;
}

// select.c selectInnerLoop/innerLoopLoadRow -> expr.c sqlite3ExprCodeExprList.
// WHERE supplies the positioned access and may still rewrite covering reads.
export function createPositionedProjection({ops,allocate,range,bindColumn,compileColumn,compileResult,missingResultTree}:PositionedProjection) {
  const emitColumn=(source:ResolvedSource,column:number,target:number)=>{
    const expression=bindColumn(source,column);
    if(expression.kind==='column'&&!expression.generated&&!expression.aggregateColumn){
      if(expression.index<0&&expression.physicalColumnIndex===undefined){
        ops.push({code:'Rowid',p1:expression.cursor??0,p2:target});
      }else{
        ops.push({code:'Column',...columnDefault(expression.defaultColumn),p1:expression.physicalColumnIndex??expression.index,p2:target,p3:expression.cursor??0});
        // update.c sqlite3ColumnDefault: logical REAL re-expands compact integers.
        if(expression.affinity==='real')ops.push({code:'RealAffinity',p1:target});
      }
    }else{
      const value=compileColumn(expression);
      ops.push({code:'Copy',p1:value,p2:target});
    }
  };

  const emitExpression=(reduction:ResolvedResult['expression']['reduction'],target:number)=>{
    if(!reduction)return missingResultTree();
    const value=compileResult(reduction);
    ops.push({code:'Copy',p1:value,p2:target});
  };

  return {
    emitProjection(results:readonly ResolvedResult[],first:number,phaseBinding:boolean):void {
      results.forEach((result,index)=>{
        const target=first+index;
        // A phase binding can redirect even a direct column to a payload register.
        if(phaseBinding&&result.expression.reduction){
          emitExpression(result.expression.reduction,target);
        }else if(result.resolution==='coalesce'&&result.mergedSources!.every(ref=>ref.columnIndex>=0)){
          const ends:number[]=[];
          for(const ref of result.mergedSources!){
            const value=allocate();
            emitColumn(ref.source,ref.columnIndex,value);
            ends.push(ops.length);
            ops.push({code:'NotNull',p1:value,p2:target,jump:0});
          }
          ops.push({code:'Null',p2:target});
          for(const at of ends)(ops[at] as {jump:number}).jump=ops.length;
        }else if(result.source&&result.columnIndex!==null){
          emitColumn(result.source,result.columnIndex,target);
        }else{
          emitExpression(result.expression.reduction,target);
        }
      });
    },
    emitSnapshots(sources:readonly ResolvedSource[],demanded:(source:ResolvedSource,column:number)=>boolean,retain:(source:ResolvedSource,first:number,identity:number)=>void):void {
      for(const source of sources){
        const first=range(source.table.columns.length),identity=allocate();
        for(let i=0;i<source.table.columns.length;i++){
          if(demanded(source,i))emitColumn(source,i,first+i);
          else ops.push({code:'Null',p2:first+i});
        }
        emitColumn(source,-1,identity);
        retain(source,first,identity);
      }
    },
  };
}
