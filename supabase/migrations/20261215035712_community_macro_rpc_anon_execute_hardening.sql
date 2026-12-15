-- Remove inherited legacy anon grants from authenticated-only community moderation/report RPCs.
revoke execute on function public.submit_community_content_report(text, uuid, text, text) from anon;
revoke execute on function public.admin_list_community_content_reports(text, integer) from anon;
