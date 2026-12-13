// A thesis from the API carries `authors` and `supervisors` lists of Persons
// (derived from its contributors). These helpers turn them into text.
export const authorNames = (thesis) =>
  (thesis?.authors || []).map((a) => a.name).join(', ') || 'Unknown Author'
