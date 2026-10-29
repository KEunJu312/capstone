// Give even a directly opened login page a safe Back destination.
export function prepareLoginHistory(onBack: () => void): () => void {
  if (!window.history.state?.loginReturnHome) {
    const state = window.history.state;
    window.history.replaceState(state, "", "/");
    window.history.pushState({ ...state, loginReturnHome: true }, "", "/login");
  }
  window.addEventListener("popstate", onBack);
  return () => window.removeEventListener("popstate", onBack);
}
