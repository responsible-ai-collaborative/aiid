/**
 * Reads incident numbers typed or pasted as a list: separated by commas, spaces or new lines, with
 * ranges such as `101-105`. Returns the numbers in order, each once, and the parts that aren't
 * numbers. A range over 1,000 numbers counts as invalid.
 */
export const parseIncidentIds = (text) => {
  const ids = [];

  const invalid = [];

  for (const part of (text || '').split(/[\s,;]+/).filter(Boolean)) {
    const range = part.match(/^(\d+)\s*[-–]\s*(\d+)$/);

    if (range) {
      const [from, to] = [Number(range[1]), Number(range[2])];

      if (to < from || to - from >= 1000) {
        invalid.push(part);
      } else {
        for (let id = from; id <= to; id++) ids.push(id);
      }
    } else if (/^#?\d+$/.test(part)) {
      ids.push(Number(part.replace('#', '')));
    } else {
      invalid.push(part);
    }
  }

  return { ids: [...new Set(ids)].filter((id) => id > 0), invalid };
};
