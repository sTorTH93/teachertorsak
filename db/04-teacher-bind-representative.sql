-- Teacher-only grant for an existing, confirmed representative account.
begin;
create function classcheck_api.teacher_bind_representative(p_username text,p_room text)
returns text language plpgsql security definer set search_path='' as $$
declare target_uid uuid; teacher_uid uuid := auth.uid();
begin
 if teacher_uid is null or p_room is null or p_room !~ '^[a-zA-Z0-9-]{1,80}$'
    or p_username is null or p_username !~ '^[a-z0-9][a-z0-9_-]{2,31}$' then
   raise insufficient_privilege;
 end if;
 perform 1 from classcheck_live.rooms r
 join classcheck_live.teachers t on t.user_id=r.teacher_id and t.active
 where r.id=p_room and r.teacher_id=teacher_uid for share of r,t;
 if not found then raise insufficient_privilege; end if;
 select u.id into target_uid from auth.users u
 where u.email=p_username||'@rep.teachertorsak.vercel.app' and u.email_confirmed_at is not null
 for update;
 if not found or exists(select 1 from classcheck_live.teachers t where t.user_id=target_uid) then
   return 'not_ready';
 end if;
 insert into classcheck_live.representatives(user_id,username) values(target_uid,p_username)
 on conflict do nothing;
 perform 1 from classcheck_live.representatives r
 where r.user_id=target_uid and r.username=p_username and r.active for update;
 if not found then return 'not_ready'; end if;
 if exists(select 1 from classcheck_live.representative_rooms m where m.user_id=target_uid and m.room_id<>p_room) then
   return 'assigned_elsewhere';
 end if;
 insert into classcheck_live.representative_rooms(user_id,room_id) values(target_uid,p_room)
 on conflict do nothing;
 if found then return 'bound'; end if;
 return 'already_bound';
end;
$$;
revoke execute on function classcheck_api.teacher_bind_representative(text,text) from public,anon,authenticated;
grant execute on function classcheck_api.teacher_bind_representative(text,text) to authenticated;
commit;

