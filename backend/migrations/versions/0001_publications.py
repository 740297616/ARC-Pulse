"""Regional checks, immutable schedule memberships and revision provenance."""

from alembic import op

revision = "0001"
down_revision = None


def upgrade() -> None:
    op.execute("""CREATE TABLE publications (
        id uuid PRIMARY KEY, source varchar NOT NULL, region varchar NOT NULL,
        created_at timestamptz NOT NULL, digest varchar NOT NULL, complete boolean NOT NULL,
        UNIQUE (id,source,region))""")
    op.execute("""CREATE TABLE acquisitions (
        id uuid PRIMARY KEY, source varchar NOT NULL, region varchar NOT NULL,
        checked_at timestamptz NOT NULL, outcome varchar NOT NULL, detail varchar, status int,
        digest varchar, parser varchar NOT NULL, publication_id uuid REFERENCES publications,
        source_time timestamptz, fresh_until timestamptz, discard_at timestamptz,
        coverage_end timestamptz, interval_seconds int NOT NULL, item_count int NOT NULL,
        retry_at timestamptz,
        FOREIGN KEY (publication_id,source,region) REFERENCES publications(id,source,region),
        CHECK ((outcome='accepted') = (publication_id IS NOT NULL)),
        CHECK (publication_id IS NULL OR (source_time IS NOT NULL AND fresh_until IS NOT NULL
            AND discard_at IS NOT NULL AND coverage_end IS NOT NULL AND fresh_until <= discard_at
            AND discard_at <= coverage_end AND source_time <= checked_at)))""")
    op.execute("CREATE INDEX acquisition_recent ON acquisitions(source,region,checked_at DESC)")
    op.execute("""CREATE TABLE snapshots (digest varchar PRIMARY KEY,
        fetched_at timestamptz NOT NULL, payload bytea NOT NULL)""")
    op.execute("""CREATE TABLE events (id uuid PRIMARY KEY, source varchar NOT NULL,
        region varchar NOT NULL, identity varchar NOT NULL, current_revision integer NOT NULL,
        UNIQUE(source,region,identity), CHECK(current_revision > 0))""")
    op.execute("""CREATE TABLE revisions (
        event_id uuid REFERENCES events, revision int, check_id uuid NOT NULL REFERENCES acquisitions,
        recorded_at timestamptz NOT NULL, map_name varchar NOT NULL, condition varchar NOT NULL,
        tier varchar NOT NULL CHECK(tier in ('major','minor','unknown')),
        starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
        state varchar NOT NULL CHECK(state in ('scheduled','withdrawn','unconfirmed')),
        observed_at timestamptz, PRIMARY KEY (event_id,revision),
        CHECK(ends_at > starts_at AND revision > 0),
        CHECK(observed_at IS NULL OR (starts_at <= observed_at AND observed_at < ends_at)))""")
    op.execute("CREATE INDEX revision_starts ON revisions(starts_at,event_id)")
    op.execute(
        "CREATE INDEX observed_history ON revisions(observed_at,event_id) WHERE observed_at IS NOT NULL"
    )
    op.execute("""CREATE TABLE members (publication_id uuid REFERENCES publications,
        event_id uuid, revision int NOT NULL, PRIMARY KEY(publication_id,event_id),
        FOREIGN KEY(event_id,revision) REFERENCES revisions)""")
    op.execute("CREATE INDEX member_history ON members(event_id,revision)")
    # Stamp every association with the same source and region as its publication.
    op.execute("""CREATE FUNCTION check_membership() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM events e JOIN publications p USING (source,region)
            JOIN revisions r ON r.event_id=e.id AND r.revision=NEW.revision
            WHERE e.id=NEW.event_id AND p.id=NEW.publication_id AND r.state='scheduled')
          THEN RAISE EXCEPTION 'Invalid regional membership'; END IF;
          RETURN NEW;
        END $$""")
    op.execute("""CREATE TRIGGER regional_membership BEFORE INSERT OR UPDATE ON members
        FOR EACH ROW EXECUTE FUNCTION check_membership()""")


def downgrade() -> None:
    raise RuntimeError(
        "This baseline contains observation history. Restore a reviewed backup instead."
    )
