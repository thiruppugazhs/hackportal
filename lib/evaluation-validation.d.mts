export function validateMarks(raw:unknown,max:number):{ok:true;marks:number}|{ok:false;error:string};
export function parseJudgeLimit(raw:unknown):{ok:true;judgeLimit:number|null}|{ok:false;error:string};
export function isJudgeLimitReached(input:{judgeLimit?:number|string|null;otherSubmittedCount:number;judgeAlreadySubmitted:boolean}):boolean;
export function evaluationError(error:{message?:string}|null):string;
