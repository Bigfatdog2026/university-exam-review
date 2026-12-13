-- Reference DDL for SQLite. Enable foreign_keys on every pooled connection.
PRAGMA foreign_keys = ON;
CREATE TABLE study_event (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    event_id TEXT NOT NULL,
    device_id TEXT NOT NULL,
    request_hash TEXT NOT NULL,
    course TEXT NOT NULL CHECK (course IN ('calculus','linalg','c')),
    entity TEXT NOT NULL CHECK (entity IN ('unit','question')),
    target_id TEXT NOT NULL,
    content_version TEXT NOT NULL,
    base_revision INTEGER NOT NULL CHECK (base_revision >= 0),
    action_json TEXT NOT NULL CHECK (json_valid(action_json)),
    result_json TEXT NOT NULL CHECK (json_valid(result_json)),
    committed_at INTEGER NOT NULL,
    UNIQUE(user_id,event_id),
    UNIQUE(user_id,course,entity,target_id,base_revision)
) STRICT;
CREATE INDEX event_cursor ON study_event(user_id,seq);

CREATE TABLE study_progress (
    user_id TEXT NOT NULL,
    course TEXT NOT NULL CHECK (course IN ('calculus','linalg','c')),
    entity TEXT NOT NULL CHECK (entity IN ('unit','question')),
    target_id TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK(revision > 0),
    mastery TEXT NOT NULL CHECK(mastery IN ('new','learning','mastered')),
    review INTEGER NOT NULL CHECK(review IN (0,1)),
    wrong INTEGER NOT NULL CHECK(wrong IN (0,1)),
    mistakes INTEGER NOT NULL CHECK(mistakes >= 0),
    streak INTEGER NOT NULL CHECK(streak BETWEEN 0 AND 5),
    due_at INTEGER,
    CHECK(wrong=0 OR mastery='learning'),
    PRIMARY KEY(user_id,course,entity,target_id)
) STRICT;
CREATE INDEX due_items ON study_progress(user_id,due_at) WHERE due_at IS NOT NULL;
CREATE INDEX open_mistakes ON study_progress(user_id,course,entity) WHERE wrong=1;

