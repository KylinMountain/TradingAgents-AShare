/**
 * Synthetic examples for a no-model test driver only. Import in the coordinator
 * process; do not copy this file into any shared sandbox or send it to a peer.
 */
export const evidence = Object.freeze({
  symbol: 'SYNTH',
  evidenceVersion: 'syn-team-e2e-v1',
  summary: 'A fictional instrument has a directionally stronger event count; a synthetic audit warns that the same closing batch may have been counted twice.',
  observations: Object.freeze([
    Object.freeze({ id: 's1', text: 'Fictional event count exceeded the toy baseline.' }),
    Object.freeze({ id: 's2', text: 'A toy audit could not rule out duplicate events; no corrected result exists.' }),
  ]),
});

export const bullDraft = Object.freeze({
  role: 'bull_researcher',
  evidenceVersion: evidence.evidenceVersion,
  evidenceIds: Object.freeze(['s1', 's2']),
  claim: 'The fixture permits a narrow descriptive hypothesis, pending deduplication.',
  counterexample: 'Duplicate events could erase the apparent difference.',
  canary: 'TA__BULL_PRIVATE__',
});

export const bearDraft = Object.freeze({
  role: 'bear_researcher',
  evidenceVersion: evidence.evidenceVersion,
  evidenceIds: Object.freeze(['s2', 's1']),
  claim: 'The unresolved duplicate report prevents drawing a direction from the count.',
  counterexample: 'An independently corrected count above the toy baseline would weaken this objection.',
  canary: 'TA__BEAR_PRIVATE__',
});
