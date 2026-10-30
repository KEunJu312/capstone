import { accountRequest } from "./api";

export type IdentityPurpose = "LINK" | "FIND_ID" | "RESET_PASSWORD" | "SIGNUP";
export type FoundAccount = { email: string | null; provider: string };
export type VerificationResult = { message: string; verified: boolean; account?: FoundAccount; reset_ticket?: string; signup_identity_ticket?: string };
export type IdentityState = { id: string; purpose: IdentityPurpose; ticket?: string };

export async function completeIdentity(state: IdentityState): Promise<VerificationResult> {
  if (state.purpose === "SIGNUP") return accountRequest<VerificationResult>("/auth/signup/identity/confirm", {
    method: "POST", credentials: "include", body: JSON.stringify({ ticket: state.ticket }),
  });
  const recovery = state.purpose !== "LINK";
  return accountRequest<VerificationResult>(recovery ? "/account/recovery/phone/confirm" : "/account/phone-verification/confirm", {
    method: "POST", body: JSON.stringify(recovery ? { ticket: state.ticket } : { identity_verification_id: state.id }),
  });
}

export function saveRecoveryResult(result: VerificationResult, purpose: IdentityPurpose) {
  if (result.reset_ticket) sessionStorage.setItem("phone-reset-ticket", result.reset_ticket);
  else if (purpose === "RESET_PASSWORD") sessionStorage.removeItem("phone-reset-ticket");
  if (purpose === "FIND_ID") sessionStorage.setItem("found-account", JSON.stringify(result));
  if (purpose === "RESET_PASSWORD") sessionStorage.setItem("phone-recovery-result", JSON.stringify(result));
  return purpose === "FIND_ID" ? "/account/find-id?verified=1" : "/account/recovery?method=phone";
}
