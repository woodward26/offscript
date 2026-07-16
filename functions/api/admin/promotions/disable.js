import { apiError, readJson, json } from "../../../_shared/http.js";
import {
  authorizePromotionAdmin,
  promotionAdminError,
  promotionState,
} from "./current.js";

export async function onRequestPost({ request, env }) {
  try {
    const { user, admin, weekKey } = await authorizePromotionAdmin(request, env);
    const body = await readJson(request, 128);
    if (typeof body?.active !== "boolean") {
      return apiError("PROMO_STATE_INVALID", "Choose whether the promotion is active.", 400);
    }
    const { data, error } = await admin.rpc("set_promotion_active", {
      p_actor: user.id,
      p_week: weekKey,
      p_active: body.active,
    });
    if (error || !data?.[0]) throw error || new Error("PROMO_STATE_FAILED");
    return json(await promotionState(data[0], env, weekKey));
  } catch (error) {
    return promotionAdminError(error);
  }
}
