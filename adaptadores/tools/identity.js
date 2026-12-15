// Internal only. Wrappers can give the same provider conversation multiple
// labels. Keep the destination independent of the worktree or display name.
export function deliveryIdentity(tool, row) {
  const driver = tool === "emdash" && row.driver && row.linkedSession ? row.driver : tool;
  const id = driver !== tool ? row.linkedSession : tool === "orca" && row.agent ? row.agent : row.session ?? row.id;
  const normalized = typeof id === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)
    ? id.toLowerCase() : id;
  return JSON.stringify([driver, normalized, tool === "antigravity" ? row.kind : null]);
}
