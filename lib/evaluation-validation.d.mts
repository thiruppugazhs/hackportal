export function validateMarks(raw:unknown,max:number):{ok:true;marks:number}|{ok:false;error:string};
export function evaluationError(error:{message?:string}|null):string;
