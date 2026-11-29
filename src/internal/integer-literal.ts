import {atoi64Prefix} from './mem.ts';
import {JSQLiteError} from './sqlite-error.ts';

/** util.c:sqlite3DecOrHexToI64. Input is the parser-owned numeric token. */
export function decOrHexToI64(text:string):{value:bigint;rc:number}{
 if(/^0x/i.test(text)){
  let i=2;while(text[i]==='0')i++;
  const start=i;let u=0n;
  while(i<text.length&&/[0-9a-f]/i.test(text[i]!)){u=BigInt.asUintN(64,u*16n+BigInt(parseInt(text[i++]!,16)));}
  return{value:BigInt.asIntN(64,u),rc:i-start>16?2:i!==text.length?1:0};
 }
 const {value,rc}=atoi64Prefix(Array.from(new TextEncoder().encode(text)));return{value,rc};
}

/** expr.c:codeInteger, including the lexical hex diagnostic and negFlag. */
export function codeIntegerValue(text:string,negative=false):bigint|number{
 const {value,rc}=decOrHexToI64(text);
 if((rc===3&&!negative)||rc===2||(negative&&value===-(1n<<63n))){
  if(/^0x/i.test(text))throw new JSQLiteError('sqlite',`hex literal too big: ${negative?'-':''}${text}`,{code:1});
  return Number((negative?'-':'')+text);
 }
 return negative?(rc===3?-(1n<<63n):-value):value;
}
