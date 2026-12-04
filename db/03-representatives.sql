-- Apply in a test database first. No accounts are created by this migration.
begin;
create table classcheck_live.representatives (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9][a-z0-9_-]{2,31}$'),
  active boolean not null default true
);
create table classcheck_live.representative_rooms (
  user_id uuid references classcheck_live.representatives(user_id) on delete cascade,
  room_id text references classcheck_live.rooms(id) on delete cascade,
  primary key(user_id,room_id)
);
create table classcheck_live.representative_status_log (
  id bigint generated always as identity primary key,
  actor uuid not null, room_id text not null, assignment_id text not null, student_id text not null,
  old_status text not null, new_status text not null, recorded_at timestamptz not null default now()
);
alter table classcheck_live.representatives enable row level security;
alter table classcheck_live.representative_rooms enable row level security;
alter table classcheck_live.representative_status_log enable row level security;
revoke all on classcheck_live.representatives,classcheck_live.representative_rooms,classcheck_live.representative_status_log from public,anon,authenticated;

-- Administrator only: bind a confirmed Auth identity to an explicitly selected room.
create function classcheck_live.grant_rep_room(p_username text,p_room text) returns void
language plpgsql security invoker set search_path='' as $$
declare uid uuid;
begin
 if p_username is null or p_username !~ '^[a-z0-9][a-z0-9_-]{2,31}$' then raise invalid_parameter_value; end if;
 select id into strict uid from auth.users
 where lower(email)=p_username||'@rep.teachertorsak.vercel.app' and email_confirmed_at is not null;
 if exists(select 1 from classcheck_live.teachers where user_id=uid) then raise insufficient_privilege; end if;
 if not exists(select 1 from classcheck_live.rooms r join classcheck_live.teachers t on t.user_id=r.teacher_id and t.active where r.id=p_room) then
   raise invalid_parameter_value;
 end if;
 insert into classcheck_live.representatives(user_id,username) values(uid,p_username) on conflict do nothing;
 if not exists(select 1 from classcheck_live.representatives where user_id=uid and username=p_username and active) then
   raise insufficient_privilege;
 end if;
 insert into classcheck_live.representative_rooms(user_id,room_id) values(uid,p_room) on conflict do nothing;
end;
$$;
revoke execute on function classcheck_live.grant_rep_room(text,text) from public,anon,authenticated;

-- Called only by the RPCs below. Actor and room must have active permissions.
create function classcheck_live.rep_allowed(p_room text) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from classcheck_live.representative_rooms m
 join classcheck_live.representatives x on x.user_id=m.user_id and x.active
 join classcheck_live.rooms r on r.id=m.room_id
 join classcheck_live.teachers t on t.user_id=r.teacher_id and t.active
 where m.user_id=(select auth.uid()) and m.room_id=p_room)
$$;
revoke execute on function classcheck_live.rep_allowed(text) from public,anon,authenticated;

create function classcheck_api.rep_rooms() returns table(id text,name text)
language sql stable security definer set search_path='' as $$
 select r.id,r.data->>'name' from classcheck_live.representative_rooms m
 join classcheck_live.rooms r on r.id=m.room_id
 where m.user_id=(select auth.uid()) and classcheck_live.rep_allowed(m.room_id)
 order by r.data->>'name',r.id
$$;

create function classcheck_api.rep_room(p_room text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'id',r.id,'name',r.data->>'name','revision',r.revision,
   'assignments',coalesce((select jsonb_agg(jsonb_build_object('id',a->>'id','title',a->>'title','subject',a->>'subject'))
      from jsonb_array_elements(r.data->'assignments') a),'[]'::jsonb),
   'students',coalesce((select jsonb_agg(jsonb_build_object('id',s->>'id','number',s->'studentNumber'))
      from jsonb_array_elements(r.data->'students') s),'[]'::jsonb),
   'statuses', coalesce((select jsonb_object_agg(e.key,e.value->>'status') from jsonb_each(r.data->'submissions') e
      where e.value->>'status' in ('PENDING','SUBMITTED','LATE','NOT_SUBMITTED')
       and e.key=(e.value->>'assignmentId')||'_'||(e.value->>'studentId')
       and exists(select 1 from jsonb_array_elements(r.data->'assignments') a where a->>'id'=e.value->>'assignmentId')
       and exists(select 1 from jsonb_array_elements(r.data->'students') s where s->>'id'=e.value->>'studentId')),'{}'::jsonb)
 ) from classcheck_live.rooms r where r.id=p_room and classcheck_live.rep_allowed(r.id)
$$;

create function classcheck_api.rep_set_status(p_room text,p_assignment text,p_student text,p_status text,p_revision integer)
returns integer language plpgsql security definer set search_path='' as $$
declare room_data jsonb; prev_revision integer; old_entry jsonb; k text; actor_name text;
begin
 if p_status is null or p_status not in ('PENDING','SUBMITTED','LATE','NOT_SUBMITTED') or p_revision is null then
   raise invalid_parameter_value;
 end if;
 select x.username into actor_name from classcheck_live.representatives x
 join classcheck_live.representative_rooms m on m.user_id=x.user_id
 join classcheck_live.rooms r on r.id=m.room_id
 join classcheck_live.teachers t on t.user_id=r.teacher_id
 where x.user_id=(select auth.uid()) and x.active and t.active and m.room_id=p_room
 for share of x,m,t;
 if not found then raise insufficient_privilege; end if;
 select data,revision into room_data,prev_revision from classcheck_live.rooms where id=p_room for update;
 if not found then raise insufficient_privilege; end if;
 if prev_revision<>p_revision then return null; end if;
 if not exists(select 1 from jsonb_array_elements(room_data->'assignments') a where a->>'id'=p_assignment)
 or not exists(select 1 from jsonb_array_elements(room_data->'students') s where s->>'id'=p_student) then
   raise invalid_parameter_value;
 end if;
 k:=p_assignment||'_'||p_student;
 old_entry:=room_data->'submissions'->k;
 if coalesce(old_entry->>'status','PENDING')=p_status then return prev_revision; end if;
 update classcheck_live.rooms set
   data=jsonb_set(room_data,array['submissions',k],
     coalesce(old_entry,jsonb_build_object('id',gen_random_uuid(),'assignmentId',p_assignment,'studentId',p_student,'score',null))
      ||jsonb_build_object('status',p_status,'checkedBy','ตัวแทน: '||actor_name,'updatedAt',now()),true),
   revision=prev_revision+1
 where id=p_room;
 insert into classcheck_live.representative_status_log(actor,room_id,assignment_id,student_id,old_status,new_status)
 values(auth.uid(),p_room,p_assignment,p_student,coalesce(old_entry->>'status','PENDING'),p_status);
 return prev_revision+1;
end;
$$;
revoke execute on function classcheck_api.rep_rooms(),classcheck_api.rep_room(text),classcheck_api.rep_set_status(text,text,text,text,integer) from public,anon,authenticated;
grant execute on function classcheck_api.rep_rooms(),classcheck_api.rep_room(text),classcheck_api.rep_set_status(text,text,text,text,integer) to authenticated;
commit;
