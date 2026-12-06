# ta-data

Python data layer for the TA Suite: Pydantic domain models, content validation,
exports (Supabase seed + web fixtures) and seeding. See the repository README.

```bash
uv sync
uv run ta-data validate
uv run ta-data build [--check]
uv run ta-data seed --database-url postgresql://...
uv run pytest
```
