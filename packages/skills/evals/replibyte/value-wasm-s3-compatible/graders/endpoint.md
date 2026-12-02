---
type: regex
pattern: 'endpoint\s*:\s*\n\s*custom\s*:\s*[''"]?https://minio\.internal:9000'
flags: i
weight: 3
target: last_message
---
