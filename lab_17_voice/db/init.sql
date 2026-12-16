CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS pricing_chunks (
    position integer PRIMARY KEY,
    content text NOT NULL,
    embedding_model text NOT NULL,
    embedding vector NOT NULL
);
