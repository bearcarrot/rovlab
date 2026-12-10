-- Admin in-app replies to member contact messages.
alter table public.contact_messages
  add column if not exists admin_reply text check (admin_reply is null or char_length(admin_reply) <= 2000),
  add column if not exists admin_replied_at timestamptz;
alter table public.notifications add column if not exists message text;
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('mention', 'reply', 'like', 'follow', 'contact_reply'));

drop function if exists public.list_notifications(integer);
create function public.list_notifications(p_limit integer default 50)
returns table(id uuid, type text, actor_id uuid, actor_name text, actor_handle text, comment_id uuid, hero_slug text,
 created_at timestamptz, read_at timestamptz, actor_verified_category text, actor_avatar_url text,
 actor_verified_rank text, actor_rank_code text, actor_is_supporter boolean, message text)
language sql stable security definer set search_path = '' as $function$
 select n.id,n.type,n.actor_id,p.display_name,p.handle,n.comment_id,n.hero_slug,n.created_at,n.read_at,
        p.verified_category,p.avatar_url,
        case when p.verified_rank_expires_at > now() then p.verified_rank else null end,
        p.rank_code,exists (select 1 from public.supporters s where s.user_id=n.actor_id),n.message
 from public.notifications n join public.profiles p on p.id=n.actor_id
 where n.user_id=auth.uid()
 order by n.created_at desc limit least(greatest(p_limit,1),100)
$function$;
revoke all on function public.list_notifications(integer) from public, anon;
grant execute on function public.list_notifications(integer) to authenticated;

drop function if exists public.admin_list_contact_messages(text, integer, integer);
create function public.admin_list_contact_messages(p_status text default 'new',p_limit integer default 20,p_offset integer default 0)
returns table(id uuid,created_at timestamptz,name text,email text,topic text,message text,status text,admin_note text,
 reviewed_at timestamptz,user_id uuid,display_name text,handle text,total_count bigint,admin_reply text,admin_replied_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
 if not public.is_admin() then raise exception using message='คุณไม่มีสิทธิ์ทำรายการนี้',detail='FORBIDDEN',errcode='P0001'; end if;
 return query select m.id,m.created_at,m.name,m.email,m.topic,m.message,m.status,m.admin_note,m.reviewed_at,
   m.user_id,p.display_name,p.handle,count(*) over() as total_count,m.admin_reply,m.admin_replied_at
 from public.contact_messages m left join public.profiles p on p.id=m.user_id
 where (coalesce(p_status,'all')='all' or m.status=p_status)
 order by m.created_at desc limit least(greatest(coalesce(p_limit,20),1),50) offset greatest(coalesce(p_offset,0),0);
end;
$$;
revoke execute on function public.admin_list_contact_messages(text,integer,integer) from public, anon;
grant execute on function public.admin_list_contact_messages(text,integer,integer) to authenticated;

create or replace function public.admin_reply_contact_message(p_id uuid,p_reply text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid; v_reply text:=btrim(coalesce(p_reply,''));
begin
 if not public.is_admin() then raise exception using message='คุณไม่มีสิทธิ์ทำรายการนี้',detail='FORBIDDEN',errcode='P0001'; end if;
 if char_length(v_reply)<1 or char_length(v_reply)>2000 then raise exception using message='ข้อความตอบกลับต้องมีความยาว 1–2000 ตัวอักษร',detail='INVALID_REPLY',errcode='P0001'; end if;
 select user_id into v_user_id from public.contact_messages where id=p_id for update;
 if not found then raise exception using message='ไม่พบข้อความติดต่อ',detail='NOT_FOUND',errcode='P0001'; end if;
 if v_user_id is null then raise exception using message='ผู้ส่งไม่ได้เข้าสู่ระบบ จึงส่งการแจ้งเตือนกลับไม่ได้',detail='GUEST_CONTACT',errcode='P0001'; end if;
 update public.contact_messages set admin_reply=v_reply,admin_replied_at=now(),status='replied',reviewed_at=now() where id=p_id;
 insert into public.notifications(user_id,actor_id,type,message) values(v_user_id,auth.uid(),'contact_reply',v_reply);
end;
$$;
revoke all on function public.admin_reply_contact_message(uuid,text) from public, anon;
grant execute on function public.admin_reply_contact_message(uuid,text) to authenticated;
notify pgrst,'reload schema';

-- Keep web-push behavior aligned with the existing "replies" preference.
create or replace function public.notifications_push_trg()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
  if new.type in ('reply', 'mention', 'contact_reply')
     and exists (select 1 from public.push_subscriptions s where s.user_id = new.user_id)
     and coalesce((select p.replies from public.push_preferences p where p.user_id = new.user_id), true) then
    begin
      perform public.push_enqueue('notification', new.id, null);
    exception when others then
      raise warning 'push_enqueue failed: %', sqlerrm;
    end;
  end if;
  return null;
end
$function$;
