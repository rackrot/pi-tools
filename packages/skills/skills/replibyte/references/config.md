# Replibyte conf.yaml reference

Source: `replibyte/src/config.rs` and website docs, Replibyte v0.10.0. `source` is needed to create dumps, `destination` to restore remotely, `datastore` always.

```yaml
encryption_key: $MY_PRIVATE_ENC_KEY       # optional, encrypts dumps in the datastore
source:
  connection_uri: $DATABASE_URL           # postgres:// | mysql:// | mongodb://user:pw@host:port/db
  compression: true                       # optional, zlib on the fly
  transformers:                           # optional
    - database: public                    # MySQL: schema name; MongoDB: database
      table: customers                    # MongoDB: collection
      columns:
        - name: email
          transformer_name: email
        - name: card
          transformer_name: redacted
          transformer_options: { character: '#', width: 20 }
  skip:                                   # optional, tables whose data is not dumped
    - { database: public, table: audit_log }
  only_tables:                            # optional, dump just these
    - { database: public, table: orders }
  database_subset:                        # optional, PostgreSQL only
    database: public
    table: orders                         # root table
    strategy_name: random
    strategy_options: { percent: 50 }
    passthrough_tables: [us_states]       # copied whole
datastore:                                # exactly one of aws | gcp | local_disk
  aws:
    bucket: $BUCKET_NAME
    region: $S3_REGION                    # optional
    profile: myprofile                    # optional, else default AWS credential chain
    credentials:                          # optional
      access_key_id: $ACCESS_KEY_ID
      secret_access_key: $AWS_SECRET_ACCESS_KEY
      session_token: $TOKEN               # optional
    endpoint:
      custom: https://s3.example.com      # optional, MinIO/Scaleway/DO/Azure etc (HMAC keys)
  # gcp:  { bucket, region, access_key, secret }   # HMAC keys from Cloud Storage "Interoperability"
  # local_disk: { dir: /data/replibyte }           # directory must exist and be writable
destination:
  connection_uri: $DEST_DATABASE_URL
  wipe_database: true                     # default true (PostgreSQL only); false keeps existing data
```

## Transformers

| `transformer_name` | Effect |
|---|---|
| `transient` | no change |
| `random` | random string, same length |
| `random-date` | random date |
| `first-name` | fake first name |
| `email` | fake email |
| `phone-number` | fake US phone |
| `credit-card` | fake card number |
| `keep-first-char` | first character only |
| `redacted` | mask with `character` (default `*`) and `width` (default 10) |
| `custom-wasm` | WASI module at `transformer_options.path` |

String-only unless noted. List what the installed binary supports with `replibyte -c conf.yaml transformer list`.

## Connection URI notes

Username, host and a database are required in each URI; the port defaults per engine. Percent-encode special characters in passwords.

## IAM policy for the S3 datastore

Allow `s3:Get*`, `s3:List*`, `s3:Put*` on `arn:aws:s3:::BUCKET` and `arn:aws:s3:::BUCKET/*`.
