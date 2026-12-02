# Capture labels

Source: https://www.greenmask.io/docs/arcave/reference/capture_labels (also /how_it_works, /reference/limitations). Values are compose label strings: quote `"true"` / `"false"`.

Everything is captured by default. Labels narrow it; the config `capture` section sets defaults by kind.

## Service labels (`services.<name>.labels`)

| Label | Value | Effect |
|---|---|---|
| `arcave.capture` | true/false | Whole service: layers, image, binds, anonymous volumes. A named volume follows only if every service mounting it says false. |
| `arcave.mounts.exclude` | comma list of mount targets | Leave those mounts out (also named volumes at that target). |
| `arcave.mounts.include` | targets | Capture them regardless of config or `arcave.capture`. |
| `arcave.mounts.fullcopy` / `arcave.mounts.cdc` | targets | Backend for those mounts. |
| `arcave.volume.backend` | fullcopy/cdc | Default backend for the service's binds and anonymous volumes. |
| `arcave.writable-layer.capture` | true/false | Container filesystem layers. |
| `arcave.writable-layer.backend` | dedupcopy/fullcopy | Layer storage. |
| `arcave.image.capture` | true/false | Image bytes. |
| `arcave.capture.mode` | stop/pause/live | How the service is held still. `pause` = `docker pause`, crash-consistent, no restart; `live` = left running, consistency is yours. A rollback and its safety snapshot always stop everything. |
| `arcave.hook.pre-capture` / `arcave.hook.post-capture` | command | Run in each running replica before hold / after the project is back. Rollback runs no hooks. |
| `arcave.hook.<phase>.user` / `.timeout` / `.on-error` | user / Go duration / fail\|continue | Hook settings. |

## Named volume labels (`volumes.<name>.labels`)

`arcave.capture` (true/false), `arcave.backend` (fullcopy/cdc).

A bind or anonymous volume has no labels of its own; steer it from its service by target. Any other `arcave.*` key is refused.

## Precedence (most specific wins)

1. Named volume's own label. 2. Service target lists (`mounts.exclude/include/fullcopy/cdc`). 3. Service defaults (`arcave.capture`, `arcave.volume.backend`). 4. Config (`capture.*`, `snapshot.backend`, `writable_layers.backend`). `arcave.capture.mode` stands alone. A named volume several services mount is excluded if any excludes it, captured if any includes it; conflicting backends are an error.

## Where labels are read

From the running project, not the compose file: a service's labels come from its first container. After editing, `docker compose up -d` to recreate containers. Docker cannot relabel an existing volume, so for an existing named volume put `arcave.mounts.exclude` on the mounting service.

## Example

```yaml
services:
  app:
    image: myapp:latest
    labels:
      arcave.mounts.exclude: /app/cache
```

## Effects on rollback

A rollback restores what the savepoint holds. An excluded anonymous volume comes back empty; an excluded named volume or bind keeps its current contents; a service whose layer was not captured is rebuilt from its image (which must still be in the daemon or a registry, else the rollback is refused before anything stops). What was left out is in the savepoint's `detail.not_covered` and `summary.notices`. An invalid label fails `savepoint create` before anything is stopped.
