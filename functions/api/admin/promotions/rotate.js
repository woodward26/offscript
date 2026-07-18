import { apiError, json } from "../../../_shared/http.js";
import { launchGateError } from "../../../_shared/launch.js";
import {
  authorizePromotionAdmin,
  promotionAdminError,
  promotionState,
} from "./current.js";

export async function onRequestPost({ request, env }) {
  const launchError = launchGateError(env, {
    flag: "LAUNCH_PROMOTIONS_ENABLED",
    code: "PROMOTIONS_DISABLED",
    message: "Promotion changes are not available yet.",
  });
  if (launchError) return launchError;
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
