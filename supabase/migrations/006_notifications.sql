-- Notification feed. Announcements are system notifications; all other activity is in-app only.
create table if not exists public.portal_notifications(
 id uuid primary key default gen_random_uuid(), recipient uuid references public.profiles(id) on delete cascade,
 audience text check(audience in ('all','admin','participant','judge')), kind text not null check(kind in ('announcement','activity')),
 title text not null, body text not null, section text not null, created_at timestamptz not null default now(),
 announcement_id uuid references public.announcements(id) on delete cascade,
 check((recipient is null) <> (audience is null)), check((kind='announcement')=(announcement_id is not null))
);
create index if not exists portal_notifications_recipient_idx on public.portal_notifications(recipient,created_at desc);
create index if not exists portal_notifications_audience_idx on public.portal_notifications(audience,created_at desc);
create unique index if not exists portal_notifications_announcement_idx on public.portal_notifications(announcement_id) where announcement_id is not null;
create table if not exists public.notification_reads(notification_id uuid references public.portal_notifications(id) on delete cascade,user_id uuid references public.profiles(id) on delete cascade,read_at timestamptz not null default now(),primary key(notification_id,user_id));
alter table public.portal_notifications enable row level security;
alter table public.notification_reads enable row level security;
revoke all on public.portal_notifications,public.notification_reads from anon,authenticated;
grant select on public.portal_notifications to authenticated;
grant select,insert on public.notification_reads to authenticated;
create policy portal_notifications_read on public.portal_notifications for select to authenticated using(public.role_of() is not null and (recipient=auth.uid() or audience=public.role_of() or audience='all') and (kind='activity' or exists(select 1 from public.announcements a where a.id=announcement_id and a.published and (a.expires_at is null or a.expires_at>now()) and (a.audience='all' or a.audience=public.role_of()))));
create policy notification_reads_own on public.notification_reads for select to authenticated using(user_id=auth.uid());
create policy notification_reads_insert on public.notification_reads for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.portal_notifications n where n.id=notification_id));

create or replace function public.emit_portal_notification(who uuid,group_name text,k text,heading text,content text,destination text,announcement uuid default null) returns void language sql security definer set search_path=public,pg_temp as $$
 insert into public.portal_notifications(recipient,audience,kind,title,body,section,announcement_id) values(who,group_name,k,heading,content,destination,announcement);
$$;
revoke execute on function public.emit_portal_notification(uuid,text,text,text,text,text,uuid) from public,anon,authenticated;

