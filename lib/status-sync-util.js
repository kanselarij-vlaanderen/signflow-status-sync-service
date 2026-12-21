import { querySudo, updateSudo } from '@lblod/mu-auth-sudo';
import { sparqlEscapeUri } from 'mu';
import { SIGNFLOW_GRAPH, SIGNFLOW_STATUSES } from '../config';
import { parseSparqlResults } from './query-util';

const PREFIXES = `PREFIX adms: <http://www.w3.org/ns/adms#>
PREFIX sign: <http://mu.semte.ch/vocabularies/ext/handtekenen/>
PREFIX dossier: <https://data.vlaanderen.be/ns/dossier#>`;

async function syncStatusForSignSubcase (signSubcaseUri) {
  await updateSudo(`${PREFIXES}
DELETE {
  GRAPH ${sparqlEscapeUri(SIGNFLOW_GRAPH)} {
    ?signflow adms:status ?oldStatus .
  }
}
INSERT {
  GRAPH ${sparqlEscapeUri(SIGNFLOW_GRAPH)} {
    ?signflow adms:status ?newStatus .
  }
}
${statusWhereClause(signSubcaseUri)}`);
}

async function syncOutOfSyncSignSubcaseStatuses () {
  const result = await querySudo(`${PREFIXES}
SELECT ?signflow ?signSubcase ?oldStatus ?newStatus
${statusWhereClause()}`);
  const signSubcaseUris = [...new Set(parseSparqlResults(result).map(({ signSubcase }) => signSubcase))];

  console.log(`Found ${signSubcaseUris.length} sign subcases with a status out of sync with their activities`);
  signSubcaseUris.forEach((uri) => console.log(`- <${uri}>`));
  for (const uri of signSubcaseUris) {
    await syncStatusForSignSubcase(uri);
  }
}

function statusWhereClause (signSubcaseUri) {
  return `WHERE {
  {
    SELECT ?signflow ?signSubcase ?oldStatus
      (IF(?refusalActivities > 0, ${sparqlEscapeUri(SIGNFLOW_STATUSES.REFUSED)},
        IF(?cancellationActivities > 0, ${sparqlEscapeUri(SIGNFLOW_STATUSES.CANCELED)},
          IF(?completionActivities > 0, ${sparqlEscapeUri(SIGNFLOW_STATUSES.SIGNED)},
            IF(?signingStartDates > 0, ${sparqlEscapeUri(SIGNFLOW_STATUSES.TO_BE_SIGNED)},
              IF(?approvalStartDates > 0, ${sparqlEscapeUri(SIGNFLOW_STATUSES.TO_BE_APPROVED)},
                IF(?preparationActivities > 0, ${sparqlEscapeUri(SIGNFLOW_STATUSES.PREPARED)},
                  IF(?markingActivities > 0, ${sparqlEscapeUri(SIGNFLOW_STATUSES.MARKED)}, ?oldStatus)
                )
              )
            )
          )
        )
      ) AS ?newStatus)
    WHERE {
      {
        SELECT ?signflow ?signSubcase ?oldStatus
          (COUNT(?markingActivity) AS ?markingActivities)
          (COUNT(?preparationActivity) AS ?preparationActivities)
          (COUNT(?signingStartDate) AS ?signingStartDates)
          (COUNT(?approvalStartDate) AS ?approvalStartDates)
          (COUNT(?refusalActivity) AS ?refusalActivities)
          (COUNT(?cancellationActivity) AS ?cancellationActivities)
          (COUNT(?completionActivity) AS ?completionActivities)
        WHERE {
          GRAPH ${sparqlEscapeUri(SIGNFLOW_GRAPH)} {
            ${signSubcaseUri ? `BIND (${sparqlEscapeUri(signSubcaseUri)} AS ?signSubcase)` : ''}
            ?signflow a sign:Handtekenaangelegenheid ;
                      sign:doorlooptHandtekening ?signSubcase .
            OPTIONAL { ?signflow adms:status ?oldStatus . }
            OPTIONAL { ?markingActivity sign:markeringVindtPlaatsTijdens ?signSubcase . }
            OPTIONAL { ?preparationActivity sign:voorbereidingVindtPlaatsTijdens ?signSubcase . }
            OPTIONAL {
              ?signingActivity sign:handtekeningVindtPlaatsTijdens ?signSubcase .
              ?signingActivity dossier:Activiteit.startdatum ?signingStartDate .
            }
            OPTIONAL {
              ?approvalActivity sign:goedkeuringVindtPlaatsTijdens ?signSubcase .
              ?approvalActivity dossier:Activiteit.startdatum ?approvalStartDate .
            }
            OPTIONAL { ?refusalActivity sign:weigeringVindtPlaatsTijdens ?signSubcase . }
            OPTIONAL { ?cancellationActivity sign:annulatieVindtPlaatsTijdens ?signSubcase . }
            OPTIONAL { ?completionActivity sign:afrondingVindtPlaatsTijdens ?signSubcase . }
          }
        }
        GROUP BY ?signflow ?signSubcase ?oldStatus
      }
      FILTER (!BOUND(?oldStatus) || ?newStatus != ?oldStatus)
    }
  }
}`;
}

export {
  syncStatusForSignSubcase,
  syncOutOfSyncSignSubcaseStatuses,
};
