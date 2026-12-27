import { handleShareMeta } from "../_shared/shareMeta";
type Env = Parameters<typeof handleShareMeta>[1];
export const onRequest = ({ request, env, params }: { request: Request; env: Env; params: { shareId: string } }) =>
  handleShareMeta(request, env, "tier-list", params.shareId);
