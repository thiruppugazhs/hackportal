export function ticketSecret(): string;
export function signTicketPayload(teamId: string, secret?: string): string;
export type ParsedTicketInput =
  | {ok: true; kind: 'team_id'; teamId: string}
  | {ok: true; kind: 'team_number'; number: number}
  | {ok: false; error: string};
export function parseTicketInput(raw: string, secret?: string): ParsedTicketInput;
