export type Member={name:string;email:string;phone:string;college:string;department:string;year:string;roll:string};
export type RegistrationData={name:string;kind:'individual'|'team';avatar:string;members:Member[]};
export const memberSchema:import('zod').ZodType<Member>;
export function validateRegistration(input:unknown):{ok:true;data:RegistrationData}|{ok:false;fields:Record<string,string>;error:string};
export function registrationError(error:{code?:string;message?:string}|null):string;
export function registrationAvailability(settings:{
  registration_open?:boolean|null;
  registration_start?:string|null;
  registration_end?:string|null;
  individual_allowed?:boolean|null;
  team_allowed?:boolean|null;
}|null,now?:number):{open:boolean;message:string};
