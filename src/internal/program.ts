import type {ColumnMetadata} from './result-types.ts';
import type {BtreeDatabase} from './btree.ts';
import type {BuiltinCollation, KeyInfo} from './comparison.ts';
import type {DateTimeEnvironment} from './date-time.ts';
import type {Mem, MemAffinity} from './mem.ts';
import type {ExprNode} from './parse.ts';
import type {PrivateStateLimits} from './private-state.ts';
import type {DatabaseEncoding} from './record.ts';
import type {PhysicalIndex, SchemaGraph} from './schema.ts';

export type Op =
  | { readonly code: "Integer"; readonly p1: bigint; readonly p2: number }
  | { readonly code: "Real"; readonly p1: number; readonly p2: number }
  // expr.c/whereLikeOptimizationStringFixup: UTF-8 program bytes, optional P3/P5 pass state.
  | { readonly code: "String8"; readonly p1: Uint8Array; readonly p2: number; readonly p3?: number; readonly p5?: 0|1 }
  | { readonly code: "Blob"; readonly p1: Uint8Array; readonly p2: number }
  | { readonly code: "FilterInit"; readonly p1:number; readonly bytes:number }
  | { readonly code: "FilterAdd"; readonly p1:number; readonly p3:number; readonly p4:number }
  | { readonly code: "Filter"; readonly p1:number; readonly p2:number; readonly p3:number; readonly p4:number; readonly probeCursor?:number }
  | { readonly code: "Null"; readonly p2: number }
  | { readonly code: "Copy"; readonly p1: number; readonly p2: number }
  | { readonly code: "Variable"; readonly p1: number; readonly p2: number }
  | { readonly code: "Binary"; readonly op: string; readonly p1:number; readonly p2:number; readonly p3:number; readonly collation:BuiltinCollation; readonly affinity?:MemAffinity }
  | { readonly code:"IfNullRow"; readonly p1:number; readonly p2:number; readonly p3:number }
  | { readonly code:"TypeCheck"; readonly p1:number; readonly affinity:MemAffinity; readonly table:string; readonly column:string; readonly type:string }
  | { readonly code:"Affinity"; readonly p1:number; readonly affinity:MemAffinity }
  | { readonly code: "Cast"; readonly p1:number; readonly affinity:MemAffinity }
  | { readonly code: "Function" | "PureFunc"; readonly p5?:'generated'; readonly name:string; readonly args:readonly number[]; readonly p2:number }
  | { readonly code: "AggStep"; readonly name:string; readonly args:readonly number[]; readonly p2:number; readonly collation:BuiltinCollation; readonly changed?:number; readonly windowInverse?:boolean }
  | { readonly code: "AggInverse"; readonly name:string; readonly args:readonly number[]; readonly p2:number; readonly collation:BuiltinCollation }
  | { readonly code: "AggFinal"; readonly name:string; readonly p1:number }
  | { readonly code: "AggValue"; readonly name:string; readonly p1:number; readonly p2:number }
  | { readonly code: "AggReset"; readonly registers:readonly number[]; readonly captureSeen?:number }
  | { readonly code: "CompareJump"; readonly permutation?:readonly number[]; readonly left:number; readonly right:number; readonly count:number; readonly keyInfo:KeyInfo; readonly less:number; readonly equal:number; readonly greater:number }
  | { readonly code: "CompareGroup"; readonly left:number; readonly right:number; readonly count:number; readonly keyInfo:KeyInfo; readonly jump:number }
  | { readonly code: "WindowRangeTest"; readonly bigNull?:boolean; readonly candidate:number; readonly current:number; readonly offset?:number; readonly mode:"end-current"|"end-following"|"end-unbounded"|"start-unbounded"|"start-current"|"start-preceding"|"start-following"; readonly descending:boolean; readonly collation:BuiltinCollation; readonly jump:number }
  | { readonly code: "CollSeq"; readonly collation:BuiltinCollation }
  | { readonly code: "ElseEq"; readonly p1:number; readonly jump:number }
  | { readonly code: "ShortCircuit"; readonly kind:"and"|"or"; readonly p1:number; readonly p2:number; readonly jump:number; readonly jumpIfNull?:boolean }
  | { readonly code: "Boolean"; readonly kind:"and"|"or"; readonly p1:number; readonly p2:number; readonly p3:number }
  | { readonly code: "NotNull"; readonly p1:number; readonly p2:number }
  | { readonly code: "Once"; readonly p1:number; readonly p2:number; readonly automaticTable?:number }
  | { readonly code: "RowSetTest"; readonly p1:number; readonly p2:number; readonly p3:number; readonly p4:number }
  | { readonly code: "Gosub"; readonly p1:number; readonly p2:number }
  | { readonly code: "BeginSubrtn"; readonly p2:number }
  | { readonly code: "Return"; readonly p1:number; readonly fallthrough?:boolean }
  | { readonly code: "InitCoroutine"; readonly p1:number; readonly p2:number; readonly p3:number }
  | { readonly code: "Yield"; readonly p1:number; readonly p2:number }
  | { readonly code: "EndCoroutine"; readonly p1:number; readonly p2:number }
  | { readonly code: "OpenDup"; readonly p1:number; readonly p2:number }
  | { readonly code: "Goto"; readonly p2:number }
  | { readonly code: "Subtract"; readonly p1: number; readonly p2: number; readonly p3: number }
  | { readonly code: "BitNot" | "Not"; readonly p1: number; readonly p2: number }
  | { readonly code: "OpenRead"; readonly p1: number; readonly p2?: number; readonly countKind?: 'table' | 'index' }
  | { readonly code: "Count"; readonly p1: number; readonly p2: number }
  | { readonly code: "CloseCountRead"; readonly p1: number }
  | { readonly code: "IndexNullRow";readonly p1:number }
  | { readonly code: "OpenIndex"; readonly orBranch?:boolean; readonly p1: number; readonly p2: number; readonly physical: PhysicalIndex }
  | { readonly code:"MetadataFilter";readonly p1:number;readonly schema:SchemaGraph;readonly input?:number;readonly database?:number;readonly module:string;readonly rowStart:number;readonly rowIdentity?:number;readonly p2:number }
  | { readonly code:"MetadataNext";readonly p1:number;readonly rowStart:number;readonly rowIdentity?:number;readonly p2:number }
  | { readonly code: "JsonTableRewind"; readonly p1:number; readonly input?:number; readonly root?:number; readonly recursive:boolean; readonly binaryContainers:boolean; readonly rowStart:number; readonly columns?:ReadonlySet<number>; readonly rowIdentity?:number; readonly p2:number }
  | { readonly code:'MetadataClose';readonly p1:number }
  | { readonly code:"JsonTableColumn";readonly p1:number;readonly column:number;readonly p2:number }
  | { readonly code:"JsonTableNullColumn";readonly p1:number;readonly column:number;readonly p2:number }
  | { readonly code: "JsonTableClose"; readonly p1:number }
  | { readonly code: "ScanCursorClose"; readonly p1:number }
  | { readonly code: "PrivateCursorClose"; readonly p1:number }
  | { readonly code: "JsonTableNext"; readonly p1:number; readonly rowStart:number; readonly columns?:ReadonlySet<number>; readonly rowIdentity?:number; readonly p2:number }
  | { readonly code: "SorterOpen"; readonly p1:number; readonly keyInfo:KeyInfo; readonly orderRecord?:true }
  | { readonly code: "SorterAdmit"; readonly p1:number; readonly keyStart:number; readonly keyCount:number; readonly capacity:number; readonly slot:number; readonly jump:number }
  | { readonly code: "SorterInsert"; readonly p1:number; readonly keyStart:number; readonly keyCount:number; readonly payload:number; readonly payloadCount:number; readonly topN?:number; readonly admittedSlot?:number }
  | { readonly code: "SorterSort"; readonly p1:number; readonly emptyJump:number }
  | { readonly code: "SorterData"; readonly p1:number; readonly p2:number; readonly count:number }
  | { readonly code: "SorterNext"; readonly p1:number; readonly p2:number }
  | { readonly code: "OpenFifo"; readonly p1:number }
  | { readonly code: "OpenPriorityQueue"; readonly p1:number; readonly keyInfo:KeyInfo }
  | { readonly code: "PriorityInsert"; readonly p1:number; readonly keyStart:number; readonly keyCount:number; readonly payloadStart:number; readonly payloadCount:number }
  | { readonly code: "PriorityShift"; readonly p1:number; readonly p2:number; readonly count:number; readonly emptyJump:number }
  | { readonly code: "FifoInsert"; readonly p1:number; readonly keyStart:number; readonly keyCount:number }
  | { readonly code: "FifoShift"; readonly p1:number; readonly p2:number; readonly count:number; readonly emptyJump:number }
  | { readonly code: "OpenEphemeral"; readonly p1:number; readonly keyInfo?:undefined; readonly tableColumns:number }
  | { readonly code: "OpenEphemeral"|"OpenAutoindex"; readonly p1:number; readonly keyInfo:KeyInfo; readonly p4KeyInfo?:KeyInfo; readonly insertionOrder?:boolean; readonly statementEncoding?:boolean }
  | { readonly code: "MakeRecord"; readonly p1:number; readonly p2:number; readonly p3:number; readonly p4Affinity?:readonly MemAffinity[] }
  | { readonly code: "NewRowid"; readonly p1:number; readonly p2:number }
  | { readonly code: "Insert"; readonly p1:number; readonly p2:number; readonly p3:number }
  | { readonly code: "Found" | "NotFound"; readonly p1:number; readonly keyStart:number; readonly keyCount:number; readonly jump:number }
  | { readonly code: "InSet"; readonly p1:number; readonly key:number; readonly output:number; readonly affinity:MemAffinity; readonly negated:boolean; readonly count?:number; readonly affinities?:readonly MemAffinity[] }
  | { readonly code: "IdxInsert"; readonly p1:number; readonly keyStart:number; readonly keyCount:number; readonly p2?:number; readonly useSeekResult?:boolean; readonly consumeRecord?:boolean; readonly replace?:boolean }
  | { readonly code: "SetDelete"; readonly p1:number; readonly keyStart:number; readonly keyCount:number }
  | { readonly code: "SetRetainIntersection"; readonly p1:number; readonly p2:number }
  | { readonly code: "ClearEphemeral"; readonly p1:number }
  | { readonly code: "ClearSorter"; readonly p1:number }
  | { readonly code: "EphemeralSort"; readonly p1:number }
  | { readonly code: "EphemeralRewind"; readonly p1:number; readonly p2:number }
  | { readonly code: "EphemeralSeekRowid"; readonly p1:number; readonly rowid:number; readonly jump:number }
  | { readonly code: "EphemeralRowid"; readonly p1:number; readonly p2:number }
  | { readonly code: "EphemeralData"; readonly p1:number; readonly p2:number; readonly count:number }
  | { readonly code: "EphemeralNext"; readonly p1:number; readonly p2:number }
  | { readonly code: "IfCursorSizeGt"; readonly p1:number; readonly threshold?:number; readonly thresholdRegister?:number; readonly registerAdjustment?:number; readonly jump:number }
  | { readonly code: "IfRegisterGt"; readonly left:number; readonly right:number; readonly jump:number }
  | { readonly code: "EphemeralDelete"; readonly p1:number }
  | { readonly code: "EphemeralPeekNextData"; readonly p1:number; readonly p2:number; readonly count:number; readonly emptyJump:number }
  | { readonly code: "EphemeralAdvanceData"; readonly p1:number; readonly p2:number; readonly count:number; readonly emptyJump?:number }
  | { readonly code: "IfEphemeralHasNext"; readonly p1:number; readonly jump:number }
  | { readonly code: "EphemeralResetPosition"; readonly p1:number }
  | { readonly code: "MustBeInt"; readonly p1:number; readonly p2?:number }
  | { readonly code: "WindowCheck"; readonly p1:number; readonly boundary:"starting"|"ending"|"nth"; readonly numeric:boolean }
  | { readonly code: "OffsetLimit"; readonly p1:number; readonly p2:number; readonly p3:number }
  | { readonly code: "IfNotZero"; readonly p1:number; readonly p2:number }
  | { readonly code: "IfPos"; readonly p1:number; readonly p2:number; readonly p3:number }
  | { readonly code: "DecrJumpZero"; readonly p1:number; readonly p2:number }
  | { readonly code: "IfEmpty"; readonly p1: number; readonly p2: number }
  | { readonly code: "Rewind"; readonly p1?: number; readonly p2: number }
  | { readonly code: "Last"; readonly p1?: number; readonly p2: number }
  | { readonly code: "SeekRowid"; readonly p1?:number; readonly key:number; readonly p2:number }
  | { readonly code: "SeekRowidRange"; readonly p1?:number; readonly key:number; readonly inclusive:boolean; readonly reverse:boolean; readonly p2:number }
  | { readonly code: "RowidUpperBound"; readonly p1?:number; readonly key:number; readonly inclusive:boolean; readonly p2:number }
  | { readonly code: "RowidLowerBound"; readonly p1?:number; readonly key:number; readonly inclusive:boolean; readonly p2:number }
  | { readonly code: "IndexRewind"; readonly p1: number; readonly p2: number }
  | { readonly code: "IndexLast"; readonly p1: number; readonly p2: number }
  | { readonly code:"InListValue";readonly values:readonly number[];readonly indexRegister:number;readonly target:number;readonly p2:number;readonly setKey?:{readonly affinity:MemAffinity;readonly keyInfo:KeyInfo;readonly fieldOrdinal?:number;readonly reverse?:boolean} }
  | { readonly code:"IndexSeekPrefix";readonly p1:number;readonly keys:readonly number[];readonly affinities:readonly MemAffinity[];readonly keyInfo:KeyInfo;readonly reverse:boolean;readonly strict?:boolean;readonly seekScan?:Readonly<{steps:number;hasRange:boolean}>;readonly p2:number }
  | { readonly code:'IndexSeekHit';readonly p1:number;readonly keys:readonly number[];readonly affinities:readonly MemAffinity[];readonly keyInfo:KeyInfo }
  | { readonly code:'IndexIfNoHope';readonly p1:number;readonly keys:readonly number[];readonly affinities:readonly MemAffinity[];readonly keyInfo:KeyInfo;readonly p2:number }
  | { readonly code:"IndexPrefixEnd";readonly p1:number;readonly keys:readonly number[];readonly affinities:readonly MemAffinity[];readonly keyInfo:KeyInfo;readonly p2:number }
  | { readonly code:"IndexRangeEnd";readonly p1:number;readonly field:number;readonly key:number;readonly affinity:MemAffinity;readonly collation:BuiltinCollation;readonly operator:"lt"|"le"|"gt"|"ge";readonly p2:number }
  | { readonly code: "DeferredSeek"; readonly p1: number; readonly p2: number }
  | { readonly code: "DeferredIndexSeek"; readonly p1:number; readonly p2:number; readonly primaryKeyFields:readonly number[]; readonly physical:PhysicalIndex }
  | { readonly code: "NullRow"; readonly p1: number }
  | { readonly code: "Column"; readonly p1: number; readonly p2: number; readonly p3?: number; readonly affinity?: MemAffinity; readonly inProbe?:boolean; readonly columnDefault?:{readonly expression:ExprNode;readonly affinity:MemAffinity}; readonly defaultMem?:Mem }
  | { readonly code: "RealAffinity"; readonly p1: number }
  | { readonly code: "Rowid"; readonly p1?: number; readonly p2: number; readonly inProbe?:boolean }
  | { readonly code: "Eq"; readonly p1: number; readonly p2: number; readonly p3: number; readonly affinity: MemAffinity; readonly collation: BuiltinCollation }
  | { readonly code: "IsNull"; readonly p1:number; readonly p2:number }
  | { readonly code: "IfNot"; readonly p1: number; readonly p2: number; readonly residual?: boolean; readonly whenTrue?: boolean; readonly jumpIfNull?: boolean }
  | { readonly code: "Next"; readonly p1?: number; readonly p2: number }
  | { readonly code: "Prev"; readonly p1?: number; readonly p2: number }
  | { readonly code: "IndexNext"; readonly p1: number; readonly p2: number }
  | { readonly code: "IndexPrev"; readonly p1: number; readonly p2: number }
  | { readonly code: "ResultRow"; readonly p1: number; readonly p2: number }
  | { readonly code: "Halt" };

export interface ParameterDescriptor { readonly name: string | null }
export interface Program {
  readonly expmask?:number;
  readonly ops: readonly Op[];
  readonly registers: number;
  readonly columns: readonly ColumnMetadata[];
  readonly parameters: readonly ParameterDescriptor[];
  readonly database?: BtreeDatabase;
  readonly maxRows?: number;
  readonly maxWorkUnits: number;
  readonly maxResultBytes: number;
  readonly privateStateLimits: PrivateStateLimits;
  readonly encoding: DatabaseEncoding;
  readonly dateTimeEnvironment?: DateTimeEnvironment;
  /** Immutable prepare-time WHERE search accounting. Each execution copies it
   * into a fresh production-private counter set. */
  readonly whereAccounting?: Readonly<{plannerCandidates:number;plannerPaths:number}>;
}

export interface ParameterBuilder { maximum: number; readonly names: (string | null)[]; readonly named: Map<string, number>; positions?:Map<number,number> }
