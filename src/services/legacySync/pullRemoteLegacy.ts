import { pullFromNeon } from '../../sync/pullFromNeon';

// Compatibility entry point. The canonical pull enforces the active owner scope.
export async function pullRemoteLegacy() {
  const { pulled } = await pullFromNeon();
  return { pulled, merged: pulled };
}

export default pullRemoteLegacy;
