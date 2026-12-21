import { querySudo, updateSudo } from '@lblod/mu-auth-sudo';
import { sparqlEscapeUri } from 'mu';
import { SIGNFLOW_GRAPH, SIGNFLOW_STATUSES } from '../config';
import { parseSparqlResults } from './query-util';

async function syncStatusForSignSubcase (signSubcaseUri) {

  const queryString = `
PREFIX adms: <http://www.w3.org/ns/adms#>
PREFIX sign: <http://mu.semte.ch/vocabularies/ext/handtekenen/>
PREFIX dossier: <https://data.vlaanderen.be/ns/dossier#>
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
WHERE {
  {
    SELECT ?signflow ?oldStatus
      (COUNT(?markingActivity) AS ?markingActivities)
      (COUNT(?preparationActivity) AS ?preparationActivities)
      (COUNT(?signingStartDate) AS ?signingStartDates)
      (COUNT(?approvalStartDate) AS ?approvalStartDates)
      (COUNT(?refusalActivity) AS ?refusalActivities)
      (COUNT(?cancellationActivity) AS ?cancellationActivities)
      (COUNT(?completionActivity) AS ?completionActivities)
    WHERE {
      GRAPH ${sparqlEscapeUri(SIGNFLOW_GRAPH)} {
        ?signflow a sign:Handtekenaangelegenheid ;
                  sign:doorlooptHandtekening ${sparqlEscapeUri(signSubcaseUri)} .
        OPTIONAL { ?signflow adms:status ?oldStatus . }
        OPTIONAL { ?markingActivity sign:markeringVindtPlaatsTijdens ${sparqlEscapeUri(signSubcaseUri)} . }
        OPTIONAL { ?preparationActivity sign:voorbereidingVindtPlaatsTijdens ${sparqlEscapeUri(signSubcaseUri)} . }
        OPTIONAL {
          ?signingActivity sign:handtekeningVindtPlaatsTijdens ${sparqlEscapeUri(signSubcaseUri)} .
          ?signingActivity dossier:Activiteit.startdatum ?signingStartDate .
        }
        OPTIONAL {
          ?approvalActivity sign:goedkeuringVindtPlaatsTijdens ${sparqlEscapeUri(signSubcaseUri)} .
          ?approvalActivity dossier:Activiteit.startdatum ?approvalStartDate .
        }
        OPTIONAL { ?refusalActivity sign:weigeringVindtPlaatsTijdens ${sparqlEscapeUri(signSubcaseUri)} . }
        OPTIONAL { ?cancellationActivity sign:annulatieVindtPlaatsTijdens ${sparqlEscapeUri(signSubcaseUri)} . }
        OPTIONAL { ?completionActivity sign:afrondingVindtPlaatsTijdens ${sparqlEscapeUri(signSubcaseUri)} . }
      }
    }
  }
  BIND (
    IF(?refusalActivities > 0, ${sparqlEscapeUri(SIGNFLOW_STATUSES.REFUSED)},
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
    ) AS ?newStatus
  )
}
  `;
  await updateSudo(queryString);
}

async function findOutOfSyncSignSubcaseStatuses () {
  const queryString = `
PREFIX adms: <http://www.w3.org/ns/adms#>
PREFIX sign: <http://mu.semte.ch/vocabularies/ext/handtekenen/>
PREFIX dossier: <https://data.vlaanderen.be/ns/dossier#>
SELECT ?signSubcase ?oldStatus ?newStatus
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
  BIND (
    IF(?refusalActivities > 0, ${sparqlEscapeUri(SIGNFLOW_STATUSES.REFUSED)},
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
    ) AS ?newStatus
  )
}
  `;
  const result = await querySudo(queryString);
  const outOfSync = parseSparqlResults(result)
    .filter(({ oldStatus, newStatus }) => newStatus && newStatus !== oldStatus)
    .map(({ signSubcase }) => signSubcase);
  return [...new Set(outOfSync)];
}

async function syncOutOfSyncSignSubcaseStatuses () {
  const signSubcaseUris = await findOutOfSyncSignSubcaseStatuses();
  console.log(`Found ${signSubcaseUris.length} sign subcases with a status out of sync with their activities`);
  signSubcaseUris.forEach((uri) => console.log(`- <${uri}>`));
  for (const uri of signSubcaseUris) {
    await syncStatusForSignSubcase(uri);
  }
}

module.exports = {
  syncStatusForSignSubcase,
  findOutOfSyncSignSubcaseStatuses,
  syncOutOfSyncSignSubcaseStatuses,
};
