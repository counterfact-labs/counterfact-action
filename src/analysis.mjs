import { copy } from './copy.mjs';

// Completeness describes finished analyses. Older CLI versions omit the field.
export function isAnalysisComplete(value) {
  if (value.kind && value.kind !== 'ok') return true;
  const result = value.result ?? value;
  return result.analysisComplete === undefined || result.analysisComplete === true;
}

export function analysisIncompleteMessage(result) {
  return [copy.analysisIncomplete, ...(result.warnings ?? []), result.limitReached ? copy.analysisSpendingLimit : null]
    .filter((text, index, all) => text && all.indexOf(text) === index).join('\n\n');
}