create or replace function public.portal_activity_notification() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare leader uuid; person uuid; heading text; body text;
begin
 case TG_TABLE_NAME
 when 'announcements' then
   if TG_OP='UPDATE' and old.published=new.published and old.title=new.title and old.message=new.message and old.audience=new.audience and old.priority=new.priority and old.expires_at is not distinct from new.expires_at then return new; end if;
   delete from public.portal_notifications where announcement_id=new.id;
   if new.published and (new.expires_at is null or new.expires_at>now()) then perform public.emit_portal_notification(null,new.audience,'announcement',new.title,new.message,'announcements',new.id); end if;
 when 'teams' then
   if TG_OP='INSERT' then
     perform public.emit_portal_notification(new.owner,null,'activity','Registration received','Your hackathon registration has been recorded.','team');
     perform public.emit_portal_notification(null,'admin','activity','New registration','A participant or team registered for the hackathon.','registrations');
   elsif old.status is distinct from new.status or old.name is distinct from new.name then
     perform public.emit_portal_notification(new.owner,null,'activity','Registration updated','Your registration status is now '||new.status||'.','team');
   end if;
 when 'problem_statements' then
   if new.published and (TG_OP='INSERT' or not old.published or old.title is distinct from new.title or old.description is distinct from new.description or old.capacity is distinct from new.capacity) then
     perform public.emit_portal_notification(null,'participant','activity','Problem statements updated','The organizer has updated the available problem statements.','problem-statements');
   elsif TG_OP='UPDATE' and old.published and not new.published then
     perform public.emit_portal_notification(null,'participant','activity','Problem availability changed','Review the current list of published problems.','problem-statements');
   end if;
 when 'event_settings' then
   if old.selection_open is distinct from new.selection_open then perform public.emit_portal_notification(null,'participant','activity','Problem selection '||case when new.selection_open then 'opened' else 'closed' end,'Check the problem statements module for current availability.','problem-statements'); end if;
   if old.registration_open is distinct from new.registration_open then perform public.emit_portal_notification(null,'participant','activity','Registration '||case when new.registration_open then 'opened' else 'closed' end,'Check the registration module for current availability.','register'); end if;
 when 'problem_selections' then
   select owner into leader from public.teams where id=new.team_id;
   if leader is not null then perform public.emit_portal_notification(leader,null,'activity','Problem selection confirmed','Your problem statement selection has been saved.','problem-statements'); end if;
 when 'judge_assignments' then
   if TG_OP='DELETE' then person:=old.judge_id; heading:='Round assignment removed'; else person:=new.judge_id; heading:='New round assignment'; end if;
   if exists(select 1 from public.profiles where id=person) then perform public.emit_portal_notification(person,null,'activity',heading,'Review your assigned rounds and evaluations.','rounds'); end if;
 when 'round_teams' then
   if TG_OP='DELETE' then select owner into leader from public.teams where id=old.team_id; else select owner into leader from public.teams where id=new.team_id; end if;
   if leader is not null then perform public.emit_portal_notification(leader,null,'activity','Round eligibility updated','Review your eligible published rounds.','rounds'); end if;
 when 'rounds' then
   if TG_OP='INSERT' or old.published is distinct from new.published or old.submissions_open is distinct from new.submissions_open or old.evaluation_open is distinct from new.evaluation_open or old.deadline is distinct from new.deadline or old.completed is distinct from new.completed or old.instructions is distinct from new.instructions then
     if new.published or (TG_OP='UPDATE' and old.published) then
       for person in select t.owner from public.round_teams rt join public.teams t on t.id=rt.team_id where rt.round_id=new.id loop perform public.emit_portal_notification(person,null,'activity','Round updated','The organizer has changed a round. Review the current round details.','rounds'); end loop;
     end if;
     for person in select judge_id from public.judge_assignments where round_id=new.id loop perform public.emit_portal_notification(person,null,'activity','Assigned round updated','Review your assigned round details and evaluation availability.','rounds'); end loop;
   end if;
 when 'submissions' then
   if new.status='submitted' then
     select owner into leader from public.teams where id=new.team_id;
     if leader is not null then perform public.emit_portal_notification(leader,null,'activity','Submission received','Your project submission was saved successfully.','submissions'); end if;
     perform public.emit_portal_notification(null,'admin','activity','Project submitted','A team submitted a project.','submissions');
     for person in select judge_id from public.judge_assignments where round_id=new.round_id loop perform public.emit_portal_notification(person,null,'activity','New submission','A team submitted a project in your assigned round.','submissions'); end loop;
   end if;
 when 'evaluations' then
   if new.submitted then perform public.emit_portal_notification(new.judge_id,null,'activity','Evaluation saved','Your submitted evaluation is recorded.','history'); perform public.emit_portal_notification(null,'admin','activity','Evaluation submitted','A judge submitted or updated marks.','leaderboard'); end if;
 when 'leaderboard_publications' then
   if new.published then perform public.emit_portal_notification(null,'participant','activity','Leaderboard published','The organizer has published new results.','leaderboard'); elsif TG_OP='UPDATE' and old.published then perform public.emit_portal_notification(null,'participant','activity','Leaderboard visibility updated','Check the leaderboard for currently published results.','leaderboard'); end if;
 when 'audit_logs' then
   heading:=initcap(replace(new.action,'_',' '));
   body:='An administrative operation was completed.';
   if new.action<>'announcement' and new.actor is not null then perform public.emit_portal_notification(new.actor,null,'activity',heading,body,'dashboard'); end if;
 else null;
 end case;
 if TG_OP='DELETE' then return old; end if; return new;
end $$;
revoke execute on function public.portal_activity_notification() from public,anon,authenticated;

do $$ declare t text; begin
 foreach t in array array['announcements','teams','problem_statements','problem_selections','rounds','submissions','evaluations','leaderboard_publications','audit_logs'] loop
   execute format('create trigger portal_activity_notify after insert or update on public.%I for each row execute function public.portal_activity_notification()',t);
 end loop;
 foreach t in array array['judge_assignments','round_teams'] loop
   execute format('create trigger portal_activity_notify after insert or delete on public.%I for each row execute function public.portal_activity_notification()',t);
 end loop;
 create trigger portal_activity_notify after update on public.event_settings for each row execute function public.portal_activity_notification();
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='portal_notifications') then alter publication supabase_realtime add table public.portal_notifications; end if;
end $$;
