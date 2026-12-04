-- Apply only in the new ClassCheck Supabase project. No changes to recovery tables.
begin;
create schema if not exists classcheck_live;
create schema if not exists classcheck_api;
revoke all on schema classcheck_live, classcheck_api from public, anon;
grant usage on schema classcheck_live, classcheck_api to authenticated;
create table if not exists classcheck_live.teachers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active boolean not null default true
);
create table if not exists classcheck_live.rooms (
  id text primary key,
  teacher_id uuid not null references classcheck_live.teachers(user_id),
  data jsonb not null check (jsonb_typeof(data)='object' and data->>'id'=id),
  revision integer not null default 0 check (revision>=0)
);
alter table classcheck_live.teachers enable row level security;
alter table classcheck_live.rooms enable row level security;
revoke all on all tables in schema classcheck_live from public, anon, authenticated;
grant select on classcheck_live.teachers to authenticated;
grant select, insert on classcheck_live.rooms to authenticated;
grant update(data,revision) on classcheck_live.rooms to authenticated;
create policy teacher_self on classcheck_live.teachers for select to authenticated
  using (user_id=(select auth.uid()) and active);
create policy room_own_active_teacher on classcheck_live.rooms for all to authenticated
  using (teacher_id=(select auth.uid()) and exists (select 1 from classcheck_live.teachers t where t.user_id=teacher_id and t.active))
  with check (teacher_id=(select auth.uid()) and exists (select 1 from classcheck_live.teachers t where t.user_id=teacher_id and t.active));
create function classcheck_api.has_teacher_access() returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select 1 from classcheck_live.teachers where user_id=(select auth.uid()) and active)
$$;
create function classcheck_api.list_rooms() returns table(id text, name text, subject text)
language sql stable security invoker set search_path='' as $$
  select r.id,r.data->>'name',r.data->>'subject' from classcheck_live.rooms r order by r.data->>'name', r.id
$$;
create function classcheck_api.get_room(p_id text) returns table(data jsonb,revision integer)
language sql stable security invoker set search_path='' as $$
  select r.data,r.revision from classcheck_live.rooms r where r.id=p_id
$$;
create function classcheck_api.save_room(p_id text,p_expected integer,p_data jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare new_revision integer;
begin
 if not classcheck_api.has_teacher_access() then raise insufficient_privilege; end if;
 if p_id is null or p_id !~ '^[a-zA-Z0-9-]{1,80}$' or p_expected is null or p_expected < -1
    or p_data->>'id' is distinct from p_id or octet_length(p_data::text)>500000
    or p_data ?| array['teacherPin','repPin'] then raise invalid_parameter_value; end if;
 if p_expected=-1 then
   insert into classcheck_live.rooms(id,teacher_id,data) values(p_id,auth.uid(),p_data)
     on conflict do nothing returning revision into new_revision;
 else
   update classcheck_live.rooms r set data=p_data,revision=r.revision+1
     where r.id=p_id and r.revision=p_expected returning r.revision into new_revision;
 end if;
 return new_revision;
end
$$;
revoke execute on all functions in schema classcheck_api from public, anon, authenticated;
grant execute on all functions in schema classcheck_api to authenticated;
commit;
