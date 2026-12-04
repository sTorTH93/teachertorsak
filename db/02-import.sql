begin;
-- This migration defines an administrator-only import. It copies into the app
-- schema; the four recovery tables are never modified.
create function classcheck_live.seed_recovered(p_teacher uuid,p_display text)
returns integer language plpgsql security invoker set search_path='' as $$
declare imported integer;
begin
 if not exists(select 1 from auth.users where id=p_teacher and email_confirmed_at is not null) then
   raise exception 'A confirmed Auth user is required';
 end if;
 if (select count(*) from classcheck_recovery.rooms)<>6
    or (select count(*) from classcheck_recovery.assignments)<>6
    or (select count(*) from classcheck_recovery.students)<>212
    or (select count(*) from classcheck_recovery.scores)<>5 then
   raise exception 'Recovery totals differ from the verified snapshot';
 end if;
 insert into classcheck_live.teachers(user_id) values(p_teacher) on conflict do nothing;
 insert into classcheck_live.rooms(id,teacher_id,data)
 select key.room_id,p_teacher,jsonb_build_object(
   'id',key.room_id,'name',r.room,'subject',r.subject,'subjects',jsonb_build_array(r.subject),
   'teacherName',p_display,'createdAt','2026-12-04T00:00:00.000Z',
   'students',coalesce((select jsonb_agg(jsonb_build_object(
      'id','s-'||s.no,'studentNumber',s.no,'name',s.name,
      'recoveredSummary',jsonb_build_object('submitted',s.submitted_total,'late',s.late_total,'notSubmitted',s.not_submitted_total)
   ) order by s.no) from classcheck_recovery.students s where s.room=r.room),'[]'::jsonb),
   'assignments',coalesce((select jsonb_agg(jsonb_build_object(
      'id','a-'||a.idx,'classroomId',key.room_id,'title',a.title,'maxScore',a.max_score,
      'subject',r.subject,'deadline',null,'createdAt','2026-12-04T00:00:00.000Z'
   ) order by a.idx) from classcheck_recovery.assignments a where a.room=r.room),'[]'::jsonb),
   'submissions', coalesce((select jsonb_object_agg('a-'||s.assignment_idx||'_s-'||s.no,jsonb_build_object(
      'id','recovered-'||s.assignment_idx||'-'||s.no,'assignmentId','a-'||s.assignment_idx,
      'studentId','s-'||s.no,'status','PENDING','score',s.score,
      'updatedAt','2026-12-04T00:00:00.000Z'
   )) from classcheck_recovery.scores s where s.room=r.room),'{}'::jsonb)
 ) from classcheck_recovery.rooms r
 cross join lateral (select 'recovered-'||md5(r.room) as room_id) key
 on conflict do nothing;
 get diagnostics imported=row_count;
 return imported;
end;
$$;
revoke execute on function classcheck_live.seed_recovered(uuid,text) from public, anon, authenticated;
commit;
