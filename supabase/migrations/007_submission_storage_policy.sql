begin;

-- Inside these subqueries, an unqualified "name" refers to the round
-- or attachment name. Compare against the outer Storage object path.
alter policy submission_upload on storage.objects
  with check (
    bucket_id = 'submissions'
    and (storage.foldername(objects.name))[1] = (select auth.uid())::text
    and exists (
      select 1
      from public.submissions as submission
      join public.rounds as round on round.id = submission.round_id
      where submission.id::text = (storage.foldername(objects.name))[2]
        and public.owns_team(submission.team_id)
        and public.eligible(round.id, submission.team_id)
        and round.published
        and round.submissions_open
        and now() between round.starts_at and round.deadline
        and not round.completed
    )
  );

alter policy submission_download on storage.objects
  using (
    bucket_id = 'submissions'
    and (
      public.role_of() = 'admin'
      or exists (
        select 1
        from public.submission_files as attachment
        where attachment.path = objects.name
      )
    )
  );

commit;
