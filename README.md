# Signflow status sync service

Keeps the redundant `adms:status` on `sign:Handtekenaangelegenheid` in sync with the activities on the signflow's subcases, so queries can filter on status directly.

## Tutorials

### Getting signflow statuses tracked in a stack

This walks through wiring the service into an existing mu-semte.ch stack and checking that it does something.

1. The service needs to read and write the `http://mu.semte.ch/graphs/system/signing` graph regardless of who triggered the change, including its own cron job. Add it to `docker-compose.yml`:

   ```yaml
   signflow-status-sync:
     image: kanselarij/signflow-status-sync-service:latest
     environment:
       ALLOW_MU_AUTH_SUDO: "true"
     restart: always
   ```

2. Register it with the delta-notifier for every predicate that can change a signflow's status. The seven snippets are in [How to receive delta notifications](#how-to-receive-delta-notifications) below — add them to your delta-notifier config and restart the notifier.

3. If your stack already contains signflows, you don't have to wait for deltas to give them a status: step 4 repairs the whole graph in one go.

4. Trigger a repair and confirm it answers:

   ```bash
   curl -X POST http://signflow-status-sync/run
   ```

   ```json
   { "message": "Signflow status sync completed." }
   ```

   The service logs `Found N sign subcases with a status out of sync with their activities`, followed by one `- <uri>` line per sign subcase it repairs. `N` is `0` when the stack is already consistent, which is the expected result on a stack you just migrated.

## How-to guides

### How to receive delta notifications

The service repairs a sign subcase as soon as the delta-notifier reports a change. Add one entry per predicate to the delta-notifier config — all eight use the same callback:

```js
{
  match: {
    predicate: {
      type: 'uri',
      value: 'http://mu.semte.ch/vocabularies/ext/handtekenen/markeringVindtPlaatsTijdens'
    }
  },
  callback: {
    url: 'http://signflow-status-sync/delta',
    method: 'POST'
  },
  options: {
    resourceFormat: 'v0.0.1',
    gracePeriod: 5000,
    ignoreFromSelf: true
  }
}
```

Repeat the block for each of these values of `match.predicate.value`:

- `http://mu.semte.ch/vocabularies/ext/handtekenen/markeringVindtPlaatsTijdens`
- `http://mu.semte.ch/vocabularies/ext/handtekenen/voorbereidingVindtPlaatsTijdens`
- `http://mu.semte.ch/vocabularies/ext/handtekenen/handtekeningVindtPlaatsTijdens`
- `http://mu.semte.ch/vocabularies/ext/handtekenen/goedkeuringVindtPlaatsTijdens`
- `http://mu.semte.ch/vocabularies/ext/handtekenen/weigeringVindtPlaatsTijdens`
- `http://mu.semte.ch/vocabularies/ext/handtekenen/annulatieVindtPlaatsTijdens`
- `http://mu.semte.ch/vocabularies/ext/handtekenen/afrondingVindtPlaatsTijdens`
- `https://data.vlaanderen.be/ns/dossier#Activiteit.startdatum`

`ignoreFromSelf: true` matters: the service writes `adms:status` itself, and without it every repair would trigger another round.

### How to repair statuses after lost deltas

Statuses drift when deltas are lost, when the service was down, or when an activity was deleted — deletions are not handled by `/delta`. Ask the service to scan and repair instead:

```bash
curl -X POST http://signflow-status-sync/run
```

Only sign subcases whose status is missing or differs from the derived one are touched; the rest are left alone. Nothing else is needed if `CRON_PATTERN` is left at its default, which runs the same scan hourly. To make it more or less frequent, set `CRON_PATTERN` to any standard five-field cron expression.

## Reference

### Configuration

| Name                 | Type     | Default     | Description                                                                                  |
|----------------------|----------|-------------|----------------------------------------------------------------------------------------------|
| `ALLOWED_DELTA_SIZE` | `string` | `'100mb'`   | Maximum size of an incoming `/delta` request body.                                            |
| `CRON_PATTERN`       | `string` | `'0 * * * *'` | Five-field cron pattern for the periodic repair. The default runs every hour, on the hour. |

`CRON_PATTERN` is evaluated in the container's timezone, not UTC. The cron job calls `POST /run` on the service itself rather than invoking the sync directly, so the endpoint and the periodic repair always run identical logic.

### Endpoints

#### `POST /delta`

Internal endpoint for deltas from the [delta-notifier](https://github.com/mu-semtech/delta-notifier). Responds `202` immediately and then processes the message.

Only deltas that add or change a status-relevant predicate are acted upon; the service collects the affected sign subcases, deduplicates them, and syncs each one. `adms:status` itself is ignored so the service does not react to its own writes.

#### `POST /run`

Scans every signflow in the `http://mu.semte.ch/graphs/system/signing` graph, derives the expected status from the activities on each sign subcase, and repairs every signflow whose status is missing or wrong. Signflows that are already in sync are not touched.

Responds `200` once the sync has finished:

```json
{ "message": "Signflow status sync completed." }
```

Responds `500` if the scan or a repair fails. The response body carries the error message.

Both endpoints run the sync with elevated privileges, so the service must be able to write to the signing graph regardless of the calling session.
