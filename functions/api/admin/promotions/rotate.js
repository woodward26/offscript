import { json } from "../../../_shared/http.js";
import {
  authorizePromotionAdmin,
  promotionAdminError,
  promotionState,
} from "./current.js";

export async function onRequestPost({ request, env }) {
  try {
    const { user, admin, weekKey } = await authorizePromotionAdmin(request, env);
    const { data, error } = await admin.rpc("rotate_promotion_week", {
      p_actor: user.id,
      p_week: weekKey,
    });
    if (error || !data?.[0]) throw error || new Error("PROMO_ROTATION_FAILED");
    return json(await promotionState(data[0], env, weekKey));
  } catch (error) {
    return promotionAdminError(error);
  }
}
