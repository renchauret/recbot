export const formatRecs = (recs: string[]): string => recs.map(((rec, index) => `${index}: <${rec}>`)).join('\n')

export const addRecFirst = (recs: string[], recommendation: string): string[] => [recommendation, ...recs]
