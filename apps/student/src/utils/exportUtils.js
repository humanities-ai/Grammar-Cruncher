// Builds the gc-export-{assignmentId}.json payload. Pure: the key order and the
// `mapping` grouping are the ECS contract, so they must not change.
const FACES = ["WHO", "WHAT", "WHERE", "WHEN", "HOW", "WHY"];

function posHasWords(sentence, idx) {
  const d = sentence[idx];
  return d && d.text && d.text.length > 0 && d.text[0] !== "";
}

const clausesAt = (placed, anchor) => placed.filter(c => c.after === anchor);
const clauseText = clause => clause.tokens.map(t => t.value).join(" ").trim();

// Clauses have no 5W1H mapping, so they travel alongside `entry` rather than
// inside it, in reading order.
function exportClauses({ positionList, placed }) {
  const out = [];
  const add = c => {
    const text = clauseText(c);
    if (text) out.push({ after: c.after, text });
  };
  clausesAt(placed, -1).forEach(add);
  positionList.forEach((pos, idx) => {
    clausesAt(placed, idx).forEach(add);
  });
  return out;
}

export function buildExportPayload({ assignment, sentence, positionList, clauses: placed }) {
  const faces = {};
  FACES.forEach(f => { faces[f] = []; });
  positionList.forEach((pos, idx) => {
    if (posHasWords(sentence, idx) && pos.mapping && Object.prototype.hasOwnProperty.call(faces, pos.mapping)) {
      faces[pos.mapping].push(sentence[idx].text.join(" "));
    }
  });

  const entry = {};
  Object.entries(faces).forEach(([face, parts]) => {
    entry[face] = parts.join(" ");
  });

  return {
    source: "grammar_cruncher",
    assignment_id: assignment.id,
    assignment_name: assignment.name,
    position_schema: positionList.map(p => ({ description: p.description, mapping: p.mapping || null })),
    entry,
    clauses: exportClauses({ positionList, placed }),
  };
}
