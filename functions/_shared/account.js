export async function readAccountSummary(admin, user) {
  const { error: grantError } = await admin.rpc("grant_initial_free_credit", { p_user: user.id });
  if (grantError) throw new Error("FREE_CREDIT_GRANT_FAILED");
  const { data: credits, error } = await admin.from("credit_units")
    .select("class,status,expires_at").eq("user_id", user.id).order("created_at");
  if (error) throw new Error("ACCOUNT_READ_FAILED");
  const available = (credits || []).filter((credit) =>
    credit.status === "available" && (!credit.expires_at || Date.parse(credit.expires_at) > Date.now()));
  const count = (name) => available.filter((credit) => credit.class === name).length;
  const promotionalExpiresAt = available
    .filter((credit) => credit.class === "promotional" && credit.expires_at)
    .reduce((earliest, credit) => (!earliest || Date.parse(credit.expires_at) < Date.parse(earliest)
      ? credit.expires_at
      : earliest), null);
  return {
    user,
    balance: {
      total: available.length,
      free: count("free"),
      paid: count("paid"),
      promotional: count("promotional"),
      promotionalExpiresAt,
    },
    activeTrip: null,
  };
}
