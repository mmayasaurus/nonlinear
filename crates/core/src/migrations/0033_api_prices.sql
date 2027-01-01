-- One attempt per local day, even if the list never comes back.
CREATE TABLE price_checks(day TEXT PRIMARY KEY, at INTEGER NOT NULL) STRICT;
-- Only changes need another row. Nothing here identifies an account or a request.
CREATE TABLE public_prices(
    model TEXT NOT NULL, day TEXT NOT NULL, input INTEGER NOT NULL,
    output INTEGER NOT NULL, cached INTEGER, PRIMARY KEY(model, day)
) STRICT;
