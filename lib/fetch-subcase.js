import { querySudo } from '@lblod/mu-auth-sudo';
import { sparqlEscapeUri } from 'mu';
import { SIGNFLOW_GRAPH } from '../config';
import { parseSparqlResults } from './query-util';

async function fetchSignSubcaseUri (activityUri) {
  const queryString = `
PREFIX sign: <http://mu.semte.ch/vocabularies/ext/handtekenen/>
SELECT DISTINCT ?signSubcase
WHERE {
  GRAPH ${sparqlEscapeUri(SIGNFLOW_GRAPH)} {
    VALUES ?activity { ${sparqlEscapeUri(activityUri)} }
    {
      ?activity a sign:Handtekenactiviteit .
      ?activity sign:handtekeningVindtPlaatsTijdens ?signSubcase .
    }
    UNION
    {
      ?activity a sign:Goedkeuringsactiviteit .
      ?activity sign:goedkeuringVindtPlaatsTijdens ?signSubcase .
    }
  }
}
LIMIT 1
  `;
  const response = await querySudo(queryString);
  const results = parseSparqlResults(response);
  if (results.length) {
    const result = results[0];
    return result.signSubcase;
  }
}

export {
  fetchSignSubcaseUri
};
